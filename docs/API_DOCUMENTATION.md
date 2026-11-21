# Investigation API

The built client and the API share the loopback server at `http://127.0.0.1:8000`. Start it from the repository root with `python -m backend.server`. The Vite development server proxies `/api` to the same service.

## Authentication

Create a named local account with `python -m backend.server user reviewer --role analyst` or `python -m backend.server user lead --role supervisor`. Each command prompts for a password of 12 to 256 characters. Named accounts share the local team workspace. A demo session creates a separate workspace with deterministic synthetic transfers, a completed scoring pass and an analyst identity. Its data stays in the local database. Opening a new demo session after signing out creates a new workspace.

Mutations accept JSON objects with `Content-Type: application/json`. The browser holds an eight-hour, HTTP-only, same-site session cookie. JSON errors use `{"error":"message"}`. The API returns 400 for invalid input, 401 for missing authentication, 403 for denied actions, 404 for inaccessible resources, 409 for invalid case transitions, 413 for oversized input and 422 for an incompatible scoring model.

| Method | Path | Input | Result |
| --- | --- | --- | --- |
| GET | `/api/session` | — | `{user}`. A signed-out session returns null. |
| POST | `/api/login` | `{username,password}` | `{user}` and session cookie. |
| POST | `/api/demo-session` | `{}` | `{user}` and session cookie for the synthetic workspace. |
| POST | `/api/logout` | `{}` | Revokes the current session. |
| GET | `/api/workspace?dataset_id=1` | Optional selected dataset ID | User, dataset inventory, selected dataset, transactions, cases, recent audit entries and experiment summaries. Defaults to newest dataset. |
| POST | `/api/datasets/demo` | `{}` | `{id}` for a new unscored synthetic dataset. |
| POST | `/api/datasets` | `{name,csv}` | Validates the complete CSV and returns the saved dataset ID. |
| POST | `/api/datasets/1/analyze` | `{}` | `{count,model_version}` for a synchronous batch scoring pass. |
| POST | `/api/cases` | `{transaction_id,title,assignee?}` | `{id}` for a case linked to the source transaction. Defaults to the signed-in investigator. Supervisors may assign another team member. |
| POST | `/api/cases/1/notes` | `{text}` | Adds a timestamped evidence note to an open case. |
| POST | `/api/cases/1/status` | `{status}` | Updates the case and appends its history in one transaction. |
| GET | `/api/cases/1/report` | — | Downloads a UTF-8 text report with the source transfer, latest score, model version, reasons, case evidence and review history. Logs the export. |

## Data contracts

Dataset records include `id`, `name`, `kind` and `synthetic`. The release supports `synthetic`, `paysim` and `card` profiles. API uploads accept at most 5,000 transactions per dataset and an 8 MiB JSON request. Validation identifies the first invalid record and rejects the batch. The frontend additionally limits local file selection to 3 MB.

PaySim CSVs require `step,type,amount,nameOrig,nameDest` and may include `isFraud`. The supported types are TRANSFER, CASH_OUT, PAYMENT, CASH_IN and DEBIT. European card CSVs require `Time,Amount,V1…V28` and may include `Class`. PaySim time is the simulation step in hours. Demo transfers also use hourly steps. Card time is elapsed seconds. Account endpoints come from transfer records and are null for card rows.

Transaction records expose `id,ref,time,source,target,type,amount,score,reasons,components,model_version`. An unscored record has a null score and model version, an empty component object and an empty reasons list. A scored transfer includes the individual learner outputs and model sensitivity explanations. The experiments field reports the shipped model's evaluation on synthetic holdout data across all selected datasets.

Cases expose `id,title,status,assignee,transaction_id,created_at,notes,history`. Each note or history entry includes `text,actor,at`. Timestamps use UTC. An assigned analyst or a supervisor can add notes to an open case and submit it for review. Supervisors can close or return a case in review and reopen a closed case. The workflow is `Open → In review → Closed`, with returns and reopening to `Open`. Readers in the same workspace can inspect cases and export reports.

## Verification

Run `python -m unittest discover -s backend/tests -v`. The service tests start an ephemeral loopback server and isolated database and exercise the public HTTP routes.
