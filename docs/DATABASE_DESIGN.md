# Local investigation database

The first milestone uses SQLite with foreign keys, write-ahead logging and one connection per request. Run the app with `--db PATH` or set `FRAUDNET_DB` to select the database file. Its default location is `.local/fraudnet.sqlite3`. The version-one schema is in [backend/schema.sql](../backend/schema.sql). Startup checks the database version before creating missing tables.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : signs_in
    DATASETS ||--o{ TRANSACTIONS : contains
    TRANSACTIONS ||--o{ PREDICTIONS : scores
    TRANSACTIONS ||--o{ CASES : anchors
    CASES ||--o{ CASE_EVENTS : records
```

| Table | Keys and purpose |
| --- | --- |
| users | Integer primary key and unique username. Stores role, workspace scope and a salted PBKDF2 password hash for named accounts. |
| sessions | SHA-256 digest of a high-entropy opaque token as primary key, user foreign key and expiry timestamp. Logout invalidates the row. |
| datasets | Dataset ID, workspace scope, name, profile, synthetic flag and import timestamp. The scope and ID index supports dataset selection. |
| transactions | Dataset foreign key with a unique dataset and reference pair. Carries source event order, optional endpoints, amount, transfer type, optional supplied label and card features where applicable. |
| predictions | A unique transaction and model-version pair. Holds the score, component outputs, explanations and scoring timestamp. Replaying the same artifact preserves the first stored prediction. |
| cases | Foreign key to the transaction, team assignee, state, title and time opened. |
| case_events | Append-only observations and workflow history keyed to the case. Actor and UTC timestamp identify the origin of each entry. |
| audit | Workspace-scoped, ordered records of successful sign-in, imports, model runs, case changes and exports. The workbench displays the most recent 100 entries. |

## Integrity and boundaries

Imports validate every record before publication. A successful write commits its state and audit entries together. Scoring uses the immutable model artifact and validates the number of returned predictions. Case actions recheck the selected case, workspace, assignee and current state inside the write transaction.

The local prototype treats a dataset and an account identifier together as the identity of a graph node. Graph edges derive from the selected dataset's transfers. Source labels, model outputs and investigator observations have separate storage. The UI derives alert queues from scores using the documented threshold. Model parameters and synthetic holdout metrics are versioned in the model artifact.

The academic proposal describes a broader PostgreSQL design with dedicated model registry, job, assignment, alert and evidence tables. The local implementation stores version references and workflow history in the tables above. Database migration, background scoring and a dedicated model registry are later engineering milestones.
