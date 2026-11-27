# Independent research agenda

The project asks whether adding temporal and relational information improves prioritization of suspicious financial activity. The current artifact fits and calibrates classifiers on synthetic transfers. The graph exposes observed payments for human inspection. These two implemented capabilities provide a baseline for testing the proposed integration.

1. Compare a transaction-only score against the same classifier augmented with strictly historical account features. Split chronologically before preprocessing, resampling or calibration. Preserve identical test rows and disclose label prevalence.
2. Evaluate logistic regression, forest and boosted-tree classifiers and calibrated soft voting. Report average precision, threshold-specific precision/recall and review yield at fixed alert budgets with uncertainty across windows.
3. On data with actual endpoints, evaluate graph summaries and a learned graph model against the same transaction and time baselines. Derive edges using only information available at scoring time. Test coordinated-group discovery only when labels support that evaluation.
4. Test distribution shift, prediction calibration and the time and accuracy of analyst interpretation in a separately consented study. Keep model ranking, group discovery and investigator decisions as separate outcomes.

The [academic proposal](../FRAUDNET-X_Project_Proposal.pdf) sets out the research questions, established literature and planned scientific evaluation.
