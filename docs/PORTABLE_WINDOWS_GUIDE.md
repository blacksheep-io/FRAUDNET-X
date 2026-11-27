# Windows offline edition

Extract **FRAUDNET-X_Windows_x64.zip** into a writable folder on a 64-bit Windows 10 or 11 computer. Windows Explorer’s **Extract All** preserves the runtime, model, compiled web assets and their licenses. Open the extracted FRAUDNET-X folder.

1. Double-click **SETUP_FRAUDNET.bat** to check the bundled Python, SQLite, TLS library, frontend and model. This check works offline.
2. Double-click **START_FRAUDNET.bat**. Keep its console open and visit **http://127.0.0.1:8000** in your browser.
3. Choose the synthetic demo, select a transfer in the ledger, inspect its connections and save it as a case. Demo records and team records belong to separate workspaces.
4. Use **Ctrl+C** in the server console for shutdown. Restarting from the same extracted folder preserves data. Use `START_FRAUDNET.bat --port 8100` if port 8000 is busy.

To create a persistent team account, run `START_FRAUDNET.bat user investigator --role analyst` in a second terminal from this folder. Create a reviewer with the supervisor role. The password prompt hides your input. Sign out of the demo and sign in using the named account.

## Backup, restore and upgrade

Stop the process with Ctrl+C and close any other process using the database. Copy the **entire .local directory** to an access-controlled backup, including any SQLite journal files present. To test recovery, extract a fresh copy of the same release into a separate folder and copy the backed-up .local directory into it before starting. Open a known case there. Retain the original installation until you confirm the recovered record. When upgrading, use this same fresh-folder procedure. `FRAUDNET_DB` can point to a different writable SQLite file. Include its associated journal files when backing up that location.

## Developer build

Install Node and use `SETUP_FRAUDNET.bat` in a source checkout. Download the official [CPython 3.13.13 x64 embeddable distribution](https://www.python.org/downloads/release/python-31313/), then run `python scripts/build_portable.py path/to/python-3.13.13-embed-amd64.zip`. The packager verifies the published SHA-256 and collects an explicit list of runtime files. The release includes the original Python license. The source checkout launcher also accepts a Python 3.10+ executable through `FRAUDNET_PYTHON`.

The local service binds to the loopback interface and uses SQLite, a local model and static web assets. Browser access and filesystem permissions on the Windows account protect its files. Use the hosted architecture for remote access.
