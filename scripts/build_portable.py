"""Build the Windows x64 offline release from a checked CPython archive and Vite dist."""
import argparse
import hashlib
import io
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = "3.13.13"
# Published by the Python Software Foundation on the Python 3.13.13 release page.
SHA256 = "8766a8775746235e23cf5aee5027ab1060bb981d93110577adcf3508aa0cbd55"
PREFIX = "FRAUDNET-X/"
FILES = (
    "START_FRAUDNET.bat", "SETUP_FRAUDNET.bat", "docs/PORTABLE_WINDOWS_GUIDE.md",
    "backend/__init__.py", "backend/server.py", "backend/store.py", "backend/data.py",
    "backend/models.py", "backend/schema.sql", "backend/artifacts/transfer-baseline.json",
)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, help="python-3.13.13-embed-amd64.zip from python.org")
    parser.add_argument("--out", type=Path, default=ROOT / "release" / "FRAUDNET-X_Windows_x64.zip")
    args = parser.parse_args()
    data = args.runtime.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA256:
        parser.error("Runtime checksum differs from the published SHA-256.")
    dist = ROOT / "frontend/dist"
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.out.with_suffix(".partial")
    with ZipFile(io.BytesIO(data)) as runtime, ZipFile(tmp, "w", compression=ZIP_DEFLATED) as out:
        for item in runtime.infolist():
            contents = runtime.read(item)
            if item.filename == "python313._pth":
                contents += b"\r\n..\r\n"
            out.writestr(PREFIX + "runtime/" + item.filename, contents)
        for path in FILES:
            out.write(ROOT / path, PREFIX + path)
        for package in ("react", "react-dom", "scheduler", "lucide-react"):
            out.write(ROOT / "frontend/node_modules" / package / "LICENSE",
                      PREFIX + "licenses/" + package + ".txt")
        for path in sorted(dist.rglob("*")):
            if path.is_file():
                out.write(path, PREFIX + path.relative_to(ROOT).as_posix())
    tmp.replace(args.out)
    print(args.out, hashlib.sha256(args.out.read_bytes()).hexdigest())

if __name__ == "__main__":
    main()
