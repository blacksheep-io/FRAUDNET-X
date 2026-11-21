# FRAUDNET-X

**Intelligent Financial Fraud Detection and Investigation System**

A local investigation workbench for tracing transfers, inspecting model scores, and keeping evidence with a case. The bundled Meridian workspace contains 320 deterministic synthetic transfers. The application calculates its network, queue, and dashboard from those records. The Research lab reads the held-out measurements shipped with the versioned model.

![Network explorer showing synthetic account relationships and transfer evidence](docs/network-explorer.png)

## Windows quick start

Install Node.js 22 or newer with npm and Python 3.10 or newer. From this repository run:

```bat
SETUP_FRAUDNET.bat
START_FRAUDNET.bat
```

Open [the local workbench](http://127.0.0.1:8000) and choose **Open synthetic demo**. Setup installs the locked frontend dependencies and builds the client. The Python service uses its standard library. Once setup finishes, startup and model scoring work offline on a CPU. Stop the service with Ctrl+C. Set `FRAUDNET_PYTHON` to choose a specific Python executable on Windows.

On Linux or macOS run `npm --prefix frontend ci`, `npm --prefix frontend run build`, then `python3 -m backend.server` from the repository root.

## Follow a transfer into a case

1. Open **Network explorer**, choose an account, and switch to its one-hop neighborhood. Use **Trace path** to find directed connections within the selected time window.
2. Select a transfer from the inspector or the **Transactions** ledger. Review the model version, component scores, and supporting observations. **Ctrl+K** searches account IDs and transfer references across the active dataset.
3. Create a case, add an evidence note, and submit it for review. Export the case record as text. **Audit trail** records the actions taken.
4. Open **Research lab** to compare logistic regression, naïve Bayes, and an equal-weight soft vote over their calibrated scores. The charts use held-out synthetic transfers. For the definitions, calibration protocol, and reproducible commands, see [ML methodology](docs/ML_METHODOLOGY.md) and the [experiment log](docs/EXPERIMENT_LOG.md).

Demo sessions have isolated workspaces and an eight-hour session lifetime. For a persistent team workspace, create named accounts in another terminal. Each command prompts for a password. Team analysts and supervisors share a workspace. A supervisor can review submitted cases, close them, or return them for further evidence.

```sh
python -m backend.server user investigator --role analyst
python -m backend.server user reviewer --role supervisor
```

Sign out of the demo and use **Investigator sign-in**. A named account can start with **Load demo dataset** or import CSV, then select **Run detection**. By default the service stores data under `.local/`. Set `FRAUDNET_DB` to change the SQLite database path. Keep that directory when upgrading a local installation.

## Dataset and scoring scope

| Source | Supported in this milestone |
| --- | --- |
| Synthetic Meridian transfers | One-click demo, directed graph, model scores, evidence, cases and audit |
| PaySim-shaped CSV | Validate and import up to 5,000 rows, inspect endpoints and run the synthetic-trained transfer scorer for exploration |
| European anonymized card CSV | Import and browse elapsed time, amounts, and transaction records. A card-specific trained model is future work. Account links are unavailable in this schema. |

The browser accepts CSV files up to 3 MB. The server enforces a separate 8 MiB JSON request limit. Import rejects an invalid batch with a diagnostic. The trained transfer scorer is a synthetic research baseline. Its evaluation does not establish performance on bank data or PaySim. A case is a human record of review. A model score or network path alone cannot establish wrongdoing.

## Research and engineering

The independent research question asks whether temporal and relational context can improve the prioritization of suspicious financial activity. This first milestone implements the local investigation workflow. The proposed PostgreSQL service, broader classifier suite, learned graph models, and chronological external benchmarks are later milestones.

| Resource | What it covers |
| --- | --- |
| [Academic proposal (PDF)](FRAUDNET-X_Project_Proposal.pdf) · [editable Word report](FRAUDNET-X_Project_Proposal.docx) | Lab 1 submission, diagrams and research plan |
| [Project overview](docs/PROJECT_OVERVIEW.md) · [requirements](docs/REQUIREMENTS.md) | Scope, Lab 1 matrix and workflow |
| [Architecture](docs/SYSTEM_ARCHITECTURE.md) · [database](docs/DATABASE_DESIGN.md) · [API](docs/API_DOCUMENTATION.md) | Runtime boundaries, persisted data and HTTP contract |
| [Testing](docs/TESTING_STRATEGY.md) · [roadmap](docs/DEVELOPMENT_ROADMAP.md) · [handoff](docs/HANDOFF.md) | Verification, scope and continuation |
| [Engineering decisions](docs/DECISIONS.md) | Local implementation choices and trade-offs |

```sh
python -m unittest discover -s backend/tests -v
npm --prefix frontend run build
```

For frontend development run the backend and `npm --prefix frontend run dev` in separate terminals. Vite proxies API requests to the local service. The release configuration serves both the compiled assets and the API at the same loopback origin.
