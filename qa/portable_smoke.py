"""Exercise the distributed ZIP with an empty workspace and no installed toolchain on PATH."""
import argparse
from contextlib import contextmanager
from http.cookiejar import CookieJar
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import urllib.request
from zipfile import ZipFile

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    env = {k: v for k, v in os.environ.items()
           if not k.upper().startswith(("FRAUDNET_", "PYTHON", "NODE_", "VITE_"))}
    system = Path(os.environ["SystemRoot"]) / "System32"
    env["PATH"] = str(system)
    with tempfile.TemporaryDirectory(prefix="Fraudnet portable QA ") as tmp:
        with ZipFile(args.archive) as dist:
            dist.extractall(tmp)
        root = Path(tmp) / "FRAUDNET-X"
        assert not (root / ".local").exists()
        shell = str(system / "cmd.exe")
        subprocess.run([shell, "/d", "/c", "SETUP_FRAUDNET.bat"], check=True, cwd=root, env=env)
        browser = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
        @contextmanager
        def running():
            proc = subprocess.Popen([shell, "/d", "/c", "START_FRAUDNET.bat", "--port", "0"],
                                    cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    text=True, creationflags=subprocess.CREATE_NO_WINDOW)
            try:
                line = proc.stdout.readline()
                match = re.search(r"http://127\.0\.0\.1:\d+", line)
                assert match, line
                yield match[0]
            finally:
                subprocess.run([str(system / "taskkill.exe"), "/PID", str(proc.pid), "/T", "/F"],
                               check=False, capture_output=True)
                proc.wait(timeout=10)
                proc.stdout.close()
        def api(base, route, body=None):
            req = urllib.request.Request(base + "/api/" + route,
                                         data=None if body is None else json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json", "Origin": base})
            with browser.open(req, timeout=15) as response:
                return json.load(response)
        with running() as base:
            assert b"<html" in browser.open(base).read().lower()
            assert api(base, "session")["user"] is None
            api(base, "demo-session", {})
            ws = api(base, "workspace")
            assert len(ws["transactions"]) == 320
            case = api(base, "cases", {"transaction_id": ws["transactions"][0]["id"], "title": "Restart check"})
            api(base, "cases/{}/notes".format(case["id"]), {"text": "Persisted evidence"})
        with running() as base:
            ws = api(base, "workspace")
            assert any(c["id"] == case["id"] and c["notes"][0]["text"] == "Persisted evidence" for c in ws["cases"])
            api(base, "logout", {})
            assert api(base,"session")["user"] is None
        print("PASS: extracted ZIP, offline setup, launcher, 320 transfers, case, evidence, restart, logout")

if __name__ == "__main__":
    main()
