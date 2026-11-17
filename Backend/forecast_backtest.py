"""Backtest of the stock forecast (demo_data.seasonal_forecast; the old stock_baseline for comparison).

For many cut-off dates in the past ("origins"), everything after the cut-off is hidden,
the forecast is made from the data up to the cut-off only, and its 1..14-day predictions
are compared with the stock that was really recorded (the ground truth).

Reported per blood type and overall:
- MAE        mean absolute error, in units
- MAE %      MAE as % of the type's desired stock (comparable across types)
- bias       mean (forecast - actual); > 0 = the forecast is too high
- coverage   share of actual values inside the lo-hi band (the band is meant as ~80 %)
- skill      1 - MAE / MAE of the naive forecast "stock stays as it is today";
             > 0 = better than naive, < 0 = worse
- weekly skill  the same against "same weekday as last known week" (seasonal naive)

Reads the raw CSVs read-only. Prints aggregated numbers only (no raw rows).
Run from Backend/:  python forecast_backtest.py
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from constants import BLOOD_TYPES
from typing import Callable

from demo_data import BASELINE_WEEKS, HORIZON_DAYS, ForecastPoint, load_recorded, seasonal_forecast, stock_baseline

Model = Callable[[pd.Series, pd.Timestamp, int], list[ForecastPoint]]
SEASONAL: Model = lambda s, o, h: seasonal_forecast(s, o, horizon=h)  # noqa: E731
OLD_BASELINE: Model = lambda s, o, h: stock_baseline(s, o, horizon=h)  # noqa: E731
from overview import latest_reported_date, load_desired

ORIGIN_STEP_DAYS = 3  # every 3 days: cut-offs fall on all weekdays (7 days would always hit the same one)


@dataclass(frozen=True)
class Row:
    blood_type: str
    origin: pd.Timestamp
    h: int
    actual: float
    mid: float
    lo: float
    hi: float
    naive: float
    weekly: float


def backtest(stock: pd.Series, blood_type: str, horizon: int = HORIZON_DAYS,
             step_days: int = ORIGIN_STEP_DAYS, weeks: int = BASELINE_WEEKS, model: Model = SEASONAL) -> list[Row]:
    """Rolling-origin backtest for one type. `stock` is daily, indexed by date, no NaN.

    The forecast only ever sees `stock` up to the origin (it is cut before the call),
    so nothing after the cut-off can leak into the prediction.
    """
    stock = stock.sort_index()
    first = stock.index.min() + pd.Timedelta(weeks=weeks)
    last = stock.index.max() - pd.Timedelta(days=horizon)
    rows: list[Row] = []
    for origin in pd.date_range(first, last, freq=f"{step_days}D"):
        if origin not in stock.index:
            continue
        known = stock[stock.index <= origin]  # the cut: future values are hidden
        naive = float(known.iloc[-1])
        for p in model(known, origin, horizon):
            day = pd.Timestamp(p.date)
            if day not in stock.index:
                continue
            h = (day - origin).days
            # seasonal naive: the same weekday in the last week that is already known
            ref = day - pd.Timedelta(weeks=int(np.ceil(h / 7)))
            weekly = float(known.loc[ref]) if ref in known.index else naive
            rows.append(Row(blood_type, origin, h, float(stock.loc[day]), p.mid, p.lo, p.hi, naive, weekly))
    return rows


def accuracy_by_horizon(stock: pd.Series, blood_type: str) -> list[dict[str, float]]:
    """Measured accuracy per days ahead, for the app (written into demo-data.json).

    mae      typical error in units (mean absolute error)
    bias     mean (forecast - actual)
    coverage % of real values that fell inside the lo-hi band
    skill    1 - MAE / MAE of "stock stays as today"
    """
    s = stock.dropna().astype(float)
    # stock 0 = a reporting gap (all types 0), not a real value: not used as input or as truth
    df = pd.DataFrame([r.__dict__ for r in backtest(s[s > 0], blood_type)])
    out: list[dict[str, float]] = []
    for h, g in df.groupby("h"):
        s = summarise(g)
        out.append({"h": int(h), "mae": round(float(s["MAE"]), 1), "bias": round(float(s["bias"]), 1),
                    "coverage": round(float(s["coverage %"]), 1), "skill": round(float(s["skill"]), 3),
                    "n": int(s["n"])})
    return out


def summarise(df: pd.DataFrame, desired: dict[str, int] | None = None) -> pd.DataFrame:
    """Scores per group of rows (one row in = one forecast vs one actual)."""
    err = df["mid"] - df["actual"]
    out = pd.Series({
        "n": len(df),
        "MAE": err.abs().mean(),
        "bias": err.mean(),
        "coverage %": 100 * ((df["actual"] >= df["lo"]) & (df["actual"] <= df["hi"])).mean(),
        "naive MAE": (df["naive"] - df["actual"]).abs().mean(),
    })
    out["skill"] = 1 - out["MAE"] / out["naive MAE"] if out["naive MAE"] > 0 else np.nan
    weekly_mae = (df["weekly"] - df["actual"]).abs().mean()
    out["weekly skill"] = 1 - out["MAE"] / weekly_mae if weekly_mae > 0 else np.nan
    if desired is not None:
        bt = df["blood_type"].iloc[0]
        out["MAE %"] = 100 * out["MAE"] / desired[bt]
    return out


def main() -> None:
    rec = load_recorded()
    as_of = latest_reported_date(rec.rename(columns={"stock": "free"})[["date", "free"]])
    rec = rec[rec["date"] <= as_of]
    desired = load_desired()
    rows: list[Row] = []
    old_rows: list[Row] = []
    for bt in BLOOD_TYPES:
        s = rec[rec["blood_type"] == bt].set_index("date")["stock"].dropna().astype(float)
        s = s[s > 0]  # reporting gaps are not real stock
        rows += backtest(s, bt)
        old_rows += backtest(s, bt, model=OLD_BASELINE)
    df = pd.DataFrame([r.__dict__ for r in rows])
    print(f"Backtest: {df['origin'].nunique()} cut-off dates (every {ORIGIN_STEP_DAYS} days), "
          f"horizon 1-{HORIZON_DAYS} days, {len(df)} forecasts vs actuals\n")

    order = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"]
    per_type = pd.DataFrame({bt: summarise(df[df["blood_type"] == bt], desired) for bt in order}).T
    print("Per blood type (all horizons):")
    print(per_type[["MAE", "MAE %", "bias", "coverage %", "naive MAE", "skill", "weekly skill"]].round(2).to_string(), "\n")

    by_h = pd.DataFrame({h: summarise(g) for h, g in df.groupby("h")}).T
    by_h["MAE %"] = [100 * (g["mid"] - g["actual"]).abs().div(g["blood_type"].map(desired)).mean()
                     for _, g in df.groupby("h")]
    print("By horizon (days ahead, all types):")
    print(by_h[["MAE %", "bias", "coverage %", "skill", "weekly skill"]].round(2).to_string(), "\n")

    total = summarise(df)
    print(f"Overall: coverage {total['coverage %']:.1f} % (band meant as ~80 %), "
          f"skill vs naive {total['skill']:.3f}, vs same weekday last week {total['weekly skill']:.3f}")
    old = pd.DataFrame([r.__dict__ for r in old_rows])
    pct = lambda d: (100 * (d["mid"] - d["actual"]).abs() / d["blood_type"].map(desired))  # noqa: E731
    cmp = pd.DataFrame({"seasonal (now)": df.assign(e=pct(df)).groupby("h")["e"].mean(),
                        "old baseline": old.assign(e=pct(old)).groupby("h")["e"].mean(),
                        "no change": (100 * (df["naive"] - df["actual"]).abs() / df["blood_type"].map(desired)).groupby(df["h"]).mean()})
    print()
    print("Compared, MAE % of desired by days ahead (same cut-off dates):")
    print(cmp.round(1).T.to_string())
    print("mean:", cmp.mean().round(2).to_dict())


if __name__ == "__main__":
    main()
