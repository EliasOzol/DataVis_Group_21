"""Build the JSON the layout-test web view reads (frontend/public/demo-data.json).

Reads the raw CSVs (read-only, never modified). Contains three kinds of numbers,
each labelled in the JSON:
- recorded: stock, usage, donations from the raw files ("<5" -> seeded 0-4, flagged).
- forecast: a simple, NOT validated baseline for stock (SPEC 7 proposal).
- demo: synthetic bookings for the coming days, sized from Booking.csv (SPEC 3.1).

Run from Backend/:  python demo_data.py
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from constants import BASE_DIR, BLOOD_TYPES, RANDOM_SEED, RAW_DIR
from overview import latest_reported_date, load_desired, normalise_blood_type, parse_count

USAGE_PATH = RAW_DIR / "forbrug_pr_dag_fuldblod.csv"
DONATIONS_PATH = RAW_DIR / "tappehistorik_fuldblod.csv"
STOCK_PATH = RAW_DIR / "lager_status_fuldblod.csv"
BOOKING_PATH = RAW_DIR / "Booking.csv"
OUTPUT_PATH = BASE_DIR.parent / "frontend" / "public" / "demo-data.json"

HORIZON_DAYS = 14  # forecast / demo-booking horizon
BASELINE_WEEKS = 8  # history used by the stock baseline
BAND_Z = 1.28  # ~80 % band under a normal assumption

# Statuses treated as "cancellation-like" for the demo band only (SPEC 3.1: OPEN).
DEMO_CANCEL_STATUSES = ("Aflyst", "Sent aflyst", "Udeblevet")
# Statuses shown one by one on top of the booked bar [TEAM, 2026-11-16]:
# rebooked, cancelled, cancelled late, no-show (not merged into one "cancelled").
SHOWN_STATUSES = ("Ombooket", "Aflyst", "Sent aflyst", "Udeblevet")


def _load_counts(path: Path, date_col: str, type_col: str, value_col: str,
                 rng: np.random.Generator) -> pd.DataFrame:
    df = pd.read_csv(path, dtype=str)
    df.columns = [c.strip() for c in df.columns]
    parsed = [parse_count(v, rng) for v in df[value_col]]
    return pd.DataFrame(
        {
            "date": pd.to_datetime(df[date_col], format="%Y%m%d"),
            "blood_type": df[type_col].map(normalise_blood_type),
            "value": [p[0] for p in parsed],
            "estimated": [p[1] for p in parsed],
        }
    )


def load_recorded(seed: int = RANDOM_SEED) -> pd.DataFrame:
    """One row per (date, blood_type) with stock, usage, donations and est. flags."""
    rng = np.random.default_rng(seed)
    parts = {
        "stock": _load_counts(STOCK_PATH, "DATO", "BLODTYPE", "ANTAL_FRIT_LAGER", rng),
        "usage": _load_counts(USAGE_PATH, "DATO", "DONOR_BLODTYPE", "TRANSFUSIONER", rng),
        "donations": _load_counts(DONATIONS_PATH, "Dato", "Blodtype", "n_tapninger", rng),
        # own random stream, so adding it does not change the "<5" draws above
        "quarantine": _load_counts(STOCK_PATH, "DATO", "BLODTYPE", "ANTAL_KARANTAENE_LAGER",
                                   np.random.default_rng(seed + 3)),
    }
    frames = [
        p.rename(columns={"value": name, "estimated": f"{name}_est"}).set_index(["date", "blood_type"])
        for name, p in parts.items()
    ]
    out = pd.concat(frames, axis=1).reset_index()
    for name in parts:
        out[f"{name}_est"] = out[f"{name}_est"].fillna(False).astype(bool)
    return out.sort_values(["blood_type", "date"])


@dataclass(frozen=True)
class ForecastPoint:
    date: str
    mid: float
    lo: float
    hi: float


def stock_baseline(stock: pd.Series, as_of: pd.Timestamp, horizon: int = HORIZON_DAYS,
                   weeks: int = BASELINE_WEEKS) -> list[ForecastPoint]:
    """Demo baseline: last stock + mean daily change per weekday (last `weeks` weeks).

    Band widens with sqrt(h). Not validated against past data (SPEC 7).
    `stock` is indexed by date for one blood type.
    """
    hist = stock[(stock.index <= as_of) & (stock.index > as_of - pd.Timedelta(weeks=weeks))]
    change = hist.diff().dropna()
    by_weekday = change.groupby(change.index.day_of_week).mean()
    sd = float(change.std()) if len(change) > 1 else 0.0
    level = float(stock.loc[as_of])
    points: list[ForecastPoint] = []
    for h in range(1, horizon + 1):
        day = as_of + pd.Timedelta(days=h)
        level = max(0.0, level + float(by_weekday.get(day.day_of_week, 0.0)))
        half = BAND_Z * sd * np.sqrt(h)
        points.append(ForecastPoint(day.strftime("%Y-%m-%d"), round(level, 1),
                                    round(max(0.0, level - half), 1), round(level + half, 1)))
    return points


def booking_reference(path: Path = BOOKING_PATH) -> tuple[dict[int, float], tuple[float, float, float]]:
    """From Booking.csv: median 'booket' per weekday, and (p10, p50, p90) of the
    cancellation-like share. Used only to size demo numbers (SPEC 3.1)."""
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str)
    df.columns = ["date", "status", "n"]
    df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y")
    df["n"] = pd.to_numeric(df["n"], errors="coerce")  # "<5" ignored for reference sizes
    wide = df.pivot_table(index="date", columns="status", values="n", aggfunc="sum")
    wide = wide[wide.index <= wide.index.max() - pd.Timedelta(days=90)]  # skip not-yet-filled days
    booked = wide["booket"].dropna()
    level = booked.groupby(booked.index.day_of_week).median().to_dict()
    share = (wide[list(DEMO_CANCEL_STATUSES)].fillna(0).sum(axis=1) / wide["booket"]).dropna()
    share = share[(share > 0) & (share < 1)]
    q = share.quantile([0.1, 0.5, 0.9]).tolist()
    return {int(k): float(v) for k, v in level.items()}, (q[0], q[1], q[2])


def bookings_history(as_of: pd.Timestamp, rng: np.random.Generator,
                     path: Path = BOOKING_PATH) -> list[dict[str, object]]:
    """Real Booking.csv history up to `as_of`, all blood types together [TEAM].

    cancelled = sum of DEMO_CANCEL_STATUSES. Which statuses count as cancellations
    is still OPEN (SPEC 3.1); the per-status numbers are kept so this can change.
    "<5" -> seeded random 0-4, flagged (SPEC 3).
    """
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str)
    df.columns = ["date", "status", "n"]
    df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y")
    df = df[df["date"] <= as_of].sort_values(["date", "status"])
    parsed = [parse_count(v, rng) for v in df["n"]]
    df["value"] = [p[0] or 0 for p in parsed]
    df["est"] = [p[1] for p in parsed]
    rows: list[dict[str, object]] = []
    for day, g in df.groupby("date"):
        by = dict(zip(g["status"], zip(g["value"], g["est"])))
        def get(status: str) -> tuple[int, bool]:
            return by.get(status, (0, False))
        booked, booked_est = get("booket")
        parts = {s: get(s) for s in DEMO_CANCEL_STATUSES}
        shown = {s: get(s) for s in SHOWN_STATUSES}
        rows.append({
            "date": pd.Timestamp(day).strftime("%Y-%m-%d"),
            "booked": int(booked), "bookedEst": bool(booked_est),
            "cancelled": int(sum(v for v, _ in parts.values())),
            "cancelledEst": any(e for _, e in parts.values()),
            "byStatus": {s: int(v) for s, (v, _) in shown.items()},
            "byStatusEst": {s: bool(e) for s, (_, e) in shown.items()},
        })
    return rows


def demo_bookings(as_of: pd.Timestamp, rng: np.random.Generator,
                  horizon: int = HORIZON_DAYS) -> list[dict[str, object]]:
    """Synthetic bookings for the next days, all blood types together (DEMO DATA)."""
    level, (p10, p50, p90) = booking_reference()
    rows: list[dict[str, object]] = []
    for h in range(1, horizon + 1):
        day = as_of + pd.Timedelta(days=h)
        if day.day_of_week not in level:  # reference has no bookings on this weekday
            continue
        booked = int(round(level[day.day_of_week] * rng.uniform(0.85, 1.1)))
        rows.append({
            "date": day.strftime("%Y-%m-%d"),
            "booked": booked,
            # SPEC 7 TEAM idea: bookings x (1 - cancellation rate); band from p10-p90.
            "expected": round(booked * (1 - p50), 1),
            "lo": round(booked * (1 - p90), 1),
            "hi": round(booked * (1 - p10), 1),
        })
    return rows


def _none_if_nan(v: object) -> int | None:
    """Counts as int for JSON; missing stays None (no row that day)."""
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    return int(v)  # type: ignore[call-overload]


def build(seed: int = RANDOM_SEED) -> dict[str, object]:
    from forecast_backtest import accuracy_by_horizon  # here: forecast_backtest imports this module

    rec = load_recorded(seed)
    as_of = latest_reported_date(rec.rename(columns={"stock": "free"})[["date", "free"]])
    rec = rec[rec["date"] <= as_of]
    desired = load_desired()
    types: dict[str, object] = {}
    for bt in BLOOD_TYPES:
        sub = rec[rec["blood_type"] == bt]
        stock_series = sub.set_index("date")["stock"].astype(float)
        # free + quarantined, for the "include quarantine" checkbox [TEAM, 2026-11-12]
        with_q_series = stock_series + sub.set_index("date")["quarantine"].astype(float).fillna(0)
        types[bt] = {
            "desired": desired[bt],
            "recorded": [
                {
                    "date": d.strftime("%Y-%m-%d"),
                    "stock": _none_if_nan(s), "stockEst": bool(se),
                    "quarantine": _none_if_nan(q), "quarantineEst": bool(qe),
                    "usage": _none_if_nan(u), "usageEst": bool(ue),
                    "donations": _none_if_nan(n), "donationsEst": bool(ne),
                }
                for d, s, se, q, qe, u, ue, n, ne in zip(
                    sub["date"], sub["stock"], sub["stock_est"], sub["quarantine"], sub["quarantine_est"],
                    sub["usage"], sub["usage_est"], sub["donations"], sub["donations_est"])
            ],
            "forecast": [p.__dict__ for p in stock_baseline(stock_series, as_of)],
            "forecastWithQuarantine": [p.__dict__ for p in stock_baseline(with_q_series, as_of)],
            # measured accuracy of this forecast on past data, per days ahead (SPEC 4.6.45)
            "forecastAccuracy": accuracy_by_horizon(stock_series, bt),
        }
    return {
        "asOf": as_of.strftime("%Y-%m-%d"),
        "notes": {
            "recorded": "Raw files. '<5' replaced by seeded random 0-4 and flagged (SPEC 3).",
            "forecast": "DEMO baseline: last stock + mean weekday change, last 8 weeks. Backtested on past data (forecastAccuracy).",
            "bookings": "Past: real Booking.csv (booket; cancelled = Aflyst + Sent aflyst + Udeblevet, "
                        "unconfirmed). Future: DEMO, synthetic, sized from Booking.csv. All blood types together.",
        },
        "types": types,
        "bookingsHistory": bookings_history(as_of, np.random.default_rng(seed + 2)),
        "bookingsDemo": demo_bookings(as_of, np.random.default_rng(seed + 1)),
    }


def main() -> None:
    data = build()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(data, separators=(",", ":"), default=int), encoding="utf-8")
    print(f"Wrote {OUTPUT_PATH} ({OUTPUT_PATH.stat().st_size // 1024} KB), as of {data['asOf']}")


if __name__ == "__main__":
    main()
