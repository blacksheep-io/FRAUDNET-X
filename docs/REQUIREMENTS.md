# Requirements and Lab 1 coverage

FRAUDNET-X supports human review of suspicious financial transactions. An analyst needs to identify a payment, inspect the observations behind its score, follow recorded account links and preserve the evidence used in a case decision.

## CSTE 3208 Lab 1

The assignment is one group report on introduction and requirement analysis, due **23 November 2026**. The page numbers below refer to the [22-page proposal](../FRAUDNET-X_Project_Proposal.pdf). The [editable report](../FRAUDNET-X_Project_Proposal.docx) contains the same sections.

| Assignment item | Proposal pages | Evidence |
| --- | --- | --- |
| Cover with project title, group number, student names and IDs | 1 | Project and course are identified. Fill in the group number and each student's name and ID before submission. |
| Introduce the project | 2, 4 | Executive summary, background, problem statement and proposed solution. |
| Define scope, objectives and goals | 5 | Measurable objectives, semester implementation boundary and research extensions. |
| Define requirements, including functional and nonfunctional requirements | 6–7 | FR-01 through FR-16 and NFR-01 through NFR-09, including priorities and measurable design targets. |
| Use case diagram with primary and secondary actors | 8 | Figure 1 identifies the analyst, investigation supervisor, administrator, dataset provider and detection engine. |
| Describe three major use cases | 8 | UC-01 analyzes transactions, UC-02 investigates suspicious activity, and UC-03 reviews and manages a case. |
| Two activity diagrams | 9 | Figures 2 and 3 model scoring an accepted dataset and triaging an alert for possible investigation. |
| Two sequence diagrams for two other processes | 10 | Figures 4 and 5 model upload validation and supervisor review of a submitted case. |
| Level 0 and Level 1 data flow diagrams | 11 | Figures 6 and 7 preserve external flows F1–F13 across the context and decomposed views. |

The actual submission date and optional academic supervisor field are also editable on the cover. The verification above concerns report coverage. Implementation progress is tracked against the software requirements below.

## Requirements for the local workbench

| Capability | Observable acceptance condition | Boundary |
| --- | --- | --- |
| Data intake | A supported CSV yields inspectable transaction records. A malformed record produces an import error with a location or reason. | Local files are limited to 5,000 rows per upload. PaySim preserves transfer endpoints. European card data preserves anonymous transaction fields. |
| Risk scoring | Opening a scored transfer reveals the model version, component scores and explanation. A repeated score for the same model version has one persisted prediction per transaction. | The initial artifact learns from synthetic transfers. Evaluation claims belong to that data and its stated split. |
| Relationship exploration | Investigators can find an account, select a time window, inspect incoming and outgoing transfers, trace a directed path and open a case from a transfer. | The overview shows up to 50 nodes and 140 directed links. Path search uses all filtered records in the loaded dataset. Card data has no account graph. |
| Investigation | Opening a case links a transaction to the case record. A reviewer can inspect notes, assignment, event history and a downloadable report. | The local release uses scoped case records and explicit review states. The proposed design also covers richer evidence attachments and background jobs. |
| Access and audit | Protected requests require a session. The API enforces scope and reviewer permissions. A case transition records who made the change. | Local demonstrations require synthetic or appropriately authorized data. |
| Experiment comparison | Each displayed metric is traceable to a dataset, model and evaluation run. | Baseline results on synthetic data and proposed experiments on public datasets have different scopes. |

Research asks whether prior temporal and relational information improves detection and prioritization. A path in the graph shows observed connectivity. Inferring coordination requires additional evidence such as event order and a suitable group-level evaluation.
