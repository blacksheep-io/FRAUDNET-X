"""Provision named hosted accounts and run versioned database migrations."""

import argparse
import getpass

from . import store
from .cloud_config import database_url
from .data import Problem
from .postgres import migrate, transaction


def replace_password(db, user, password):
    encoded = store.encoded_password(password)
    db.execute("UPDATE users SET password_hash=? WHERE id=?", (encoded, user["id"]))
    db.execute("DELETE FROM sessions WHERE user_id=?", (user["id"],))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("migrate")
    create = actions.add_parser("create-user")
    create.add_argument("username")
    create.add_argument("--role", choices=("administrator", "analyst", "supervisor"), default="analyst")
    reset = actions.add_parser("reset-password")
    reset.add_argument("username")
    args = parser.parse_args()
    database = database_url()
    migrate(database)
    if args.action == "migrate":
        print("Database migrations are current.")
        return
    try:
        password = getpass.getpass("New password (12–256 characters): ")
        if password != getpass.getpass("Confirm new password: "):
            raise Problem("Passwords differ.")
        with transaction(database) as db:
            operator = {"scope": "team", "username": "system/operator"}
            if args.action == "create-user":
                store.add_user(db, args.username, password, args.role)
                store.audit(db, operator, f"Provisioned {args.role} account {args.username}")
            else:
                user = db.execute("SELECT * FROM users WHERE username=? AND scope='team' FOR UPDATE",
                                  (args.username,)).fetchone()
                if not user:
                    raise Problem("Named team account was not found.")
                replace_password(db, user, password)
                store.audit(db, operator, f"Reset password and revoked sessions for {args.username}")
    except Problem as exc:
        parser.exit(1, str(exc) + "\n")
    print("Account updated.")


if __name__ == "__main__":
    main()
