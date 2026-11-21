# Engineering decisions

| Decision | Reason and scope |
| --- | --- |
| Python standard library with SQLite for the first runnable milestone | A local evaluator can start the service without installing database infrastructure or ML packages. The proposal documents the intended FastAPI and PostgreSQL architecture for a later release. |
| Visible synthetic demo and separate named team accounts | An evaluator can explore immediately while keeping separate demo sessions isolated. Team accounts support supervisor review. |
| Fit models offline and store validated model parameters in JSON | Model provenance travels with the release. Starting the app or opening a case does not retrain a model. |
| Require real source and destination columns for graph features | PaySim-style transfer data supports directed links. Anonymized card records do not identify account relationships. |
| Derive views and aggregate counts from the selected dataset | The graph, ledger, model inspector and case record refer to the same transactions. |
| Private source repository | The user selected blacksheep-io as owner. The source package includes the original proposal and the generated synthetic baseline. Third-party PDFs, screenshots, uploads, credentials and local databases are excluded. |
