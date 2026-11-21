# FRAUDNET-X

FRAUDNET-X is an independent academic financial fraud detection and investigation project. Its central research question is whether combining transaction classification with temporal and relational evidence improves the identification and prioritization of suspicious activity.

## Starting point

The workspace audit found an initialized Git directory and the editable and rendered Lab 1 proposal. It contained no application code, dependency manifests, database or deployment configuration. The academic report establishes the research direction and proposed semester architecture. The first engineering milestone targets a runnable, local analyst workbench.

## Following a lead

1. Enter a local workspace and load synthetic demo transactions or import a supported CSV.
2. Inspect the ledger and available model output. A risk score prioritizes review. The underlying transaction and its source remain available as evidence.
3. Open the network view for a dataset with account identifiers. Select an account to see total inflow, outflow and its transfers. Switch to **1 hop** to focus on immediate counterparties.
4. Select **Trace path** and choose a destination by clicking another account or searching by ID. The explorer finds a shortest directed connection using records in the selected time window. The inspector shows its ordered accounts. Examine individual event times to establish a time-respecting sequence.
5. Inspect a transfer and open an investigation. Preserve observations in case notes, submit the case for review and export the case record.

## Implementation boundary

The frontend uses React and TypeScript. The network explorer derives its graph from observed transfer endpoints and totals from the selected records. Keyboard users can select accounts, zoom and pan the map. The first local service uses Python and SQLite. The browser and API share an origin in the built application.

The proposal describes a subsequent FastAPI service, PostgreSQL, a separately scheduled model worker, a broader ensemble and learned graph experiments. Those elements have their own delivery and evaluation milestones. The [roadmap](DEVELOPMENT_ROADMAP.md) gives completion criteria, and the [requirements matrix](REQUIREMENTS.md) locates the corresponding academic design.

## Data and interpretation

The reproducible demo includes synthetic behavior and synthetic labels. PaySim can supply source and destination identifiers for transfer graphs. The European card dataset supports transaction-level work with anonymous features and no account identifiers. Elliptic is a possible later cryptocurrency study with its own graph semantics and labels.

The project measures prediction quality separately from the usefulness of the investigation interface. A case decision is a human assessment. Meaningful benchmark comparisons require matched test records, chronological safeguards and a stated review budget.
