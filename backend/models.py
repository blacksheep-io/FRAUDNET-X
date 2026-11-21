"""Inference and deterministic demonstration data for the synthetic transfer baseline."""

import json
import math
import random
from functools import lru_cache
from pathlib import Path


ARTIFACT = Path(__file__).parent / "artifacts" / "transfer-baseline.json"
POLICY_THRESHOLD = 0.5
CHANNELS = ("TRANSFER", "CASH_OUT", "PAYMENT", "CASH_IN", "DEBIT")
FAMILIES = ("Logistic regression", "Naive Bayes")


def demo_records(seed=41, count=320):
    """Four simulated days, three local account communities and cross-community transfers."""
    rng = random.Random(seed)
    groups = [[f"AC-{base + i:04}" for i in range(11)] for base in (1040, 2160, 3280)]
    records = []
    for i in range(count):
        step = 96 * i // count
        cluster = rng.randrange(len(groups))
        group = groups[cluster]
        label = int(rng.random() < 0.075)
        if label:
            channel = rng.choices(CHANNELS, weights=(60, 29, 5, 4, 2))[0]
            amount = rng.lognormvariate(7.85, 1.05)
            source = rng.choice(group[:4])
            target = rng.choice(groups[(cluster + 1) % len(groups)][:4])
        else:
            channel = rng.choices(CHANNELS, weights=(15, 14, 43, 19, 9))[0]
            amount = rng.lognormvariate(5.35, 1.25)
            source = rng.choice(group[1:])
            target = group[0] if rng.random() < 0.7 else rng.choice([x for x in group if x != source])
            if rng.random() < 0.35:
                source, target = target, source
        records.append(dict(ref=f"TX-{seed:03}-{i + 1:05}", time=step, source=source, target=target,
                            type=channel, amount=round(amount, 2), label=label))
    return records


def sigmoid(value):
    return 1.0 / (1.0 + math.exp(-max(-40.0, min(40.0, value))))


def observations(row):
    amount = float(row["amount"])
    if not math.isfinite(amount) or amount < 0:
        raise ValueError("Scoring requires a finite, nonnegative transaction amount.")
    channel = str(row["type"]).strip().upper()
    if channel not in CHANNELS:
        raise ValueError(f"Unsupported transfer type {channel!r}.")
    return math.log1p(amount), channel


def logits(log_amount, channel, params):
    lr = params["logistic"]
    standardized = (log_amount - lr["center"]) / lr["scale"]
    linear = lr["bias"] + lr["amount_weight"] * standardized + lr["channels"][channel]
    log_joint = []
    for group in params["bayes"]:
        variance = group["variance"]
        gaussian = -0.5 * (math.log(variance) + (log_amount - group["mean"]) ** 2 / variance)
        log_joint.append(gaussian + math.log(group["prior"] * group["channels"][channel]))
    return linear, log_joint[1] - log_joint[0]


def component_scores(log_amount, channel, params):
    return [
        sigmoid(mapping["bias"] + mapping["slope"] * value)
        for mapping, value in zip(params["calibration"], logits(log_amount, channel, params))
    ]


@lru_cache(maxsize=1)
def load_artifact():
    with ARTIFACT.open(encoding="utf-8") as stream:
        artifact = json.load(stream)
    if artifact.get("schema") != 1:
        raise ValueError("Unsupported model artifact schema.")
    return artifact


def score_records(kind, records):
    if str(kind).lower() not in ("demo", "synthetic", "transfer", "paysim"):
        raise ValueError("This baseline supports synthetic transfers and exploratory PaySim scoring only.")
    artifact = load_artifact()
    params = artifact["parameters"]
    reference = artifact["reference"]
    results = []
    for row in records:
        log_amount, channel = observations(row)
        parts = component_scores(log_amount, channel, params)
        score = sum(parts) / len(parts)
        amount_reference = component_scores(reference["log_amount"], channel, params)
        channel_reference = component_scores(log_amount, reference["channel"], params)
        amount_effect = 100 * (score - sum(amount_reference) / len(amount_reference))
        channel_effect = 100 * (score - sum(channel_reference) / len(channel_reference))
        results.append({
            "score": score,
            "components": dict(zip(FAMILIES, parts)),
            "reasons": [
                f"Amount changes the vote by {amount_effect:+.1f} percentage points versus the training median, holding type fixed.",
                f"{channel} changes the vote by {channel_effect:+.1f} points versus {reference['channel']}, holding amount fixed.",
            ],
            "model_version": artifact["version"],
        })
    return results


def experiments():
    """Evaluation records for the shipped artifact only, measured on synthetic holdout rows."""
    return load_artifact()["evaluation"]
