"""Schema validation and conversion for locally uploaded research data."""

import csv
import io
import math
from pathlib import Path

from .models import CHANNELS


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


MAX_RECORDS = 5000


def field(value, name, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise Problem(f"{name} must be between 1 and {limit} characters.")
    return value.strip()


def nonnegative(value, label):
    try:
        value = float(value)
    except (ValueError, TypeError, OverflowError):
        raise Problem(f"{label} must be numeric.") from None
    if not math.isfinite(value) or value < 0 or value > 1e16:
        raise Problem(f"{label} must be finite and between zero and 10 quadrillion.")
    return value


def parse_csv(name, source_text):
    name = field(name, "Dataset name", 180)
    if not isinstance(source_text, str) or not source_text.strip():
        raise Problem("Select a nonempty CSV file.")
    if "\x00" in source_text:
        raise Problem("CSV input contains a null byte.")
    reader = csv.DictReader(io.StringIO(source_text.lstrip("\ufeff"), newline=""), strict=True)
    try:
        headers = reader.fieldnames or []
        if not headers or len(headers) != len(set(headers)) or any(not h.strip() for h in headers):
            raise Problem("CSV column names must be present and unique.")
        card_features = ["V" + str(i) for i in range(1, 29)]
        if {"step", "type", "amount", "nameOrig", "nameDest"} <= set(headers):
            kind = "paysim"
        elif {"Time", "Amount", *card_features} <= set(headers):
            kind = "card"
        else:
            raise Problem("Expected PaySim step,type,amount,nameOrig,nameDest or European card Time,Amount,V1–V28.")
        rows = []
        for index, row in enumerate(reader, 1):
            if index > MAX_RECORDS:
                raise Problem(f"The local explorer accepts up to {MAX_RECORDS:,} records per file.", 413)
            try:
                if None in row or None in row.values():
                    raise Problem("The field count differs from the header.")
                amount = nonnegative(row["amount" if kind == "paysim" else "Amount"], "Amount")
                time = nonnegative(row["step" if kind == "paysim" else "Time"], "Event time")
                label = row.get("isFraud" if kind == "paysim" else "Class", "").strip()
                if label not in ("", "0", "1"):
                    raise Problem("The label must be blank, 0, or 1.")
                source = target = None
                tx_type = "CARD"
                features = {}
                if kind == "paysim":
                    if not time.is_integer():
                        raise Problem("PaySim step must be a whole hour.")
                    source = field(row["nameOrig"], "Origin account", 140)
                    target = field(row["nameDest"], "Destination account", 140)
                    tx_type = field(row["type"], "Transaction type", 50).upper()
                    if tx_type not in CHANNELS:
                        raise Problem(f"Unsupported PaySim type. Expected one of {', '.join(CHANNELS)}.")
                else:
                    for column in card_features:
                        try:
                            value = float(row[column])
                        except (ValueError, OverflowError):
                            raise Problem(f"{column} must be numeric.") from None
                        if not math.isfinite(value):
                            raise Problem(f"{column} must be finite.")
                        features[column] = value
                rows.append(dict(ref=f"TX-{index:06d}", time=time, source=source, target=target,
                                 type=tx_type, amount=amount, label=int(label) if label else None,
                                 features=features))
            except Problem as exc:
                raise Problem(f"CSV record {index}: {exc}", exc.status) from None
    except csv.Error as exc:
        raise Problem(f"Invalid CSV near line {reader.line_num}: {exc}") from None
    if not rows:
        raise Problem("CSV has a header but contains no records.")
    return Path(name).name, kind, rows
