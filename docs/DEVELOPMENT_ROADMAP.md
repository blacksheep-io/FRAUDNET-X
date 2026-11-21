# Development roadmap

The academic proposal uses a 12-week semester planning assumption. The Lab 1 deadline of 23 November 2026 applies to the requirement-analysis report. Each engineering milestone below ends in an observable result.

| Stage | Deliverable | Acceptance evidence |
| --- | --- | --- |
| 1. Requirements and design | Lab 1 report and engineering requirements. | Group members can locate all required scenario, behavioral and flow models in the [coverage matrix](REQUIREMENTS.md). Fill the cover's personal and submission fields before handing in the report. |
| 2. Local application foundation | React workspace, Python HTTP API, scoped sessions and SQLite persistence. | Start a fresh workspace, authenticate, reload it and confirm role restrictions and persisted state. |
| 3. Investigation workflow | CSV validation, ledger, account graph, case notes, supervisor review and reporting. | Inspect a synthetic transfer, follow its account links, open a case, add evidence, review it and download the case report. Exercise malformed imports and unauthorized case requests. |
| 4. Detection and evaluation | Versioned scoring artifacts and a comparison of measured model outputs. | Recreate the synthetic experiment from its seed and configuration. Verify every displayed metric against held-out rows. Then benchmark the proposed ensemble on authorized public data and record positive counts and uncertainty. |
| 5. Temporal and graph research | Prior-history features, matched baseline comparisons and controlled coordination scenarios. | At a time step, build features only from earlier steps. Report transaction-level and group-level results using their respective labels. Test performance under distribution shifts and a fixed alert budget. |
| 6. Semester delivery | Verified integrated workflow, setup guide, research report and handoff. | Repeat the demo on a clean machine, test permissions and failure handling, inspect both desktop and narrow layouts, and publish the measurements and limitations. |

## Engineering progression

The first repository milestone combines a local service, a bounded interactive graph and a demonstrable case workflow from stages 2–4. The first files are the frontend entry point and API contract, the network explorer, ledger and case views, followed by the service schema, dataset adapters, inference code and workflow tests. Each experiment result needs its own provenance and supported data profile.

The next research comparison adds strictly prior account and time-window features to the transaction baseline on matched PaySim test rows. Proposed scale work includes PostgreSQL, background job persistence, migrations from the local schema and indexed queries. GraphSAGE, GAT, temporal graph networks and Elliptic evaluation depend on data access, labels, compute and the measured value of simpler historical features.

## Open dependencies

Public benchmark runs require the appropriate data release and permission to use it. The repository does not require external dataset downloads for its synthetic demo. A volunteer evaluation of the investigation interface depends on appropriate approval and recruitment. The locally measured demo workflow is a starting point for those later studies.
