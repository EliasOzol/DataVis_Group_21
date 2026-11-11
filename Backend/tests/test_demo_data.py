"""Tests for the demo-data exporter. Synthetic series only (SPEC rule 4)."""

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from demo_data import stock_baseline  # noqa: E402


def _series(values: list[float], end: str = "2026-09-30") -> pd.Series:
    idx = pd.date_range(end=end, periods=len(values), freq="D")
    return pd.Series(values, index=idx, dtype=float)


def test_flat_stock_gives_flat_forecast_with_zero_band() -> None:
    s = _series([100.0] * 70)
    pts = stock_baseline(s, s.index[-1], horizon=5)
    assert [p.mid for p in pts] == [100.0] * 5
    assert all(p.lo == p.mid == p.hi for p in pts)


def test_forecast_starts_day_after_as_of() -> None:
    s = _series([100.0] * 70)
    pts = stock_baseline(s, s.index[-1], horizon=3)
    assert [p.date for p in pts] == ["2026-10-01", "2026-10-02", "2026-10-03"]


def test_band_widens_with_horizon_and_contains_mid() -> None:
    values = [100.0 + (5 if i % 2 else -5) for i in range(70)]
    s = _series(values)
    pts = stock_baseline(s, s.index[-1], horizon=10)
    widths = [p.hi - p.lo for p in pts]
    assert widths == sorted(widths)
    assert all(p.lo <= p.mid <= p.hi for p in pts)


def test_forecast_never_below_zero() -> None:
    s = _series([max(0.0, 70.0 - i) for i in range(70)])
    pts = stock_baseline(s, s.index[-1], horizon=14)
    assert all(p.mid >= 0 and p.lo >= 0 for p in pts)
