"""Tests for the forecast backtest. Synthetic series only (SPEC rule 4)."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from demo_data import stock_baseline  # noqa: E402
from forecast_backtest import OLD_BASELINE, backtest, summarise  # noqa: E402


def weekly_series(days: int = 200, noise: float = 0.0, seed: int = 0) -> pd.Series:
    idx = pd.date_range("2025-01-01", periods=days, freq="D")
    pattern = np.array([10, -5, 3, -8, 6, -12, 6], dtype=float)  # weekly ups and downs, sum 0
    rng = np.random.default_rng(seed)
    steps = pattern[idx.day_of_week] + rng.normal(0, noise, days)
    return pd.Series(200 + np.cumsum(steps), index=idx)


def test_no_future_leak() -> None:
    """The forecast from a cut-off is the same whether or not later data exists."""
    s = weekly_series(noise=2.0)
    origin = s.index[120]
    full = stock_baseline(s, origin)
    cut = stock_baseline(s[s.index <= origin], origin)
    assert full == cut


def test_perfect_weekly_pattern_is_predicted_exactly() -> None:
    rows = backtest(weekly_series(), "O-", model=OLD_BASELINE)
    df = pd.DataFrame([r.__dict__ for r in rows])
    assert len(df) > 0
    assert summarise(df)["MAE"] < 1e-6
    assert summarise(df)["skill"] > 0.9  # far better than "stays the same"


def test_actuals_are_the_hidden_true_values() -> None:
    s = weekly_series(noise=3.0)
    for r in backtest(s, "O-")[:50]:
        assert r.actual == s.loc[r.origin + pd.Timedelta(days=r.h)]
        assert r.naive == s.loc[r.origin]
