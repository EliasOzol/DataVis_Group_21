"""Cycle check (SPEC 4.6.3 / 4.6.4): how strong are weekday, month and season
patterns in each variable? Prints summary statistics only, no raw rows.

Measures, per variable and cycle:
- eta2: share of the day-to-day variance explained by the cycle position
  (weekday / month / season). 0 = no pattern, 1 = the cycle explains everything.
- agree (month and season only): mean correlation of the per-year profiles
  between years. High = the years show the same shape, so the pattern repeats;
  near 0 or negative = each year looks different (chance).

Stock is a level that drifts, so for stock the weekday check uses the day-to-day
change, and the month / season checks use the level minus a linear trend.
Cancellations = Aflyst + Sent aflyst + Udeblevet (status meanings unconfirmed, SPEC 3.1),
all blood types together, as a share of booked.

Run:  ../.venv/Scripts/python.exe cycle_check.py
"""
from itertools import combinations

import numpy as np
import pandas as pd

from constants import BLOOD_TYPES, RANDOM_SEED
from demo_data import bookings_history, load_recorded
from overview import latest_reported_date

# meteorological seasons [TEAM, 2026-11-13]
SEASON = {12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring",
          6: "summer", 7: "summer", 8: "summer", 9: "autumn", 10: "autumn", 11: "autumn"}


def eta2(values: pd.Series, groups: pd.Series) -> float:
    """Share of variance explained by group means (one-way ANOVA effect size)."""
    v = values.dropna()
    g = groups.loc[v.index]
    total = float(((v - v.mean()) ** 2).sum())
    if total == 0:
        return float("nan")
    means = v.groupby(g).transform("mean")
    return float(((means - v.mean()) ** 2).sum()) / total


def year_agreement(values: pd.Series, key: pd.Series, years: pd.Series | None = None) -> float:
    """Mean pairwise correlation of per-year profiles (mean per cycle position)."""
    v = values.dropna()
    yr = years.loc[v.index] if years is not None else v.index.year
    df = pd.DataFrame({"v": v, "key": key.loc[v.index], "year": yr})
    prof = df.pivot_table(index="key", columns="year", values="v", aggfunc="mean")
    prof = prof.loc[:, prof.notna().sum() >= max(3, len(prof) - 1)]  # skip years with few positions
    cors = [prof[a].corr(prof[b]) for a, b in combinations(prof.columns, 2)]
    cors = [c for c in cors if not np.isnan(c)]
    return float(np.mean(cors)) if cors else float("nan")


def season_year(idx: pd.DatetimeIndex) -> pd.Index:
    """Winter Dec 2023 belongs with Jan-Feb 2024, so profiles compare whole seasons."""
    return pd.Index(np.where(idx.month == 12, idx.year + 1, idx.year))


def checks(level: pd.Series, *, is_stock: bool) -> dict[str, float]:
    idx = level.index
    week_s = level.diff() if is_stock else level
    if is_stock:
        t = np.arange(len(level), dtype=float)
        ok = level.notna().to_numpy()
        coef = np.polyfit(t[ok], level.to_numpy()[ok], 1)
        long_s = level - np.polyval(coef, t)
    else:
        long_s = level
    month = pd.Series(idx.month, index=idx)
    season = pd.Series(idx.month.map(SEASON), index=idx)
    # for the season agreement, a "year" runs Dec-Nov
    sy = pd.Series(season_year(idx), index=idx)
    return {
        "weekday eta2": eta2(week_s, pd.Series(idx.day_of_week, index=idx)),
        "month eta2": eta2(long_s, month),
        "month agree": year_agreement(long_s, month),
        "season eta2": eta2(long_s, season),
        "season agree": year_agreement(long_s, season, sy),
    }


def main() -> None:
    rec = load_recorded(RANDOM_SEED)
    as_of = latest_reported_date(rec.rename(columns={"stock": "free"})[["date", "free"]])
    rec = rec[rec["date"] <= as_of]
    total = rec.groupby("date")[["stock", "usage", "donations"]].sum(min_count=1)
    total.index = pd.DatetimeIndex(total.index)

    rows: dict[str, dict[str, float]] = {}
    for var in ("stock", "usage", "donations"):
        rows[f"{var} (all types)"] = checks(total[var], is_stock=var == "stock")

    hist = pd.DataFrame(bookings_history(as_of, np.random.default_rng(RANDOM_SEED)))
    hist["date"] = pd.to_datetime(hist["date"])
    hist = hist.set_index("date")
    share = (hist["cancelled"] / hist["booked"]).where(hist["booked"] > 0)
    rows["cancelled share (bookings)"] = checks(share, is_stock=False)
    rows["cancelled count (bookings)"] = checks(hist["cancelled"].astype(float), is_stock=False)

    pd.set_option("display.width", 140)
    print(f"Data up to {as_of.date()}. Usage/stock/donations from {total.index.min().date()}, "
          f"bookings from {hist.index.min().date()} ({len(hist)} booking days).\n")
    print(pd.DataFrame(rows).T.round(2).to_string())

    # per blood type: does the weekday / month pattern hold for each type?
    print("\nPer blood type: weekday eta2 | month agree")
    per: dict[str, dict[str, str]] = {}
    for bt in BLOOD_TYPES:
        s = rec[rec["blood_type"] == bt].set_index("date")
        s.index = pd.DatetimeIndex(s.index)
        per[bt] = {}
        for var in ("usage", "donations", "stock"):
            c = checks(s[var].astype(float), is_stock=var == "stock")
            per[bt][var] = f"{c['weekday eta2']:.2f} | {c['month agree']:+.2f}"
    print(pd.DataFrame(per).T.to_string())


if __name__ == "__main__":
    main()
