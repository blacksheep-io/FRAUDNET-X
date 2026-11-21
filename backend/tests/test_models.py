import json
import math
import unittest

from backend.models import demo_records, experiments, load_artifact, score_records
from backend.train_baseline import evaluate, train


class TransferModelTests(unittest.TestCase):
    def test_demo_has_event_links_and_consistent_time(self):
        records = demo_records()
        self.assertEqual(records, demo_records())
        self.assertEqual(len({r["ref"] for r in records}), len(records))
        self.assertEqual(sorted(r["time"] for r in records), [r["time"] for r in records])
        self.assertTrue(all(r["source"] != r["target"] for r in records))
        self.assertEqual({r["label"] for r in records}, {0, 1})

    def test_vote_and_label_independence(self):
        event = demo_records()[0]
        changed = {**event, "time": 100000, "label": 1 - event["label"], "source": "NEW"}
        first, second = score_records("paysim", [event, changed])
        self.assertEqual(first, second)
        self.assertAlmostEqual(first["score"], sum(first["components"].values()) / 2)
        self.assertTrue(0 <= first["score"] <= 1)
        self.assertEqual(len(first["reasons"]), 2)

    def test_invalid_domain_and_input(self):
        with self.assertRaises(ValueError):
            score_records("card", [{"amount": 0}])
        for amount in (-1, math.nan, math.inf):
            with self.assertRaises(ValueError):
                score_records("demo", [dict(amount=amount, type="TRANSFER")])
        with self.assertRaises(ValueError):
            score_records("demo", [dict(amount=10, type="UNKNOWN")])

    def test_full_metrics_handle_ties(self):
        result = evaluate([0.9, 0.6, 0.6, 0.1], [1, 0, 1, 0], k=2)
        self.assertAlmostEqual(result["ap"], 0.5 + 0.5 * (2 / 3))
        self.assertAlmostEqual(result["roc_auc"], 0.875)
        self.assertEqual(result["precision_at_k"], 0.5)
        self.assertEqual(result["confusion"], dict(tp=2, fp=1, tn=1, fn=0))

    def test_shipped_artifact_and_holdout_are_reproducible(self):
        shipped = load_artifact()
        rebuilt = train()
        # libm and statistics can differ in their last bits across Python builds.
        self.assertEqual(shipped["training"], rebuilt["training"])
        for old, new in zip(experiments(), rebuilt["evaluation"]):
            self.assertEqual(old["confusion"], new["confusion"])
            self.assertAlmostEqual(old["ap"], new["ap"], places=8)
            self.assertAlmostEqual(old["brier"], new["brier"], places=8)
            self.assertEqual(sum(old["confusion"].values()), old["test_count"])
        json.dumps(rebuilt, allow_nan=False)


if __name__ == "__main__":
    unittest.main()
