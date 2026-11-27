"""Run the loopback investigation API and its built web client."""

import argparse
import getpass
import json
import mimetypes
import os
import re
import sqlite3
from contextlib import closing
from http import HTTPStatus
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from . import store
from .data import Problem


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / ".local" / "fraudnet.sqlite3"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
MAX_BODY = 8 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Avoid recording search terms, credentials, and untrusted control characters.
        if args and isinstance(args[0], str) and fmt.startswith('"%s"'):
            super().log_message("%s %s", self.command, args[1])
        else:
            super().log_message(fmt, *args)

    def send_content(self, content, mime, status=200, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(content)

    def send_json(self, data, status=200, headers=None):
        self.send_content(json.dumps(data, ensure_ascii=False, allow_nan=False).encode(),
                          "application/json; charset=utf-8", status, headers)

    def json_body(self):
        if self.headers.get_content_type() != "application/json":
            raise Problem("Send a JSON request body.", 415)
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Problem("A valid Content-Length is required.", 411) from None
        if length < 0 or length > MAX_BODY:
            raise Problem("Upload exceeds the 8 MiB local limit.", 413)
        try:
            result = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeError, RecursionError):
            raise Problem("Malformed JSON request.") from None
        if not isinstance(result, dict):
            raise Problem("Expected a JSON object.")
        return result

    def token(self):
        cookies = SimpleCookie()
        try:
            cookies.load(self.headers.get("Cookie", ""))
        except CookieError:
            return ""
        return cookies["fraudnet_session"].value if "fraudnet_session" in cookies else ""

    def serve_client(self, path):
        root = self.server.static_path
        path = unquote(path)
        candidate = (root / path.lstrip("/")).resolve()
        if not candidate.is_relative_to(root):
            raise Problem("Asset not found.", 404)
        if not candidate.is_file() and not Path(path).suffix:
            candidate = root / "index.html"
        if not candidate.is_file():
            raise Problem("Web client not found. Build the frontend first.", 404)
        mime = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        if candidate.suffix == ".js":
            mime = "text/javascript"
        self.send_content(candidate.read_bytes(), mime)

    def dispatch(self, db, path, query, body):
        token = self.token()
        user = store.session_user(db, token)
        post = self.command == "POST"
        if path == "/api/session" and not post:
            return {"user": store.user_public(user) if user else None}, {}
        if path in ("/api/demo-session", "/api/login") and post:
            if path == "/api/demo-session" and user and user["scope"].startswith("demo-"):
                return {"user": store.user_public(user)}, {}
            identity, new_token = store.demo_session(db) if path == "/api/demo-session" else store.login(db, body)
            if token:
                db.execute("DELETE FROM sessions WHERE token_hash=?", (store.token_hash(token),))
            cookie = f"fraudnet_session={new_token}; Path=/; Max-Age=28800; HttpOnly; SameSite=Strict"
            return {"user": identity}, {"Set-Cookie": cookie}
        if not user:
            raise Problem("Sign in to access the workspace.", 401)
        if path == "/api/team" and not post:
            return store.team_members(db, user), {}
        if path == "/api/logout" and post:
            db.execute("DELETE FROM sessions WHERE token_hash=?", (store.token_hash(token),))
            store.audit(db, user, "Signed out")
            return {"ok": True}, {"Set-Cookie":"fraudnet_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"}
        if path == "/api/workspace" and not post:
            value = query.get("dataset_id", [None])[0]
            if value is not None and not re.fullmatch(r"[0-9]{1,18}", value):
                raise Problem("Invalid dataset identifier.")
            return store.workspace(db, user, int(value) if value is not None else None), {}
        if path == "/api/datasets/demo" and post:
            return {"id": store.load_demo(db, user)}, {}
        if path == "/api/datasets" and post:
            return {"id": store.import_csv(db, user, body)}, {}
        if path == "/api/cases" and post:
            return store.open_case(db, user, body), {}
        analysis = re.fullmatch(r"/api/datasets/([0-9]{1,18})/analyze", path)
        if analysis and post:
            return store.analyze(db, user, int(analysis[1])), {}
        case = re.fullmatch(r"/api/cases/([0-9]{1,18})/(notes|status|report|assignment)", path)
        if case and case[2] == "assignment" and post:
            return store.assign_case(db, user, int(case[1]), body), {}
        if case and case[2] != "report" and post:
            return store.update_case(db, user, int(case[1]), case[2], body), {}
        if case and case[2] == "report" and not post:
            return store.report(db, user, int(case[1])), {
                "Content-Disposition": f'attachment; filename="fraudnet-case-{case[1]}.txt"'}
        raise Problem("API route not found.", 404)

    def route(self):
        try:
            host = self.headers.get("Host", "")
            if urlsplit("//" + host).hostname not in LOCAL_HOSTS:
                raise Problem("The local server requires a loopback host.", 403)
            url = urlsplit(self.path)
            post = self.command == "POST"
            origin = self.headers.get("Origin")
            if post and origin and urlsplit(origin).netloc != host:
                raise Problem("Cross-origin mutations are disabled.", 403)
            if not url.path.startswith("/api/"):
                if post:
                    raise Problem("Unknown endpoint.", 404)
                self.serve_client(url.path)
                return
            body = self.json_body() if post else None
            with closing(store.connect(self.server.db_path)) as db, db:
                db.execute("BEGIN IMMEDIATE" if post or url.path.endswith("/report") else "BEGIN")
                result, headers = self.dispatch(db, url.path, parse_qs(url.query), body)
            if isinstance(result, str):
                self.send_content(result.encode(), "text/plain; charset=utf-8", headers=headers)
            else:
                self.send_json(result, headers=headers)
        except Problem as exc:
            self.send_json({"error": str(exc)}, exc.status)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (sqlite3.Error, RuntimeError, ValueError, OSError) as exc:
            self.log_error("Server error (%s)", type(exc).__name__)
            self.send_json({"error":"The service could not complete this operation."}, HTTPStatus.INTERNAL_SERVER_ERROR)

    do_GET = route
    do_POST = route


def make_server(path, port=8000, static_path=None):
    store.initialize(path)
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.db_path = path
    server.static_path = Path(static_path or ROOT / "frontend" / "dist").resolve()
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=os.environ.get("FRAUDNET_DB", str(DEFAULT_DB)))
    parser.add_argument("--port", type=int, default=8000)
    actions = parser.add_subparsers(dest="action")
    user = actions.add_parser("user", help="Create a local team account")
    user.add_argument("username")
    user.add_argument("--role", choices=["analyst", "supervisor"], default="analyst")
    args = parser.parse_args()
    if args.action == "user":
        store.initialize(args.db)
        with closing(store.connect(args.db)) as db, db:
            try:
                store.add_user(db, args.username, getpass.getpass("Password (12+ characters): "), args.role)
            except Problem as exc:
                parser.exit(1, f"{exc}\n")
        print("Account created.")
        return
    with make_server(args.db, args.port) as server:
        print(f"FRAUDNET-X listening at http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
