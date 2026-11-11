"""Tests for the radar overview computation. Synthetic data only (SPEC rule 4)."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from constants import BLOOD_TYPES  # noqa: E402
from overview import (  # noqa: E402
    latest_reported_date,
    normalise_blood_type,
    overview,
    parse_count,
)


def _stock(
    rows: list[tuple[str, str, int | None]], estimated: set[str] | None = None
) -> pd.DataFrame:
    estimated = estimated or set()
    return pd.DataFrame(
        {
            "date": pd.to_datetime([r[0] for r in rows]),
            "blood_type": [r[1] for r in rows],
            "free": [r[2] for r in rows],
            "free_estimated": [r[1] in estimated for r in rows],
        }
    )


DESIRED = {bt: 100 for bt in BLOOD_TYPES}


def test_zero_digit_becomes_letter_o() -> None:
    assert normalise_blood_type("0+") == "O+"
    assert normalise_blood_type(" 0-") == "O-"
    assert normalise_blood_type("AB-") == "AB-"


def test_hidden_value_becomes_estimated_0_to_4() -> None:
    rng = np.random.default_rng(0)
    values = [parse_count("<5", rng) for _ in range(200)]
    assert all(est for _, est in values)
    assert {v for v, _ in values} == {0, 1, 2, 3, 4}
    assert parse_count("12", rng) == (12, False)


def test_hidden_value_is_reproducible_with_seed() -> None:
    a = [parse_count("<5", np.random.default_rng(7))[0] for _ in range(5)]
    b = [parse_count("<5", np.random.default_rng(7))[0] for _ in range(5)]
    assert a == b


def test_latest_date_skips_all_zero_day() -> None:
    stock = _stock([("2026-09-30", "A+", 50), ("2026-10-01", "A+", 0)])
    assert latest_reported_date(stock) == pd.Timestamp("2026-09-30")


def test_overview_percent_and_below_flag() -> None:
    day = "2026-09-30"
    stock = _stock([(day, bt, 150) for bt in BLOOD_TYPES[:-1]] + [(day, "AB-", 40)])
    result = {s.blood_type: s for s in overview(stock, DESIRED, pd.Timestamp(day))}
    assert [s for s in result] == list(BLOOD_TYPES)
    assert result["O+"].pct_of_desired == 150.0
    assert result["O+"].below_desired is False
    assert result["AB-"].pct_of_desired == 40.0
    assert result["AB-"].below_desired is True


def test_overview_carries_estimated_flag() -> None:
    day = "2026-09-30"
    stock = _stock([(day, bt, 3 if bt == "B-" else 100) for bt in BLOOD_TYPES], {"B-"})
    result = {s.blood_type: s for s in overview(stock, DESIRED, pd.Timestamp(day))}
    assert result["B-"].estimated is True
    assert result["B-"].pct_of_desired == 3.0
    assert result["A+"].estimated is False


def test_overview_missing_row_has_no_percent() -> None:
    day = "2026-09-30"
    stock = _stock([(day, bt, 100) for bt in BLOOD_TYPES if bt != "B-"])
    result = {s.blood_type: s for s in overview(stock, DESIRED, pd.Timestamp(day))}
    assert result["B-"].stock is None
    assert result["B-"].pct_of_desired is None
