# Local application architecture

The frontend is a React/TypeScript client built by Vite. It requests an authorized workspace snapshot from a loopback Python service. SQLite holds imported records and human investigation state. Model fitting is a separate command. Inference reads a versioned JSON artifact.

```mermaid
flowchart LR
  Browser["React workbench"] -->|same-origin JSON and session cookie| Http["HTTP API"]
  Http -->|validate CSV batches| Adapter["PaySim and card adapters"]
  Adapter --> Store["SQLite storage"]
  Http -->|authorize operations| Store
  Http -->|score transfer records| Model["CPU inference"]
  Train["Offline training"] -->|versioned JSON + evaluation| Model
  Model -->|scores and reasons| Store
  Store -->|workspace snapshot| Browser
  Store -->|authorized case record| Report["Text report"]
```

The stored endpoints form a directed multigraph. The client aggregates parallel transfers for display and links the investigator back to individual records. Path search respects edge direction and applies the active time window. An investigator must check individual timestamps to establish an ordered chain.

The server validates the local Host and mutation origin, checks the session and workspace, and wraps each database operation in a transaction. Named team users share a scope. Each anonymous demo has a private scope. Notes, case history and audit entries persist with the associated action. The API uses bounded local workloads and synchronous scoring. Moving to a queued worker and PostgreSQL requires an explicit migration and operational testing.
