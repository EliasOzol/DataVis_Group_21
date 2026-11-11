"""Radar overview data: stock per blood type as % of desired stock.

All blood types share one scale (% of desired stock), because absolute stock
sizes differ by a factor of ~50 between O+ and AB- (SPEC 4.1b design risk).
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from constants import BLOOD_TYPES, DESIRED_PATH, HIDDEN_RANGE, RANDOM_SEED, STOCK_PATH

HIDDEN_VALUE = "<5"  # privacy-masked small counts in the raw files


@dataclass(frozen=True)
class TypeStatus:
    blood_type: str
    stock: int | None  # None only when the date has no row for this type
    estimated: bool  # True when stock came from a hidden "<5" value (SPEC 3)
    desired: int
    pct_of_desired: float | None
    below_desired: bool | None


def normalise_blood_type(value: str) -> str:
    """Raw files write O as the digit zero ('0+'); SPEC says the letter O."""
    value = value.strip()
    return "O" + value[1:] if value.startswith("0") else value


def parse_count(value: object, rng: np.random.Generator) -> tuple[int | None, bool]:
    """Parse a count cell -> (count, estimated).

    Hidden values ('<5') become a random whole number in HIDDEN_RANGE and are
    flagged as estimated (SPEC 3, team rule, open to change).
    """
    text = str(value).strip()
    if text == HIDDEN_VALUE:
        low, high = HIDDEN_RANGE
        return int(rng.integers(low, high + 1)), True
    if text == "" or text.lower() == "nan":
        return None, False
    return int(float(text)), False


def load_stock(path: Path = STOCK_PATH, seed: int = RANDOM_SEED) -> pd.DataFrame:
    df = pd.read_csv(path, dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    rng = np.random.default_rng(seed)
    parsed = [parse_count(v, rng) for v in df["ANTAL_FRIT_LAGER"]]
    return pd.DataFrame(
        {
            "date": pd.to_datetime(df["DATO"], format="%Y%m%d"),
            "blood_type": df["BLODTYPE"].map(normalise_blood_type),
            "free": [p[0] for p in parsed],
            "free_estimated": [p[1] for p in parsed],
        }
    )


def load_desired(path: Path = DESIRED_PATH) -> dict[str, int]:
    df = pd.read_csv(path, dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    return {
        normalise_blood_type(bt): int(v)
        for bt, v in zip(df["BLODTYPE"], df["ØNSKET_LAGER"])
    }


def latest_reported_date(stock: pd.DataFrame) -> pd.Timestamp:
    """Latest date where free stock is not all zero (some days are all 0's)."""
    totals = stock.groupby("date")["free"].sum(min_count=1).fillna(0)
    return totals[totals > 0].index.max()


def overview(
    stock: pd.DataFrame, desired: dict[str, int], on: pd.Timestamp
) -> list[TypeStatus]:
    day = stock[stock["date"] == on].set_index("blood_type")
    result: list[TypeStatus] = []
    for bt in BLOOD_TYPES:
        raw = day["free"].get(bt)
        count = None if raw is None or pd.isna(raw) else int(raw)
        estimated = bool(day["free_estimated"].get(bt, False))
        want = desired[bt]
        pct = None if count is None else 100.0 * count / want
        result.append(
            TypeStatus(
                blood_type=bt,
                stock=count,
                estimated=estimated,
                desired=want,
                pct_of_desired=pct,
                below_desired=None if count is None else count < want,
            )
        )
    return result
