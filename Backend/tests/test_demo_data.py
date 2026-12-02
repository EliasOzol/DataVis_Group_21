"""Tests for the demo-data exporter. Synthetic series only (SPEC rule 4)."""

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402

from demo_data import booking_slots, bookings_history, fill_stock_gaps, stock_baseline, stock_gap_days  # noqa: E402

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


SAMPLE_TYPED = (
    "\ufeffDato - bookingtid;Bookingstatus;Blodtype;Donor bookinger ProSang, antal\r\n"
    "01-10-2026;booket;O_NEG;20\r\n"
    "01-10-2026;Aflyst;O_NEG;3\r\n"
    "01-10-2026;booket;A_POS;30\r\n"
    "01-10-2026;ledig;Ukendt;50\r\n"
    "03-10-2026;booket;O_NEG;9\r\n"
)


def test_bookings_by_type_maps_codes_drops_unknown_and_stops_at_as_of(tmp_path: Path) -> None:
    from demo_data import bookings_history_by_type
    f = tmp_path / "typed.csv"
    f.write_bytes(SAMPLE_TYPED.encode("utf-8"))
    by = bookings_history_by_type(pd.Timestamp("2026-10-02"), np.random.default_rng(0), f)
    assert [(r["date"], r["booked"], r["cancelled"]) for r in by["O-"]] == [("2026-10-01", 20, 3)]
    assert by["A+"][0]["booked"] == 30
    assert by["B-"] == []


def test_flow_forecast_usage_by_weekday_and_donations_from_bookings() -> None:
    from demo_data import flow_forecast
    idx = pd.date_range(end="2026-09-30", periods=56, freq="D")
    sub = pd.DataFrame({"usage": [10.0 if d.day_of_week < 5 else 4.0 for d in idx],
                        "donations": [9.0 if d.day_of_week < 4 else 0.0 for d in idx]}, index=idx)
    booked = pd.Series([10.0 if d.day_of_week < 4 else 0.0 for d in idx], index=idx)
    booked[pd.Timestamp("2026-10-01")] = 20.0  # Thursday, real future booking
    out = flow_forecast(sub, pd.Timestamp("2026-09-30"), booked, horizon=4)
    assert [o["date"] for o in out] == ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]
    assert out[0]["usage"] == 10.0 and out[2]["usage"] == 4.0  # weekday vs Saturday
    assert out[0]["donations"] == 18.0  # 20 booked x 0.9 donations per booking
    assert out[1]["donations"] == 0.0  # no bookings that day


def test_seasonal_forecast_repeats_last_years_changes_on_the_same_weekday() -> None:
    """Every year the same weekly x yearly pattern: the forecast follows it exactly."""
    from demo_data import seasonal_forecast
    idx = pd.date_range("2023-01-02", "2025-06-30", freq="D")
    # log stock = weekly wave + slow yearly wave (period 364 days so it lines up by weekday)
    t = np.arange(len(idx))
    s = pd.Series(np.exp(5 + 0.1 * np.sin(2 * np.pi * t / 7) + 0.3 * np.sin(2 * np.pi * t / 364)), index=idx)
    origin = pd.Timestamp("2025-03-03")
    pts = seasonal_forecast(s[s.index <= origin], origin, horizon=10)
    for p in pts:
        assert abs(p.mid - s[pd.Timestamp(p.date)]) / s[pd.Timestamp(p.date)] < 0.02
        assert p.lo <= p.mid <= p.hi


def test_seasonal_forecast_has_no_future_leak_and_skips_zero_days() -> None:
    from demo_data import seasonal_forecast
    idx = pd.date_range("2024-01-01", "2025-03-01", freq="D")
    rng = np.random.default_rng(1)
    s = pd.Series(300 + rng.normal(0, 20, len(idx)), index=idx)
    s[pd.Timestamp("2024-02-10"):pd.Timestamp("2024-02-20")] = 0.0  # reporting gap
    origin = pd.Timestamp("2025-02-01")
    assert seasonal_forecast(s, origin) == seasonal_forecast(s[s.index <= origin], origin)
    assert all(np.isfinite(p.mid) and p.mid > 0 for p in seasonal_forecast(s, origin))


SAMPLE_SLOTS = chr(0xFEFF) + "".join(line + chr(13) + chr(10) for line in [
    "Dato - bookingtid;Datotid - bookingtid;Bookingstatus;Donor bookinger ProSang, antal",
    "01-10-2026;01-10-2026 07:40;booket;5",
    "01-10-2026;01-10-2026 07:55;ledig;2",
    "01-10-2026;01-10-2026 08:00;booket;6",
    "01-10-2026;01-10-2026 08:05;Aflyst;1",
    "01-10-2026;01-10-2026 08:10;Ombooket;9",
    "02-10-2026;02-10-2026 08:00;booket;4",
])


def test_booking_slots_groups_half_hours_and_stops_at_as_of(tmp_path: Path) -> None:
    f = tmp_path / "Data booking_tid.csv"
    f.write_bytes(SAMPLE_SLOTS.encode("utf-8"))
    rows = booking_slots(pd.Timestamp("2026-10-01"), np.random.default_rng(0), f)
    assert [r["date"] for r in rows] == ["2026-10-01"]
    # 07:30 half hour: 5 booked + 2 free, 2 slot times offered; 08:00: 6 booked, 1 cancelled,
    # Ombooket not counted, 1 slot time offered (08:05 had only a cancellation)
    assert rows[0]["s"] == [[450, 5, 2, 0, 2], [480, 6, 0, 1, 1]]


def _days(values: list[float]) -> pd.Series:
    return pd.Series(values, index=pd.date_range("2026-01-01", periods=len(values)), dtype=float)


def test_stock_gaps_are_days_where_every_type_is_zero() -> None:
    rec = pd.DataFrame({
        "date": pd.to_datetime(["2026-01-01"] * 2 + ["2026-01-02"] * 2),
        "blood_type": ["O-", "O+"] * 2,
        "stock": [0, 5, 0, 0],
    })
    assert list(stock_gap_days(rec)) == [pd.Timestamp("2026-01-02")]


def test_fill_follows_used_and_donated_and_meets_both_ends() -> None:
    # gap on days 1-2; donated (released next day) and used exactly explain the change 100 -> 94
    stock = _days([100, 0, 0, 94])
    don = _days([4, 0, 0, 0])
    use = _days([0, 2, 4, 4])
    out = fill_stock_gaps(stock, don, use, pd.DatetimeIndex(stock.index[1:3]))
    assert list(out) == [100, 102, 98, 94]


def test_fill_spreads_the_unexplained_change_over_the_gap() -> None:
    # no flows, but stock rises 100 -> 130: the gap days get a straight line between the ends
    stock = _days([100, 0, 0, 130])
    zero = _days([0, 0, 0, 0])
    out = fill_stock_gaps(stock, zero, zero, pd.DatetimeIndex(stock.index[1:3]))
    assert list(out) == [100, 110, 120, 130]


def test_fill_never_below_zero_and_leaves_other_days() -> None:
    stock = _days([3, 0, 0, 0, 7])
    don = _days([0, 0, 0, 0, 0])
    use = _days([0, 20, 20, 20, 0])
    out = fill_stock_gaps(stock, don, use, pd.DatetimeIndex(stock.index[1:2]))
    assert out.iloc[1] >= 0
    assert list(out.iloc[2:]) == [0, 0, 7]
