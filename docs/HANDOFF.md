# First milestone handoff

## Delivered

The repository contains the CSTE 3208 Lab 1 proposal and a local investigation application. The browser UI includes network exploration, ledger search, score inspection, model comparison, case evidence, audit history and report export. The Python service persists team accounts, scoped datasets, sessions, prediction records, cases and events in SQLite.

Source entry points are `frontend/src/App.tsx`, `frontend/src/Network.tsx`, `backend/server.py`, `backend/store.py` and `backend/models.py`. The schema is `backend/schema.sql`. Offline training and the versioned JSON artifact live in `backend/train_baseline.py` and `backend/artifacts/`. The academic proposal remains separate from the engineering documents.

## Run and verify

On Windows run `SETUP_FRAUDNET.bat`, then `START_FRAUDNET.bat`. Open the loopback URL printed by the service. Preserve `.local/` to keep existing team data. See the [README](../README.md) for named accounts, the [testing guide](TESTING_STRATEGY.md) for verification commands and the [experiment log](EXPERIMENT_LOG.md) for measured results.

## Next research milestone

Implement and evaluate a separately versioned European card model on a permitted local benchmark. Preserve chronological fit, calibration and holdout boundaries. Add a dataset-specific feature contract and test that card imports can never produce account edges. Record the dataset checksum, class counts and holdout metrics. Later comparisons can introduce random forest and boosted trees, a historical feature branch on PaySim and learned graph models.

The initial release uses a synthetic-trained transaction scorer. The graph provides evidence exploration. Full benchmark models, temporal graph learning, coordination recovery experiments, PostgreSQL migration and production rollout remain future work. Group details on the course report are placeholders for completion before submission.
