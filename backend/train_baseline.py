"""Fit and evaluate the milestone transfer models. Run python -m backend.train_baseline."""

import argparse
import hashlib
import json
import math
import statistics
from collections import Counter
from pathlib import Path

from .models import ARTIFACT, CHANNELS, FAMILIES, POLICY_THRESHOLD, component_scores
from .models import demo_records, logits, observations, sigmoid


def fit_logistic(rows):
    amounts = [value for value, _, _ in rows]
    center, scale = statistics.mean(amounts), statistics.pstdev(amounts) or 1.0
    samples = [((value - center) / scale, CHANNELS.index(kind), y) for value, kind, y in rows]
    count = len(samples)
    rate = sum(y for _, _, y in rows) / count
    bias = math.log(rate / (1 - rate))
    weight = 0.0
    channels = [0.0] * len(CHANNELS)
    for _ in range(240):
        bias_grad = amount_grad = 0.0
        channel_grads = [0.0] * len(CHANNELS)
        for amount, index, label in samples:
            error = sigmoid(bias + weight * amount + channels[index]) - label
            bias_grad += error
            amount_grad += error * amount
            channel_grads[index] += error
        bias -= 0.7 * bias_grad / count
        weight -= 0.7 * (amount_grad / count + 0.002 * weight)
        channels = [
            c - 0.7 * (g / count + 0.002 * c) for c, g in zip(channels, channel_grads)
        ]
    return dict(center=center, scale=scale, bias=bias, amount_weight=weight, channels=dict(zip(CHANNELS, channels)))


def fit_bayes(rows):
    groups = []
    for label in (0, 1):
        items = [(value, channel) for value, channel, y in rows if y == label]
        values = [value for value, _ in items]
        counts = Counter(channel for _, channel in items)
        groups.append(dict(
            prior=len(items) / len(rows),
            mean=statistics.mean(values),
            variance=max(statistics.pvariance(values), 1e-6),
            channels={k: (counts[k] + 1) / (len(items) + len(CHANNELS)) for k in CHANNELS},
        ))
    return groups


def fit_calibration(scores, labels):
    """Two-parameter sigmoid, with a small penalty around the identity map."""
    bias, slope = 0.0, 1.0
    for _ in range(35):
        db, ds = bias * 0.1, (slope - 1.0) * 0.1
        hbb, hss, cross = 0.1, 0.1, 0.0
        for x, y in zip(scores, labels):
            p = sigmoid(bias + slope * x)
            curvature = p * (1 - p)
            db += p - y
            ds += x * (p - y)
            hbb += curvature
            hss += curvature * x * x
            cross += curvature * x
        det = hbb * hss - cross * cross
        step_b = (hss * db - cross * ds) / det
        step_s = (hbb * ds - cross * db) / det
        bias -= max(-1, min(1, step_b))
        slope -= max(-1, min(1, step_s))
        if max(abs(step_b), abs(step_s)) < 1e-8:
            break
    return dict(bias=bias, slope=slope)


def evaluate(scores, labels, k=20):
    # Stable input order breaks ties only for the analyst review budget.
    ranked = sorted(zip(scores, labels), key=lambda item: -item[0])
    positives = sum(labels)
    negatives = len(labels) - positives
    if not positives or not negatives:
        raise ValueError("Evaluation window must contain both classes to report ROC AUC.")
    found = seen = 0
    ap = roc = prev_fpr = prev_recall = 0.0
    curve = [dict(recall=0.0, precision=1.0)]
    for index, (score, label) in enumerate(ranked):
        seen += 1
        found += label
        if index + 1 < len(ranked) and ranked[index + 1][0] == score:
            continue
        recall = found / positives
        precision = found / seen
        fpr = (seen - found) / negatives
        ap += (recall - prev_recall) * precision
        roc += (fpr - prev_fpr) * (recall + prev_recall) / 2
        curve.append(dict(recall=recall, precision=precision))
        prev_recall, prev_fpr = recall, fpr
    k = min(k, len(labels))
    top_hits = sum(y for _, y in ranked[:k])
    tp = sum(y for s, y in ranked if s >= POLICY_THRESHOLD)
    fp = sum(1 - y for s, y in ranked if s >= POLICY_THRESHOLD)
    fn = positives - tp
    tn = negatives - fp
    # Downsample only the displayed curve. Metrics above use every distinct score.
    plot = [curve[i] for i in sorted({round(j * (len(curve) - 1) / 40) for j in range(41)})]
    return dict(
        test_count=len(labels), positives=positives, threshold=POLICY_THRESHOLD, k=k,
        ap=ap, roc_auc=roc, f1=2 * tp / (2 * tp + fp + fn),
        brier=statistics.mean((p - y) ** 2 for p, y in ranked),
        precision_at_k=top_hits / k, recall_at_k=top_hits / positives,
        false_positives_per_10k=10000 * fp / len(labels),
        confusion=dict(tp=tp, fp=fp, tn=tn, fn=fn), pr_curve=plot,
    )


def train(seed=73, count=4800):
    raw = demo_records(seed=seed, count=count)
    fit, calibration, test = [], [], []
    for row in raw:
        target = fit if row["time"] < 58 else calibration if row["time"] < 77 else test
        target.append((*observations(row), row["label"]))
    if any({y for _, _, y in subset} != {0, 1} for subset in (fit, calibration, test)):
        raise ValueError("All three chronological windows require examples of both classes.")
    params = dict(logistic=fit_logistic(fit), bayes=fit_bayes(fit))
    calibration_logits = [logits(value, kind, params) for value, kind, _ in calibration]
    params["calibration"] = [
        fit_calibration(xs, [y for _, _, y in calibration]) for xs in zip(*calibration_logits)
    ]
    reference = dict(log_amount=statistics.median(row[0] for row in fit),
                     channel=Counter(row[1] for row in fit).most_common(1)[0][0])
    fingerprint = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()[:12]
    version = f"transfer-v1-{fingerprint}"
    scores = [component_scores(value, kind, params) for value, kind, _ in test]
    labels = [y for _, _, y in test]
    records = []
    for name, values in zip((*FAMILIES, "Soft vote"), (*zip(*scores), [sum(pair) / 2 for pair in scores])):
        records.append(dict(
            id=name.lower().replace(" ", "-"), name=name, version=version, dataset="Synthetic transfers",
            seed=seed, split="Hour 0–57 fit / 58–76 calibration / 77–95 test",
            **evaluate(values, labels),
        ))
    return dict(schema=1, version=version, parameters=params, reference=reference,
                training=dict(seed=seed, count=count, fit=len(fit), calibration=len(calibration), test=len(test)),
                evaluation=records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=73)
    parser.add_argument("--count", type=int, default=4800)
    parser.add_argument("--output", type=Path, default=ARTIFACT)
    args = parser.parse_args()
    artifact = train(args.seed, args.count)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(artifact["version"], artifact["training"])
    for record in artifact["evaluation"]:
        print(f"{record['name']:<20} AP {record['ap']:.4f}  ROC AUC {record['roc_auc']:.4f}  "
              f"Brier {record['brier']:.4f}  P@{record['k']} {record['precision_at_k']:.3f}")


if __name__ == "__main__":
    main()
