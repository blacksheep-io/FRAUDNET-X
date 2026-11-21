# Experiment log

## Synthetic transfer baseline

The first recorded run trained on generator seed 73 and evaluated artifact `transfer-v1-9041d76337a3`. This experiment checks the training, inference, calibration and evaluation path on the included simulator. The artifact contains the full metric records and plotted curve samples.

| Window | Hour range | Rows |
| --- | --- | ---: |
| Model fitting | 0–57 | 2,900 |
| Probability calibration | 58–76 | 950 |
| Final evaluation | 77–95 | 950 |

The test window contains 96 positive simulation labels. A fixed score cutoff of 0.50 defines positive predictions. The review budget is 20 test transactions.

| Model | Average precision | ROC AUC | Brier score | F1 | Precision@20 | Recall@20 | TP / FP / TN / FN |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Logistic regression | 0.6858 | 0.9579 | 0.0484 | 0.6258 | 0.75 | 0.1563 | 51 / 16 / 838 / 45 |
| Naive Bayes | 0.6903 | 0.9595 | 0.0461 | 0.6347 | 0.75 | 0.1563 | 53 / 18 / 836 / 43 |
| Soft vote | 0.6920 | 0.9593 | 0.0471 | 0.6347 | 0.75 | 0.1563 | 53 / 18 / 836 / 43 |

The three models retrieved 15 positively labeled transfers in their top 20. The equal-weight vote yielded 18 false positives among 950 test events. The observed differences come from one simulated holdout. No external benchmark, graph-model comparison, confidence interval or analyst study has been completed.

Reproduce with `python -m backend.train_baseline`. The evaluator writes unrounded metrics with the model parameters in `backend/artifacts/transfer-baseline.json`.
