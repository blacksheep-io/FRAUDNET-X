"""Hosted FastAPI application backed by PostgreSQL."""

import json
import logging
import time
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, FastAPI, Path, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import store
from .cloud_admin import replace_password
from .cloud_config import Settings
from .data import Problem, field
from .postgres import Database, transaction


COOKIE = "__Host-fraudnet_session"
MAX_BODY = 8 * 1024 * 1024
Identifier = Annotated[int, Path(ge=1, le=2**63 - 1)]


async def json_object(request: Request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Problem("Send a JSON request body.", 415)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BODY:
            raise Problem("Request exceeds 8 MiB.", 413)
        data.extend(chunk)
    try:
        obj = json.loads(data.decode("utf-8"))
    except (UnicodeError, ValueError, RecursionError):
        raise Problem("Malformed JSON request.") from None
    if not isinstance(obj, dict):
        raise Problem("Expected a JSON object.")
    return obj


def connection(request: Request):
    with transaction(request.app.state.settings.database) as db:
        yield db


Db = Annotated[Database, Depends(connection, scope="function")]
Body = Annotated[dict, Depends(json_object)]


def current_user(request: Request, db: Db):
    token = request.cookies.get(COOKIE, "")
    user = store.session_user(db, token)
    if not user:
        raise Problem("Sign in to access the workspace.", 401)
    if request.method == "POST":
        # Serialize updates for this identity with revocation and password resets.
        user = db.execute("SELECT * FROM users WHERE id=? FOR UPDATE", (user["id"],)).fetchone()
        if not user or not store.session_user(db, token):
            raise Problem("Session expired.", 401)
    return user


User = Annotated[dict, Depends(current_user)]


def named_user(user: User):
    if user["scope"] != "team":
        raise Problem("This operation requires a named team account.", 403)
    return user


Named = Annotated[dict, Depends(named_user)]


def administrator(user: Named):
    if user["role"] != "administrator":
        raise Problem("Administrator access is required.", 403)
    return user


Admin = Annotated[dict, Depends(administrator)]


def throttle(database, action, key, limit, interval):
    now = int(time.time())
    bucket = now - now % interval
    # Count before authentication, in an independent transaction so failures count.
    with transaction(database) as db:
        db.execute("DELETE FROM auth_limits WHERE bucket < ?", (now - 86400,))
        hits = db.execute("""INSERT INTO auth_limits(kind,key,bucket,hits) VALUES (?,?,?,1)
                            ON CONFLICT(kind,key,bucket) DO UPDATE SET hits=auth_limits.hits+1
                            RETURNING hits""", (action, key, bucket)).fetchone()["hits"]
    if hits > limit:
        raise Problem("Too many requests. Try again after the current time window.", 429)


def remove_expired_demos(db):
    now = int(time.time())
    scopes = db.execute("""SELECT u.scope FROM users u WHERE left(u.scope,5)='demo-' AND u.password_hash IS NULL
                           AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.expires>?)
                           FOR UPDATE OF u SKIP LOCKED LIMIT 50""", (now,)).fetchall()
    for row in scopes:
        for table in ("audit", "datasets", "users"):
            db.execute(f"DELETE FROM {table} WHERE scope=?", (row["scope"],))


def set_session(response, token):
    response.set_cookie(COOKIE, token, path="/", max_age=28800, httponly=True, secure=True, samesite="lax")


def create_app(settings):
    api = FastAPI(title="FRAUDNET-X", docs_url=None, redoc_url=None, openapi_url=None)
    api.state.settings = settings
    api.add_middleware(CORSMiddleware, allow_origins=list(settings.origins), allow_credentials=True,
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
    api.add_middleware(TrustedHostMiddleware, allowed_hosts=list(settings.hosts), www_redirect=False)

    @api.middleware("http")
    async def security(request: Request, call_next):
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("origin") not in settings.origins:
            result = JSONResponse({"error": "An approved application origin is required."}, status_code=403)
        else:
            result = await call_next(request)
        result.headers["Cache-Control"] = "private, no-store"
        result.headers["X-Content-Type-Options"] = "nosniff"
        result.headers["Referrer-Policy"] = "no-referrer"
        return result

    @api.exception_handler(Problem)
    async def problem(_request, exc):
        return JSONResponse({"error": str(exc)}, status_code=exc.status)

    @api.exception_handler(psycopg.Error)
    async def unavailable(_request, exc):
        logging.getLogger(__name__).error("Database operation failed (%s)", type(exc).__name__)
        return JSONResponse({"error": "The database could not complete this operation."}, status_code=503)

    @api.get("/healthz")
    def health(db: Db):
        db.execute("SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1").fetchone()
        return {"status": "ok"}

    @api.get("/api/session")
    def session(request: Request, db: Db):
        user = store.session_user(db, request.cookies.get(COOKIE, ""))
        return {"user": store.user_public(user) if user else None, "demo_enabled": settings.demo_enabled,
                "hosted": True}

    @api.post("/api/login")
    def login(request: Request, response: Response, body: Body, db: Db):
        throttle(settings.database, "login-global", "*", 120, 900)
        username = field(body.get("username"), "Username", 80)
        throttle(settings.database, "login-account", store.token_hash(username), 10, 900)
        user, token = store.login(db, body)
        db.execute("DELETE FROM sessions WHERE token_hash=?", (store.token_hash(request.cookies.get(COOKIE, "")),))
        set_session(response, token)
        return {"user": user}

    @api.post("/api/demo-session")
    def demo(request: Request, response: Response, body: Body, db: Db):
        if not settings.demo_enabled:
            raise Problem("The hosted demo is disabled.", 403)
        previous = request.cookies.get(COOKIE, "")
        existing = store.session_user(db, previous)
        if existing and existing["scope"].startswith("demo-"):
            return {"user": store.user_public(existing)}
        throttle(settings.database, "demo-global", "*", 20, 3600)
        remove_expired_demos(db)
        user, token = store.demo_session(db)
        db.execute("DELETE FROM sessions WHERE token_hash=?", (store.token_hash(previous),))
        set_session(response, token)
        return {"user": user}

    # A router-level dependency gives all investigation and account endpoints an auth guard.
    private = APIRouter(prefix="/api", dependencies=[Depends(current_user)])

    @private.post("/logout")
    def logout(request: Request, response: Response, user: User, db: Db):
        db.execute("DELETE FROM sessions WHERE token_hash=?", (store.token_hash(request.cookies[COOKIE]),))
        store.audit(db, user, "Signed out")
        response.delete_cookie(COOKIE, path="/", httponly=True, secure=True, samesite="lax")
        return {"ok": True}

    @private.get("/workspace")
    def workspace(user: User, db: Db, dataset_id: Annotated[int | None, Query(ge=1, le=2**63-1)] = None):
        result = store.workspace(db, user, dataset_id)
        if user["role"] == "analyst":
            result["audit"] = list(db.execute("""SELECT action,actor,at FROM audit WHERE scope=? AND actor=?
                                              ORDER BY id DESC LIMIT 100""", (user["scope"], user["username"])))
        return {**result, "hosted": True}

    @private.post("/datasets")
    def upload(user: Named, body: Body, db: Db):
        return {"id": store.import_csv(db, user, body)}

    @private.post("/datasets/demo")
    def load_demo(user: Named, db: Db):
        return {"id": store.load_demo(db, user)}

    @private.post("/datasets/{dataset_id}/analyze")
    def analyze(dataset_id: Identifier, user: User, db: Db):
        if user["scope"] != "team":
            throttle(settings.database, "demo-score", user["scope"], 10, 3600)
        return store.analyze(db, user, dataset_id)

    @private.post("/cases")
    def open_case(user: User, body: Body, db: Db):
        if user["scope"] != "team":
            throttle(settings.database, "demo-cases", user["scope"], 20, 3600)
        return store.open_case(db, user, body)

    @private.post("/cases/{case_id}/notes")
    def note(case_id: Identifier, user: User, body: Body, db: Db):
        if user["scope"] != "team":
            throttle(settings.database, "demo-notes", user["scope"], 40, 3600)
        return store.update_case(db, user, case_id, "notes", body)

    @private.post("/cases/{case_id}/status")
    def status(case_id: Identifier, user: User, body: Body, db: Db):
        return store.update_case(db, user, case_id, "status", body)

    @private.post("/cases/{case_id}/assignment")
    def assign(case_id: Identifier, user: Named, body: Body, db: Db):
        return store.assign_case(db, user, case_id, body)

    @private.get("/cases/{case_id}/report")
    def report(case_id: Identifier, user: User, db: Db):
        if user["scope"] != "team":
            throttle(settings.database, "demo-reports", user["scope"], 40, 3600)
        return PlainTextResponse(store.report(db, user, case_id),
                                 headers={"Content-Disposition": f'attachment; filename="fraudnet-case-{case_id}.txt"'})

    @private.get("/team")
    def list_team(user: User, db: Db):
        return store.team_members(db, user)

    @private.get("/admin/users")
    def users(admin: Admin, db: Db):
        return store.team_members(db, admin)

    @private.post("/admin/users")
    def add_user(admin: Admin, body: Body, db: Db):
        role = body.get("role", "analyst")
        if role not in ("analyst", "supervisor"):
            raise Problem("Choose the analyst or supervisor role.")
        username = field(body.get("username"), "Username", 80)
        store.add_user(db, username, body.get("password"), role)
        store.audit(db, admin, f"Provisioned {role} account {username}")
        return {"ok": True}

    @private.post("/admin/users/{user_id}/reset")
    def reset(user_id: Identifier, admin: Admin, body: Body, db: Db):
        target = db.execute("SELECT * FROM users WHERE id=? AND scope=? FOR UPDATE", (user_id,admin["scope"])).fetchone()
        if not target:
            raise Problem("Named team account was not found.", 404)
        if target["role"] == "administrator":
            raise Problem("Use the operator command to recover an administrator account.", 403)
        replace_password(db, target, body.get("password"))
        store.audit(db, admin, f"Reset password and revoked sessions for {target['username']}")
        return {"ok": True}

    @private.post("/account/password")
    def change_password(response: Response, user: Named, body: Body, db: Db):
        throttle(settings.database, "change-password", str(user["id"]), 10, 900)
        store.verify_password(user, body.get("current_password"))
        replace_password(db, user, body.get("password"))
        store.audit(db, user, "Changed password and revoked all sessions")
        response.delete_cookie(COOKIE, path="/", httponly=True, secure=True, samesite="lax")
        return {"ok": True}

    api.include_router(private)
    return api


app = create_app(Settings.from_env())
