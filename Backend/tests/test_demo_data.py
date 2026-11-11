"""Tests for the demo-data exporter. Synthetic series only (SPEC rule 4)."""

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402

from demo_data import bookings_history, stock_baseline  # noqa: E402

SAMPLE_BOOKINGS = (
    "﻿Dato - bookingtid;Bookingstatus;Donor bookinger ProSang, antal\r\n"
    "01-10-2026;booket;100\r\n"
    "01-10-2026;Aflyst;10\r\n"
    "01-10-2026;Sent aflyst;<5\r\n"
    "01-10-2026;Udeblevet;3\r\n"
    "01-10-2026;Ombooket;40\r\n"
    "02-10-2026;booket;50\r\n"
    "05-10-2026;booket;99\r\n"
)


def test_bookings_history_sums_cancellations_and_stops_at_as_of(tmp_path: Path) -> None:
    f = tmp_path / "Booking.csv"
    f.write_bytes(SAMPLE_BOOKINGS.encode("utf-8"))
    rows = bookings_history(pd.Timestamp("2026-10-02"), np.random.default_rng(0), f)
    assert [r["date"] for r in rows] == ["2026-10-01", "2026-10-02"]
    first = rows[0]
    assert first["booked"] == 100
    assert first["cancelledEst"] is True  # "<5" in Sent aflyst
    assert 13 <= first["cancelled"] <= 17  # 10 + (0..4) + 3; Ombooket not counted
    assert rows[1]["cancelled"] == 0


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
