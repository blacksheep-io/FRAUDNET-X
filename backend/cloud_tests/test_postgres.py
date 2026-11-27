"""Run with FRAUDNET_TEST_DATABASE_URL pointing to a disposable PostgreSQL database."""

import os
import secrets
import unittest
from dataclasses import replace
from unittest.mock import patch

import psycopg
from psycopg import sql
from fastapi.testclient import TestClient

from backend import store
from backend.cloud_config import Settings
from backend.postgres import migrate, transaction


@unittest.skipUnless(os.getenv("FRAUDNET_TEST_DATABASE_URL"), "set FRAUDNET_TEST_DATABASE_URL")
class HostedInvestigation(unittest.TestCase):
    def setUp(self):
        self.url = os.environ["FRAUDNET_TEST_DATABASE_URL"]
        schema = sql.Identifier("fraudnet_test_" + secrets.token_hex(8))
        with psycopg.connect(self.url) as db:
            db.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        def clean_schema():
            with psycopg.connect(self.url) as db:
                db.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(schema))
        self.addCleanup(clean_schema)
        env = patch.dict(os.environ, {
            "DATABASE_URL": self.url, "FRAUDNET_API_HOSTS": "api.test",
            "FRAUDNET_APP_ORIGINS": "https://app.test", "FRAUDNET_DEMO_ENABLED": "true",
            "PGOPTIONS": "-csearch_path=" + schema.as_string(),
        })
        env.start()
        self.addCleanup(env.stop)
        # Production import validates the complete hosting configuration immediately.
        from backend.cloud import create_app
        self.factory = create_app
        self.settings = Settings.from_env()
        migrate(self.settings.database)
        migrate(self.settings.database)
        self.app = create_app(self.settings)
        self.anonymous = self.client()
        self.password = secrets.token_urlsafe(20)

    def client(self, app=None):
        c = TestClient(app or self.app, base_url="https://api.test", headers={"Origin": "https://app.test"})
        self.addCleanup(c.close)
        return c

    def post(self, client, path, body=None, expected=200):
        res = client.post("/api/" + path, json=body or {})
        self.assertEqual(res.status_code, expected, res.text)
        return res

    def named(self, name, role):
        with transaction(self.settings.database) as db:
            store.add_user(db, name, self.password, role)
        client = self.client()
        self.post(client, "login", {"username": name, "password": self.password})
        return client

    def test_public_surface_and_cookie(self):
        self.assertEqual(self.anonymous.get("/healthz").json(), {"status": "ok"})
        self.assertEqual(self.anonymous.get("/api/session").json(), {"user": None, "hosted": True, "demo_enabled": True})
        for path in ("workspace", "team", "admin/users", "cases/1/report"):
            self.assertEqual(self.anonymous.get("/api/" + path).status_code, 401, path)
        for path in ("logout", "datasets", "datasets/demo", "datasets/1/analyze", "cases", "cases/1/notes",
                     "cases/1/status", "cases/1/assignment", "admin/users", "admin/users/1/reset", "account/password"):
            self.post(self.anonymous, path, expected=401)
        self.assertEqual(self.anonymous.get("/api/session", headers={"Host": "foreign.test"}).status_code, 400)
        self.assertEqual(self.anonymous.post("/api/demo-session", json={}, headers={"Origin":"https://foreign.test"}).status_code, 403)
        self.anonymous.headers.pop("Origin")
        self.assertEqual(self.anonymous.post("/api/demo-session", json={}).status_code, 403)
        self.anonymous.headers["Origin"] = "https://app.test"
        preflight = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"}
        self.assertEqual(self.anonymous.options("/api/login", headers=preflight).headers["Access-Control-Allow-Origin"], "https://app.test")
        hosted_off = self.client(self.factory(replace(self.settings, demo_enabled=False)))
        self.post(hosted_off, "demo-session", expected=403)
        resp = self.post(self.anonymous, "demo-session")
        cookie = resp.headers["Set-Cookie"]
        for flag in ("__Host-fraudnet_session=", "Path=/", "HttpOnly", "Secure", "SameSite=lax"):
            self.assertIn(flag, cookie)
        self.assertNotIn("Domain=", cookie)
        self.assertIn("no-store", resp.headers["Cache-Control"])

    def test_demo_scope_persistence_and_logout(self):
        demo, other = self.client(), self.client()
        self.post(demo, "demo-session")
        self.post(other, "demo-session")
        ws = demo.get("/api/workspace").json()
        data_id, tx = ws["dataset"]["id"], max(ws["transactions"], key=lambda value: value["score"])
        self.assertTrue(tx["model_version"] and tx["reasons"])
        for path in ("datasets", "datasets/demo", "admin/users"):
            self.post(demo, path, expected=403)
        self.assertEqual(other.get(f"/api/workspace?dataset_id={data_id}").status_code, 404)
        self.post(other, f"datasets/{data_id}/analyze", expected=404)
        self.assertEqual(self.post(demo,f"datasets/{data_id}/analyze").json()["count"],len(ws["transactions"]))
        case_id = self.post(demo, "cases", {"title": "Review transfer", "transaction_id": tx["id"]}).json()["id"]
        self.post(demo, f"cases/{case_id}/notes", {"text": "Evidence retained after restart."})
        self.post(other, f"cases/{case_id}/notes", {"text": "Blocked write."}, 404)
        self.post(demo, f"cases/{case_id}/status", {"status": "In review"})
        self.post(demo, f"cases/{case_id}/status", {"status": "Closed"}, 403)
        another_process = self.client(self.factory(self.settings))
        another_process.cookies.update(demo.cookies)
        report = another_process.get(f"/api/cases/{case_id}/report")
        self.assertEqual(report.status_code, 200)
        self.assertIn("Evidence retained after restart.", report.text)
        self.assertIn(tx["model_version"], report.text)
        self.assertEqual(other.get(f"/api/cases/{case_id}/report").status_code, 404)
        self.post(demo, "logout")
        self.assertEqual(another_process.get(f"/api/cases/{case_id}/report").status_code, 401)
        self.post(self.client(), "demo-session")
        with transaction(self.settings.database) as db:
            self.assertIsNone(db.execute("SELECT id FROM users WHERE username=?", (ws["user"]["username"],)).fetchone())
            self.assertIsNone(db.execute("SELECT id FROM cases WHERE id=?", (case_id,)).fetchone())

    def test_admin_provision_review_password_revocation(self):
        admin = self.named("operator", "administrator")
        lead = self.named("lead", "supervisor")
        analyst = self.client()
        self.post(admin, "admin/users", {"username":"reviewer", "role":"analyst", "password":self.password})
        members = admin.get("/api/admin/users").json()["users"]
        self.assertEqual(len(members), 3)
        self.assertEqual(set(members[0]), {"id","username","role"})
        reviewer_id = next(m["id"] for m in members if m["username"] == "reviewer")
        credentials = {"username": "reviewer", "password": self.password}
        self.post(analyst, "login", credentials)
        self.assertEqual(lead.get("/api/admin/users").status_code, 403)
        self.assertEqual(analyst.get("/api/team").json()["users"], members)
        self.post(analyst, "admin/users", expected=403)
        csv = "step,type,amount,nameOrig,nameDest,isFraud\n1,TRANSFER,150,A,B,0\n2,CASH_OUT,200,B,C,1"
        dataset = self.post(analyst, "datasets", {"name": "transfers.csv", "csv": csv}).json()["id"]
        self.assertEqual(self.post(analyst,f"datasets/{dataset}/analyze").json()["count"],2)
        ws = analyst.get("/api/workspace").json()
        self.assertTrue(all(a["actor"] == "reviewer" for a in ws["audit"]))
        tx = ws["transactions"][0]
        case = self.post(analyst, "cases", {"title":"Review", "transaction_id":tx["id"]}).json()["id"]
        self.post(analyst, f"cases/{case}/assignment", {"assignee": "lead"}, 403)
        self.post(lead, f"cases/{case}/assignment", {"assignee": "lead"})
        self.post(analyst, f"cases/{case}/notes", {"text": "Blocked."}, 403)
        self.post(lead, f"cases/{case}/notes", {"text": "Reviewed the ledger."})
        self.post(lead, f"cases/{case}/status", {"status":"In review"})
        self.post(lead, f"cases/{case}/status", {"status":"Closed"})
        self.assertIn("Closed", lead.get(f"/api/cases/{case}/report").text)
        second = secrets.token_urlsafe(20)
        self.post(admin, f"admin/users/{reviewer_id}/reset", {"password": second})
        self.assertEqual(analyst.get("/api/workspace").status_code,401)
        self.post(analyst, "login", credentials, 401)
        self.post(analyst, "login", {**credentials, "password": second})
        new_pass = secrets.token_urlsafe(20)
        self.post(analyst, "account/password", {"current_password":second, "password":new_pass})
        self.assertEqual(analyst.get("/api/workspace").status_code,401)
        self.post(analyst, "login", {**credentials, "password":new_pass})

    def test_rate_limits_survive_failed_authentication(self):
        from backend.cloud import throttle
        from backend.data import Problem
        for _ in range(10):
            self.post(self.anonymous, "login", {"username":"missing", "password":"invalid"}, 401)
        self.post(self.anonymous, "login", {"username":"missing", "password":"invalid"}, 429)
        for _ in range(20):
            throttle(self.settings.database, "demo-global", "*", 20, 3600)
        self.post(self.anonymous, "demo-session", expected=429)
        with self.assertRaises(Problem):
            throttle(self.settings.database, "demo-global", "*", 20, 3600)


if __name__ == "__main__":
    unittest.main()
