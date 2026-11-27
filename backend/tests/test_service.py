"""HTTP-level checks of persistence, import validation and role boundaries."""

import http.client
import json
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path

from backend import store
from backend.server import make_server


class InvestigatorService(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "test.sqlite3"
        static = Path(folder.name) / "dist"
        static.mkdir()
        (static / "index.html").write_text("<title>Investigation workspace</title>")
        self.server = make_server(self.db, 0, static)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)

    def request(self, endpoint, data=None, cookie=None, headers=None, status=200):
        h = dict(headers or {})
        if cookie:
            h["Cookie"] = cookie
        method = "GET" if data is None else "POST"
        if data is not None:
            h["Content-Type"] = "application/json"
        with closing(http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=10)) as client:
            client.request(method, endpoint, body=None if data is None else json.dumps(data), headers=h)
            response = client.getresponse()
            content = response.read().decode()
            self.assertEqual(response.status, status, content)
            result = json.loads(content) if response.getheader("Content-Type").startswith("application/json") else content
            return result, response.getheader("Set-Cookie", "").split(";", 1)[0]

    def test_isolated_demo_scoring_evidence_and_logout(self):
        self.assertIsNone(self.request("/api/session")[0]["user"])
        self.request("/api/workspace", status=401)
        self.assertIn("Investigation workspace", self.request("/")[0])
        identity, cookie = self.request("/api/demo-session", {})
        other = self.request("/api/demo-session", {})[1]
        ws = self.request("/api/workspace", cookie=cookie)[0]
        self.assertEqual(ws["user"], identity["user"])
        self.assertGreater(len(ws["transactions"]), 0)
        self.assertTrue(ws["experiments"] and ws["dataset"]["synthetic"])
        tx = max(ws["transactions"], key=lambda t: t["score"])
        self.assertTrue(tx["reasons"] and tx["model_version"])
        self.assertAlmostEqual(tx["score"], sum(tx["components"].values()) / len(tx["components"]))
        active = ws["dataset"]["id"]
        self.request(f"/api/workspace?dataset_id={active}", cookie=other, status=404)
        self.request(f"/api/datasets/{active}/analyze", {}, other, status=404)
        self.request(f"/api/datasets/{active}/analyze", {}, cookie)
        with closing(store.connect(self.db)) as db:
            count = db.execute("""SELECT COUNT(*) FROM predictions p JOIN transactions t ON t.id=p.transaction_id
                                  WHERE t.dataset_id=?""", (active,)).fetchone()[0]
            self.assertEqual(count, len(ws["transactions"]))
        case = self.request("/api/cases", {"transaction_id":tx["id"],"title":"Review transfer"}, cookie)[0]["id"]
        self.request(f"/api/cases/{case}/notes", {"text":"Compared related payments."}, cookie)
        self.request(f"/api/cases/{case}/notes", {"text":"Another tenant"}, other, status=404)
        self.request(f"/api/cases/{case}/status", {"status":"In review"}, cookie)
        self.request(f"/api/cases/{case}/status", {"status":"Closed"}, cookie, status=403)
        report = self.request(f"/api/cases/{case}/report", cookie=cookie)[0]
        self.assertIn(tx["ref"], report)
        self.assertIn(tx["model_version"], report)
        self.assertIn("Compared related payments.", report)
        self.assertIn("In review", report)
        self.request(f"/api/cases/{case}/report", cookie=other, status=404)
        refreshed = self.request("/api/workspace", cookie=cookie)[0]
        self.assertEqual(refreshed["cases"][0]["notes"][0]["actor"], identity["user"]["username"])
        self.assertTrue(any("Exported report" in a["action"] for a in refreshed["audit"]))
        self.request("/api/logout", {}, cookie)
        self.request("/api/workspace", cookie=cookie, status=401)

    def test_csv_atomic_import_cards_and_transfers(self):
        cookie = self.request("/api/demo-session", {})[1]
        header = "step,type,amount,nameOrig,nameDest,isFraud"
        valid = header + "\n1,TRANSFER,150,A,B,0\n2,CASH_OUT,200,B,C,1"
        bad = valid + "\n3,TRANSFER,nan,C,D,0"
        response = self.request("/api/datasets", {"name":"broken", "csv":bad}, cookie, status=400)[0]
        self.assertIn("record 3", response["error"])
        self.request("/api/datasets", {"name":"bad type","csv":valid.replace("TRANSFER","UNKNOWN")}, cookie, status=400)
        self.assertEqual(len(self.request("/api/workspace",cookie=cookie)[0]["datasets"]),1)
        dataset = self.request("/api/datasets", {"name":"transfers.csv", "csv":valid}, cookie)[0]["id"]
        ws = self.request(f"/api/workspace?dataset_id={dataset}",cookie=cookie)[0]
        self.assertIsNone(ws["transactions"][0]["score"])
        self.assertEqual(self.request(f"/api/datasets/{dataset}/analyze",{},cookie)[0]["count"], 2)
        card = ",".join(["Time","Amount",*[f"V{i}" for i in range(1,29)],"Class"])
        card += "\n" + ",".join(["10", "3.5", *(["0"] * 28), "0"])
        card_id = self.request("/api/datasets", {"name":"cards", "csv":card}, cookie)[0]["id"]
        ws = self.request(f"/api/workspace?dataset_id={card_id}",cookie=cookie)[0]
        self.assertIsNone(ws["transactions"][0]["source"])
        self.assertIsNone(ws["transactions"][0]["target"])
        self.assertFalse(ws["dataset"]["synthetic"])
        self.request(f"/api/datasets/{card_id}/analyze", {}, cookie, status=422)

    def test_named_accounts_and_supervisor_decisions(self):
        with closing(store.connect(self.db)) as db, db:
            for account,role in (("lead","supervisor"),("reviewer","analyst"),("peer","analyst")):
                store.add_user(db, account, "fixture-password-here", role)
        self.request("/api/login", {"username":"lead","password":"incorrect"},status=401)
        tokens = {name:self.request("/api/login",{"username":name,"password":"fixture-password-here"})[1]
                  for name in ("lead","reviewer","peer")}
        self.request("/api/datasets/demo",{},tokens["reviewer"])
        ws = self.request("/api/workspace",cookie=tokens["lead"])[0]
        data = {"title":"Follow this transfer","transaction_id":ws["transactions"][0]["id"],"assignee":"reviewer"}
        case = self.request("/api/cases",data,tokens["lead"])[0]["id"]
        self.request(f"/api/cases/{case}/notes",{"text":"Peer should not edit"},tokens["peer"],status=403)
        self.request(f"/api/cases/{case}/status",{"status":"In review"},tokens["reviewer"])
        self.request(f"/api/cases/{case}/notes",{"text":"Frozen evidence"},tokens["reviewer"],status=409)
        self.request(f"/api/cases/{case}/status",{"status":"Closed"},tokens["lead"])
        self.request(f"/api/cases/{case}/status",{"status":"Open"},tokens["lead"])
        state = self.request("/api/workspace",cookie=tokens["lead"])[0]["cases"][0]
        self.assertEqual(state["status"], "Open")
        self.assertEqual(len(state["history"]), 4)
        team = self.request("/api/team", cookie=tokens["lead"])[0]["users"]
        self.assertEqual([member["username"] for member in team], ["lead", "peer", "reviewer"])
        self.request(f"/api/cases/{case}/assignment", {"assignee":"peer"}, tokens["reviewer"], status=403)
        self.request(f"/api/cases/{case}/assignment", {"assignee":"missing"}, tokens["lead"], status=404)
        self.request(f"/api/cases/{case}/assignment", {"assignee":"peer"}, tokens["lead"])
        self.request(f"/api/cases/{case}/notes", {"text":"Reassigned"}, tokens["reviewer"], status=403)
        self.request(f"/api/cases/{case}/notes", {"text":"New investigator note"}, tokens["peer"])
        state = self.request("/api/workspace", cookie=tokens["lead"])[0]["cases"][0]
        self.assertEqual(state["assignee"], "peer")
        self.assertIn("Assigned to peer", state["history"][-1]["text"])

    def test_host_origin_session_and_static_guards(self):
        self.request("/api/demo-session",{},headers={"Origin":"https://other.example"},status=403)
        self.request("/api/session",headers={"Host":"other.example"},status=403)
        self.request("/../test.sqlite3",status=404)
        self.assertIsNone(self.request("/api/session",cookie="fraudnet_session=unknown")[0]["user"])


if __name__ == "__main__":
    unittest.main()
