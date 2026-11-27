"""PostgreSQL storage for the hosted service. The portable edition imports SQLite only."""

import hashlib
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg.rows import dict_row


class Database:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, sql, params=()):
        return self.connection.execute(sql.replace("?", "%s"), params)

    def executemany(self, sql, rows):
        with self.connection.cursor() as cursor:
            cursor.executemany(sql.replace("?", "%s"), rows)


@contextmanager
def transaction(url):
    with psycopg.connect(url, row_factory=dict_row, connect_timeout=10, prepare_threshold=None) as connection:
        connection.execute("SET LOCAL statement_timeout = '45s'")
        yield Database(connection)


def migrate(url):
    migrations = sorted(Path(__file__).with_name("migrations").glob("*.sql"))
    if not migrations:
        raise RuntimeError("No migrations found.")
    with transaction(url) as db:
        db.execute("SELECT pg_advisory_xact_lock(765480201)")
        db.execute("""CREATE TABLE IF NOT EXISTS schema_migrations (
                   name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())""")
        applied = {r["name"]: r["sha256"] for r in db.execute("SELECT name,sha256 FROM schema_migrations")}
        if set(applied) - {p.name for p in migrations}:
            raise RuntimeError("Database requires a newer service version.")
        for path in migrations:
            sql = path.read_text(encoding="utf-8")
            digest = hashlib.sha256(sql.encode()).hexdigest()
            if path.name in applied:
                if applied[path.name] != digest:
                    raise RuntimeError("An applied migration has changed: " + path.name)
                continue
            db.connection.execute(sql)
            db.execute("INSERT INTO schema_migrations(name,sha256) VALUES (?,?)", (path.name, digest))
