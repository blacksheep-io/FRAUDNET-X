PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT,
 role TEXT NOT NULL CHECK(role IN ('analyst','supervisor')), scope TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS datasets (
 id INTEGER PRIMARY KEY, scope TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
 synthetic INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dataset_scope ON datasets(scope,id);
CREATE TABLE IF NOT EXISTS transactions (
 id INTEGER PRIMARY KEY, dataset_id INTEGER NOT NULL REFERENCES datasets(id), ref TEXT NOT NULL,
 time REAL NOT NULL, source TEXT, target TEXT, type TEXT NOT NULL, amount REAL NOT NULL,
 label INTEGER, features TEXT NOT NULL DEFAULT '{}', UNIQUE(dataset_id,ref)
);
CREATE INDEX IF NOT EXISTS dataset_time ON transactions(dataset_id,time,id);
CREATE TABLE IF NOT EXISTS predictions (
 id INTEGER PRIMARY KEY, transaction_id INTEGER NOT NULL REFERENCES transactions(id),
 score REAL NOT NULL CHECK(score BETWEEN 0 AND 1), model_version TEXT NOT NULL,
 reasons TEXT NOT NULL, components TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(transaction_id,model_version)
);
CREATE TABLE IF NOT EXISTS cases (
 id INTEGER PRIMARY KEY, transaction_id INTEGER NOT NULL REFERENCES transactions(id),
 title TEXT NOT NULL, assignee TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cases_tx ON cases(transaction_id);
CREATE TABLE IF NOT EXISTS case_events (
 id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES cases(id), kind TEXT NOT NULL,
 text TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_case ON case_events(case_id,id);
CREATE TABLE IF NOT EXISTS audit (
 id INTEGER PRIMARY KEY, scope TEXT NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_scope ON audit(scope,id);
PRAGMA user_version=1;
