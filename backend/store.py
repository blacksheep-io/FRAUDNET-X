"""Transactional storage, session management and case lifecycle."""

import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

from . import models
from .data import Problem, field, parse_csv


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path):
    db = sqlite3.connect(path, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = connect(path)
    try:
        if db.execute("PRAGMA user_version").fetchone()[0] > 1:
            raise RuntimeError("This database requires a newer FRAUDNET-X version.")
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
    finally:
        db.close()


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310000).hex()


def encoded_password(password):
    if not isinstance(password, str) or not 12 <= len(password) <= 256:
        raise Problem("Choose a password between 12 and 256 characters.")
    salt = secrets.token_bytes(16)
    return salt.hex() + ":" + password_hash(password, salt)


def add_user(db, username, password, role):
    username = field(username, "Username", 80)
    roles = ("analyst", "supervisor") if isinstance(db, sqlite3.Connection) else ("analyst", "supervisor", "administrator")
    if username.startswith("demo-") or username == "system/operator" or role not in roles:
        raise Problem("Choose a valid role and a username outside the reserved demo namespace.")
    result = db.execute("""INSERT INTO users(username,password_hash,role,scope) VALUES (?,?,?,'team')
                           ON CONFLICT(username) DO NOTHING""", (username, encoded_password(password), role))
    if result.rowcount != 1:
        raise Problem("Username already exists.", 409)


def user_public(user):
    return {"username": user["username"], "role": user["role"]}


def audit(db, user, action):
    db.execute("INSERT INTO audit(scope,action,actor,at) VALUES (?,?,?,?)",
               (user["scope"], action, user["username"], now()))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db, user):
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))
    db.execute("INSERT INTO sessions(token_hash,user_id,expires) VALUES (?,?,?)",
               (token_hash(token), user["id"], int(time.time()) + 28800))
    audit(db, user, "Signed in")
    return token


def session_user(db, token):
    if not token:
        return None
    return db.execute("""SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id
                         WHERE s.token_hash=? AND s.expires>?""",
                      (token_hash(token), int(time.time()))).fetchone()


def verify_password(row, password):
    if not isinstance(password, str) or len(password) > 256:
        raise Problem("Invalid username or password.", 401)
    saved = row["password_hash"] if row and row["password_hash"] else None
    salt, digest = saved.split(":") if saved else ("00" * 16, "00" * 32)
    if not hmac.compare_digest(password_hash(password, bytes.fromhex(salt)), digest) or not saved:
        raise Problem("Invalid username or password.", 401)


def login(db, body):
    username = field(body.get("username"), "Username", 80)
    query = "SELECT * FROM users WHERE username=?"
    if not isinstance(db, sqlite3.Connection):
        query += " FOR UPDATE"
    row = db.execute(query, (username,)).fetchone()
    verify_password(row, body.get("password"))
    return user_public(row), create_session(db, row)


def demo_session(db):
    scope = "demo-" + secrets.token_hex(8)
    db.execute("INSERT INTO users(username,role,scope) VALUES (?,'analyst',?)", (scope, scope))
    user = db.execute("SELECT * FROM users WHERE username=?", (scope,)).fetchone()
    dataset_id = load_demo(db, user)
    analyze(db, user, dataset_id)
    return user_public(user), create_session(db, user)


def persist_dataset(db, user, name, kind, rows):
    dataset_id = insert_id(db, "INSERT INTO datasets(scope,name,kind,synthetic,created_at) VALUES (?,?,?,?,?)",
                           (user["scope"], name, kind, int(kind in ("synthetic", "paysim")), now()))
    db.executemany("""INSERT INTO transactions(dataset_id,ref,time,source,target,type,amount,label,features)
                      VALUES (?,?,?,?,?,?,?,?,?)""",
                   ((dataset_id, r["ref"], r["time"], r.get("source"), r.get("target"), r["type"],
                     r["amount"], r.get("label"), json.dumps(r.get("features", {}))) for r in rows))
    audit(db, user, f"Imported {name} ({len(rows)} transactions)")
    return dataset_id


def load_demo(db, user):
    return persist_dataset(db, user, "Meridian transfers", "synthetic", models.demo_records())


def import_csv(db, user, body):
    return persist_dataset(db, user, *parse_csv(body.get("name"), body.get("csv")))


def dataset_for(db, user, dataset_id):
    row = db.execute("SELECT * FROM datasets WHERE id=? AND scope=?", (dataset_id, user["scope"])).fetchone()
    if not row:
        raise Problem("Dataset was not found.", 404)
    return row


def analyze(db, user, dataset_id):
    dataset = dataset_for(db, user, dataset_id)
    if dataset["kind"] == "card":
        raise Problem("This transfer model requires a transfer type. Card data needs a separately trained card model.", 422)
    rows = [dict(row) for row in db.execute("""SELECT id,ref,time,source,target,type,amount FROM transactions
                                              WHERE dataset_id=? ORDER BY time,id""", (dataset_id,))]
    scores = models.score_records(dataset["kind"], rows)
    if not scores or len(scores) != len(rows):
        raise RuntimeError("Model returned an invalid prediction count")
    at = now()
    version = scores[0]["model_version"]
    db.executemany("""INSERT INTO predictions(transaction_id,score,model_version,reasons,components,created_at)
                      VALUES (?,?,?,?,?,?) ON CONFLICT(transaction_id,model_version) DO NOTHING""",
                   [(row["id"], pred["score"], pred["model_version"], json.dumps(pred["reasons"]),
                     json.dumps(pred["components"]), at) for row, pred in zip(rows, scores)])
    audit(db, user, f"Scored {len(rows)} transactions in {dataset['name']} with {version}")
    return {"count": len(rows), "model_version": version}


def insert_id(db, sql, params):
    if isinstance(db, sqlite3.Connection):
        return db.execute(sql, params).lastrowid
    return db.execute(sql + " RETURNING id", params).fetchone()["id"]


def case_for(db, user, case_id, *, for_update=False):
    query = """SELECT c.* FROM cases c JOIN transactions t ON c.transaction_id=t.id
               JOIN datasets d ON t.dataset_id=d.id WHERE c.id=? AND d.scope=?"""
    if for_update and not isinstance(db, sqlite3.Connection):
        query += " FOR UPDATE OF c"
    row = db.execute(query, (case_id, user["scope"])).fetchone()
    if not row:
        raise Problem("Investigation was not found.", 404)
    return row


def event(db, user, case_id, kind, value):
    db.execute("INSERT INTO case_events(case_id,kind,text,actor,at) VALUES (?,?,?,?,?)",
               (case_id, kind, value, user["username"], now()))


def team_members(db, user):
    rows = db.execute("SELECT id,username,role FROM users WHERE scope=? ORDER BY username", (user["scope"],))
    return {"users": [dict(row) for row in rows]}


def assign_case(db, user, case_id, body):
    if user["role"] not in ("supervisor", "administrator"):
        raise Problem("Supervisor access is required to assign cases.", 403)
    case = case_for(db, user, case_id, for_update=True)
    assignee = field(body.get("assignee"), "Assignee", 80)
    if not db.execute("SELECT id FROM users WHERE username=? AND scope=?", (assignee, user["scope"])).fetchone():
        raise Problem("Assignee was not found.", 404)
    if assignee != case["assignee"]:
        db.execute("UPDATE cases SET assignee=? WHERE id=?", (assignee, case_id))
        event(db, user, case_id, "history", f"Assigned to {assignee}.")
        audit(db, user, f"Assigned case {case_id} to {assignee}")
    return {"id": case_id}


def open_case(db, user, body):
    title = field(body.get("title"), "Case title", 140)
    tx_id = body.get("transaction_id")
    if isinstance(tx_id, bool) or not isinstance(tx_id, int) or tx_id < 1 or tx_id > 2**63-1:
        raise Problem("Select a transaction.")
    tx = db.execute("""SELECT t.ref FROM transactions t JOIN datasets d ON t.dataset_id=d.id
                       WHERE t.id=? AND d.scope=?""", (tx_id, user["scope"])).fetchone()
    if not tx:
        raise Problem("Transaction was not found.", 404)
    assignee = field(body.get("assignee") or user["username"], "Assignee", 80)
    if assignee != user["username"]:
        if user["role"] not in ("supervisor", "administrator"):
            raise Problem("Supervisor access is required to assign another investigator.", 403)
        if not db.execute("SELECT 1 FROM users WHERE username=? AND scope=?", (assignee,user["scope"])).fetchone():
            raise Problem("Assignee was not found.", 404)
    case_id = insert_id(db, """INSERT INTO cases(transaction_id,title,assignee,status,created_at)
                            VALUES (?,?,?,'Open',?)""", (tx_id,title,assignee,now()))
    event(db, user, case_id, "history", f"Opened from {tx['ref']} and assigned to {assignee}.")
    audit(db, user, f"Opened case {case_id}: {title}")
    return {"id": case_id}


def update_case(db, user, case_id, action, body):
    case = case_for(db, user, case_id, for_update=True)
    if case["assignee"] != user["username"] and user["role"] not in ("supervisor", "administrator"):
        raise Problem("This action requires the assigned investigator or a supervisor.", 403)
    if action == "notes":
        if case["status"] != "Open":
            raise Problem("Evidence can be added while a case is open.", 409)
        note = field(body.get("text"), "Evidence note", 5000)
        event(db, user, case_id, "note", note)
        audit(db, user, f"Attached evidence to case {case_id}")
    elif action == "status":
        target = body.get("status")
        allowed = {"Open":["In review"], "In review":["Closed","Open"], "Closed":["Open"]}
        if target not in allowed[case["status"]]:
            raise Problem("Invalid transition for the current case state.", 409)
        if case["status"] != "Open" and user["role"] not in ("supervisor", "administrator"):
            raise Problem("Supervisor access is required to complete review.", 403)
        db.execute("UPDATE cases SET status=? WHERE id=?", (target,case_id))
        message = f"{case['status']} → {target}"
        event(db, user, case_id, "history", message)
        audit(db, user, f"Case {case_id}: {message}")
    else:
        raise Problem("Unknown investigation action.", 404)
    return {"id": case_id}


def workspace(db, user, dataset_id=None):
    datasets = [dict(row) for row in db.execute("""SELECT id,name,kind,synthetic FROM datasets
                                                    WHERE scope=? ORDER BY id DESC""", (user["scope"],))]
    for dataset in datasets:
        dataset["synthetic"] = bool(dataset["synthetic"])
    selected = next((d for d in datasets if d["id"] == dataset_id), None) if dataset_id is not None else next(iter(datasets), None)
    if selected is None and dataset_id is not None:
        raise Problem("Dataset was not found.", 404)
    active_id = selected["id"] if selected else None
    rows = db.execute("""SELECT t.id,t.ref,t.time,t.source,t.target,t.type,t.amount,p.score,p.model_version,
                         p.components,p.reasons FROM transactions t LEFT JOIN predictions p ON
                         p.id=(SELECT MAX(id) FROM predictions WHERE transaction_id=t.id)
                         WHERE t.dataset_id=? ORDER BY t.time,t.id""", (active_id,))
    transactions = [dict(row) for row in rows]
    for tx in transactions:
        tx["reasons"] = json.loads(tx["reasons"] or "[]")
        tx["components"] = json.loads(tx["components"] or "{}")
    cases = {r["id"]: {**dict(r), "notes":[], "history":[]} for r in db.execute(
        """SELECT c.* FROM cases c JOIN transactions t ON c.transaction_id=t.id
           WHERE t.dataset_id=? ORDER BY c.id DESC""", (active_id,))}
    events = db.execute("""SELECT e.* FROM case_events e JOIN cases c ON e.case_id=c.id
                           JOIN transactions t ON c.transaction_id=t.id WHERE t.dataset_id=? ORDER BY e.id""", (active_id,))
    for entry in events:
        key = "notes" if entry["kind"] == "note" else "history"
        cases[entry["case_id"]][key].append({k: entry[k] for k in ("text","at","actor")})
    trail = db.execute("SELECT action,actor,at FROM audit WHERE scope=? ORDER BY id DESC LIMIT 100", (user["scope"],))
    return {"user": user_public(user), "datasets": datasets, "dataset": selected,
            "transactions": transactions, "cases": list(cases.values()), "audit": [dict(r) for r in trail],
            "experiments": models.experiments()}


def report(db, user, case_id):
    case = case_for(db, user, case_id)
    tx = db.execute("""SELECT t.*,d.name,d.kind FROM transactions t JOIN datasets d ON t.dataset_id=d.id
                       WHERE t.id=?""", (case["transaction_id"],)).fetchone()
    pred = db.execute("SELECT * FROM predictions WHERE transaction_id=? ORDER BY id DESC LIMIT 1",
                      (tx["id"],)).fetchone()
    lines = ["FRAUDNET-X | Investigation report", f"Case {case_id} · {case['title']}",
             f"Status: {case['status']} | Assigned to: {case['assignee']}", f"Exported: {now()}",
             f"Dataset: {tx['name']} ({tx['kind']})", f"Transaction: {tx['ref']} | Amount: {tx['amount']:.2f}",
             f"Event time: {tx['time']} | Type: {tx['type']}"]
    if tx["source"]:
        lines.append(f"Transfer: {tx['source']} → {tx['target']}")
    if pred:
        lines.extend([f"Risk score: {pred['score']:.4f} | Model: {pred['model_version']}",
                      *json.loads(pred["reasons"])])
    lines.extend(["", "Case history and evidence"])
    for entry in db.execute("SELECT * FROM case_events WHERE case_id=? ORDER BY id", (case_id,)):
        lines.append(f"{entry['at']} | {entry['actor']} | {entry['kind']} | {entry['text']}")
    lines.extend(["", "Scores are leads for human review. Model output does not establish wrongdoing."])
    audit(db, user, f"Exported report for case {case_id}")
    return "\n".join(lines) + "\n"
