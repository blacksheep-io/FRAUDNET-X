# Transfer scoring methodology

The first release ships two CPU classifiers and their equal-weight soft vote. Each classifier learns from the deterministic synthetic transfer generator. The default training command fits the models once and writes numeric parameters, calibration mappings, the explanation reference and measured holdout results to a versioned JSON artifact. The server loads this artifact for inference.

```sh
python -m backend.train_baseline
python -m unittest discover -s backend/tests -p "test_models.py"
```

## Data and task

The training fixture uses seed 73, 4,800 records and 96 hourly steps. A latent simulation label controls overlapping distributions for amount and transaction type. Separate generation rules provide account communities and directed cross-community transfers for graph inspection. The application demo uses seed 41 and 320 transfers. The synthetic label is a generator outcome. An analyst records a separate case decision.

Only transaction amount and channel enter the classifiers. Account identifiers, balance fields, time, case decisions and labels do not enter inference. The public card dataset requires its own trained artifact because it lacks the transfer channel and account endpoints. PaySim rows use the transfer adapter for exploration. Their amount units, type frequencies and simulator mechanisms can differ materially from the training fixture. Transfer scores on those rows have no measured PaySim calibration or benchmark performance.

## Training and scoring

1. Split records by complete hour. Fit parameters on hours 0–57, fit calibration mappings on 58–76, and evaluate once on 77–95. The training command requires both label classes in every window.
2. Fit regularized logistic regression to standardized log(1 + amount) and five channel indicators. Estimate the amount mean and scale using the fit subset.
3. Fit a naive Bayes classifier with one class-conditional Gaussian for log amount and smoothed categorical channel frequencies for each label.
4. For each classifier, fit a two-parameter sigmoid mapping on its calibration-window logits. Average the two transformed scores with equal weights. The default review cutoff is 0.50. This cutoff is a demonstration policy.
5. Record the component scores and their mean with the artifact version. Explain the score through two single-field substitutions using training references. The amount comparison holds channel fixed and substitutes median log amount. The channel comparison holds amount fixed and substitutes the modal channel. Each displayed delta describes a change in model output. These deltas are sensitive to the chosen references and can interact.

The JSON artifact contains scalar and array data only. No executable model objects are deserialized. The version suffix hashes the fitted parameter values. Run a different training experiment without replacing the shipped artifact with `python -m backend.train_baseline --seed 74 --output research-run.json`. Restart the server after deliberately replacing its active artifact.

## Evaluation and scope

Average precision uses the full precision–recall step function over score ties. ROC AUC uses trapezoidal integration of the ROC curve. The research view stores a sampled PR curve for plotting. Other measures include Brier score, F1, the confusion matrix, precision and recall at a review budget of 20, and false positives per 10,000 evaluated events. Ranking ties at the review-budget boundary use chronological input order.

The generator controls both the training and test distributions. A later time window verifies the pipeline's chronology but cannot establish real-world transfer, shift robustness or coordinated group discovery. The network view currently supports human exploration. Supervised graph learning, PaySim ablations, the card-specific ensemble and experiments on labeled coordinated activity remain research milestones.
