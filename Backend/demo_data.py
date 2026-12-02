"""Build the JSON the layout-test web view reads (frontend/public/demo-data.json).

Reads the raw CSVs (read-only, never modified). Contains three kinds of numbers,
each labelled in the JSON:
- recorded: stock, usage, donations from the raw files ("<5" -> seeded 0-4, flagged).
- forecast: stock from the same time of year in earlier years (seasonal_forecast, backtested).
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
# same bookings split by donor blood type [CLIENT, 2026-11-17]; free slots ("ledig") have no type
BOOKING_TYPE_PATH = RAW_DIR / "Bookingdata med blodtype.csv"
# bookings per time slot (5 minutes), all blood types, 2026 [CLIENT, 2026-11-23]
BOOKING_SLOT_PATH = RAW_DIR / "Data booking_tid.csv"
SLOT_MINUTES = 30  # the Bookings view groups the 5-minute slots into half hours
BOOKING_TYPE_CODES = {"O_NEG": "O-", "O_POS": "O+", "A_NEG": "A-", "A_POS": "A+",
                      "B_NEG": "B-", "B_POS": "B+", "AB_NEG": "AB-", "AB_POS": "AB+"}
OUTPUT_PATH = BASE_DIR.parent / "frontend" / "public" / "demo-data.json"

HORIZON_DAYS = 14  # forecast / demo-booking horizon
SEASON_WEEKS = 4  # seasonal forecast: same weekday within +-4 weeks of the date, in every earlier year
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


def season_values(series: pd.Series, day: pd.Timestamp, as_of: pd.Timestamp,
                  weeks: int = SEASON_WEEKS) -> list[float]:
    """Values of `series` at the same time of year in every EARLIER year: the same weekday
    (364 days back per year) within +-`weeks` weeks of `day`. Only days up to `as_of`."""
    out: list[float] = []
    first = series.index.min()
    k = 1
    while day - pd.Timedelta(days=364 * k) >= first:
        centre = day - pd.Timedelta(days=364 * k)
        for w in range(-weeks, weeks + 1):
            d = centre + pd.Timedelta(days=7 * w)
            if d <= as_of:
                v = series.get(d)
                if v is not None and np.isfinite(v):
                    out.append(float(v))
        k += 1
    return out


def seasonal_forecast(stock: pd.Series, as_of: pd.Timestamp, horizon: int = HORIZON_DAYS,
                      weeks: int = SEASON_WEEKS) -> list[ForecastPoint]:
    """Stock forecast from the same time of year in ALL earlier years [TEAM, 2026-11-17].

    For each coming day: the day-to-day change in stock, in %, on the same weekday within
    +-`weeks` weeks of that date in every earlier year, averaged; the forecast applies these
    changes one after another from today's stock. Averaged as log changes (a geometric mean of
    the % changes), so +10 % and -10 % cancel out; plain % would drift upwards.
    Weekday-aligned (364 days back), because stock has a strong weekly rhythm (low Monday, high
    Friday); the same calendar date falls on another weekday each year. The +-4 weeks window
    smooths one-off days in a single year. No earlier year yet: all past days on that weekday.
    Band: +-1.28 x the spread of those changes, added up over the days ahead (about 80 %).
    Days with stock 0 (reporting gaps) are left out. Backtest: forecast_backtest.py.
    """
    s = stock.astype(float)
    s = s[(s.index <= as_of)].where(s > 0)
    change = np.log(s / s.shift(1, freq="D").reindex(s.index))
    level = float(s.dropna().iloc[-1])
    cum_m = cum_v = 0.0
    points: list[ForecastPoint] = []
    for h in range(1, horizon + 1):
        day = as_of + pd.Timedelta(days=h)
        vals = season_values(change, day, as_of, weeks)
        if len(vals) < 3:  # first year of data: no earlier year to learn from
            vals = [float(v) for v in change[change.index.day_of_week == day.day_of_week].dropna()]
        cum_m += float(np.mean(vals)) if vals else 0.0
        cum_v += float(np.var(vals, ddof=1)) if len(vals) > 1 else 0.0
        half = BAND_Z * np.sqrt(cum_v)
        points.append(ForecastPoint(day.strftime("%Y-%m-%d"), round(level * np.exp(cum_m), 1),
                                    round(level * np.exp(cum_m - half), 1), round(level * np.exp(cum_m + half), 1)))
    return points


def stock_baseline(stock: pd.Series, as_of: pd.Timestamp, horizon: int = HORIZON_DAYS,
                   weeks: int = BASELINE_WEEKS) -> list[ForecastPoint]:
    """OLD baseline (replaced by seasonal_forecast, 2026-11-17; kept for comparison):
    last stock + mean daily change per weekday (last `weeks` weeks).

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
    return _history_rows(df[df["date"] <= as_of], rng)


def bookings_history_by_type(as_of: pd.Timestamp, rng: np.random.Generator,
                             path: Path = BOOKING_TYPE_PATH) -> dict[str, list[dict[str, object]]]:
    """Real booking history per donor blood type, same rows as bookings_history.

    From "Bookingdata med blodtype.csv". Rows with type "Ukendt" (unknown; all free
    slots and a few others) are left out, so the 8 types do not add up to Booking.csv
    exactly. Many per-type cells are "<5" (seeded 0-4, flagged).
    """
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str)
    df.columns = ["date", "status", "blood_type", "n"]
    df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y")
    df["blood_type"] = df["blood_type"].map(BOOKING_TYPE_CODES)
    df = df[(df["date"] <= as_of) & df["blood_type"].notna()]
    return {bt: _history_rows(df[df["blood_type"] == bt][["date", "status", "n"]], rng) for bt in BLOOD_TYPES}


def _history_rows(df: pd.DataFrame, rng: np.random.Generator) -> list[dict[str, object]]:
    """One row per day: booked, cancelled (DEMO_CANCEL_STATUSES) and SHOWN_STATUSES."""
    df = df.sort_values(["date", "status"])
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


def booking_slots(as_of: pd.Timestamp, rng: np.random.Generator,
                  path: Path = BOOKING_SLOT_PATH) -> list[dict[str, object]]:
    """Bookings per day and half hour, up to `as_of` (later days are not filled in yet).

    From "Data booking_tid.csv" (5-minute slots, all blood types). One row per day:
    {"date", "s": [[minute of day the half hour starts, booked, free, cancelled, offered], ...]}.
    booked = "booket", free = "ledig", cancelled = DEMO_CANCEL_STATUSES (as the bookings chart).
    offered = 5-minute slot times in the half hour with any booked or free place, so the heatmap
    can show numbers per slot offered (V1a / B4 sketch, docs/sketches/slot-heatmap-v1-colours.html).
    "<5" -> seeded random 0-4 (SPEC 3); the file has none today, so no estimate flag is kept.
    """
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str)
    df.columns = ["date", "datetime", "status", "n"]
    df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y")
    df = df[df["date"] <= as_of]
    t = pd.to_datetime(df["datetime"], format="%d-%m-%Y %H:%M")
    df["slot5"] = t.dt.hour * 60 + t.dt.minute
    df["v"] = [parse_count(v, rng)[0] or 0 for v in df["n"]]
    df["kind"] = df["status"].map(
        lambda st: "booked" if st == "booket" else "free" if st == "ledig"
        else "cancelled" if st in DEMO_CANCEL_STATUSES else None)
    df = df[df["kind"].notna()]
    five = df.pivot_table(index=["date", "slot5"], columns="kind", values="v", aggfunc="sum", fill_value=0)
    for k in ("booked", "free", "cancelled"):
        if k not in five:
            five[k] = 0
    five["offered"] = ((five["booked"] + five["free"]) > 0).astype(int)
    five = five.reset_index()
    five["slot"] = five["slot5"] // SLOT_MINUTES * SLOT_MINUTES
    wide = five.groupby(["date", "slot"])[["booked", "free", "cancelled", "offered"]].sum()
    rows: list[dict[str, object]] = []
    for day, g in wide.groupby(level="date"):
        rows.append({
            "date": pd.Timestamp(day).strftime("%Y-%m-%d"),
            "s": [[int(slot), int(r["booked"]), int(r["free"]), int(r["cancelled"]), int(r["offered"])]
                  for (_, slot), r in g.iterrows()],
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


NEED_WEEKS = 8  # history the future-need projection learns usage, losses and donor ratios from
NEED_DROP = 0.85  # projected below 85 % of today = "heading down"
USUALLY_BELOW_SHARE = 0.9  # below desired on >= 90 % of days = "usually below" (Option B)


def _read_typed_bookings(path: Path = BOOKING_TYPE_PATH) -> pd.DataFrame:
    """'booket' per day and blood type, all dates (incl. future), '<5' -> 2 (the middle of 0-4)."""
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str)
    df.columns = ["date", "status", "blood_type", "n"]
    df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y")
    df["blood_type"] = df["blood_type"].map(BOOKING_TYPE_CODES)
    df["v"] = pd.to_numeric(df["n"].replace("<5", "2"), errors="coerce")
    return df[df["blood_type"].notna()]


def project_stock(stock: pd.Series, don: pd.Series, use: pd.Series, booked: pd.Series,
                  as_of: pd.Timestamp, end: pd.Timestamp, weeks: int = NEED_WEEKS) -> float:
    """Future-need projection for one blood type from `as_of` to `end` (see future_need).

    Uses only data up to `as_of` (stock, donations, usage of the last `weeks` weeks), plus the
    bookings for the days ahead. All series are daily and indexed by date.
    """
    win = pd.date_range(as_of - pd.Timedelta(weeks=weeks) + pd.Timedelta(days=1), as_of)
    d = don.reindex(win).fillna(0.0)
    u = use.reindex(win).fillna(0.0)
    b = booked.reindex(pd.date_range(win[0], end)).fillna(0.0)
    ratio = float(d.sum() / b[win].sum()) if b[win].sum() > 0 else 0.0
    loss = float((stock.reindex(win).diff() - (d.shift(1).fillna(0.0) - u)).mean())
    loss = 0.0 if np.isnan(loss) else loss
    use_wd = u.groupby(u.index.day_of_week).mean()
    level = float(stock.loc[as_of])
    for day in pd.date_range(as_of + pd.Timedelta(days=1), end):
        level = max(0.0, level + ratio * b[day - pd.Timedelta(days=1)] - float(use_wd.get(day.day_of_week, 0.0)) + loss)
    return level


def need_signal(now: float, projected: float, desired: float, usual_low: float | None, usually_below: bool) -> str:
    """The OLD Future need signal (backtest only; the panel now uses the stock forecast, FutureNeed.tsx)."""
    drop = projected < now * NEED_DROP
    if drop and usual_low is not None and projected < usual_low:
        return "need"
    if drop:
        return "down"
    if projected >= desired:
        return "fine"
    return "steady-usual" if usually_below else "steady"


def future_need(rec: pd.DataFrame, as_of: pd.Timestamp, desired: dict[str, int]) -> dict[str, object]:
    """OLD 40-day projection for the "Future need" panel [TEAM, 2026-11-17]. No longer in the JSON
    (2026-11-18: the panel uses the end of the 14-day stock forecast); kept for future_need_backtest.py.

    From the data date to the last day whose bookings look complete (the last day with
    a no-show in Booking.csv; later days are not filled in yet), per blood type:
      stock += ratio * booked(day before)  (released ~1 day after drawing; ratio = donations / booked,
                                            last NEED_WEEKS weeks)
             - usage per weekday (mean, last NEED_WEEKS weeks)
             + the mean unexplained daily change (losses), last NEED_WEEKS weeks.
    Backtested in future_need_backtest.py (docs/FORECASTS.md, section 6).
    """
    raw = pd.read_csv(BOOKING_PATH, sep=";", encoding="utf-8-sig", dtype=str)
    raw.columns = ["date", "status", "n"]
    raw["date"] = pd.to_datetime(raw["date"], format="%d-%m-%Y")
    raw["v"] = pd.to_numeric(raw["n"], errors="coerce")
    complete = raw.loc[raw["status"] == "Udeblevet", "date"].max()
    typed = _read_typed_bookings()
    booked_bt = typed[typed["status"] == "booket"].pivot_table(index="date", columns="blood_type", values="v", aggfunc="sum")
    cal = pd.date_range(as_of - pd.Timedelta(weeks=NEED_WEEKS), complete)
    booked_bt = booked_bt.reindex(cal).fillna(0.0)
    win = pd.date_range(as_of - pd.Timedelta(weeks=NEED_WEEKS) + pd.Timedelta(days=1), as_of)
    year_ago = as_of - pd.Timedelta(days=364)
    types: dict[str, object] = {}
    for bt in BLOOD_TYPES:
        sub = rec[rec["blood_type"] == bt].set_index("date")
        sub.index = pd.DatetimeIndex(sub.index)
        stock = sub["stock"].astype(float)
        b = booked_bt.get(bt, pd.Series(0.0, index=cal))
        level = project_stock(stock, sub["donations"].astype(float), sub["usage"].astype(float), b, as_of, complete)
        last_year = stock[(stock.index > year_ago) & (stock.index <= as_of) & (stock > 0)]
        types[bt] = {
            "now": round(float(stock.loc[as_of])),
            "projected": round(level),
            "desired": desired[bt],
            "usualLow": round(float(last_year.quantile(0.25))) if len(last_year) else None,
            "usuallyBelow": bool(len(last_year) and (last_year < desired[bt]).mean() >= USUALLY_BELOW_SHARE),
            "donorShare": round(100 * float(b[win].sum() / booked_bt.loc[win].sum().sum()), 1),
        }
    return {"to": complete.strftime("%Y-%m-%d"), "types": types}


def flow_forecast(sub: pd.DataFrame, as_of: pd.Timestamp, booked: pd.Series,
                  horizon: int = HORIZON_DAYS, weeks: int = BASELINE_WEEKS) -> list[dict[str, object]]:
    """Forecast of used and donated units per day for one blood type [TEAM, 2026-11-17].

    Used: the average of (a) the median usage on that weekday in the last `weeks` weeks and (b) the
    mean usage on the same weekday within +-SEASON_WEEKS weeks of that date in all earlier years
    (TEAM 2026-11-17: use the whole history; the blend tested best). Band = 10th-90th percentile
    of all those days together.
    Donated: the REAL bookings for that day and type (Bookingdata med blodtype.csv) times
    donations per booking (last `weeks` weeks); band = 10th-90th percentile of that daily
    ratio. Days with no bookings give 0 donations (donations follow bookings, Mon-Thu).
    `sub` is one type's recorded rows indexed by date; `booked` is that type's daily "booket".
    """
    sub = sub.set_axis(pd.DatetimeIndex(sub.index))
    win = pd.date_range(as_of - pd.Timedelta(weeks=weeks) + pd.Timedelta(days=1), as_of)
    use = sub["usage"].astype(float).reindex(win)
    all_use = sub["usage"].astype(float)
    all_use = all_use[all_use.index <= as_of]
    don = sub["donations"].astype(float).reindex(win).fillna(0.0)
    booked = booked.fillna(0.0)
    b = booked.reindex(win).fillna(0.0)
    by_wd = use.groupby(use.index.day_of_week)
    ratio_day = (don / b)[b > 0]
    ratio = float(don.sum() / b.sum()) if b.sum() > 0 else 0.0
    r_lo, r_hi = (float(ratio_day.quantile(0.1)), float(ratio_day.quantile(0.9))) if len(ratio_day) else (ratio, ratio)
    out: list[dict[str, object]] = []
    for h in range(1, horizon + 1):
        day = as_of + pd.Timedelta(days=h)
        u = by_wd.get_group(day.day_of_week).dropna() if day.day_of_week in by_wd.groups else pd.Series(dtype=float)
        past = season_values(all_use, day, as_of)
        parts = ([float(u.median())] if len(u) else []) + ([float(np.mean(past))] if past else [])
        pool = list(u.values) + past
        n = float(booked.get(day, 0.0))
        n = 0.0 if np.isnan(n) else n
        out.append({
            "date": day.strftime("%Y-%m-%d"),
            "usage": round(float(np.mean(parts)), 1) if parts else 0.0,
            "usageLo": round(float(np.quantile(pool, 0.1)), 1) if pool else 0.0,
            "usageHi": round(float(np.quantile(pool, 0.9)), 1) if pool else 0.0,
            "donations": round(n * ratio, 1),
            "donationsLo": round(n * min(r_lo, ratio), 1),
            "donationsHi": round(n * max(r_hi, ratio), 1),
        })
    return out


def stock_gap_days(rec: pd.DataFrame) -> pd.DatetimeIndex:
    """Reporting gaps: days where EVERY blood type has free stock 0 (not a real count; a single
    type at 0 is a real low value, often a '<5' draw) [user, 2026-12-01]."""
    p = rec.pivot_table(index="date", columns="blood_type", values="stock")
    return pd.DatetimeIndex(p.index[(p == 0).all(axis=1)])


def fill_stock_gaps(stock: pd.Series, don: pd.Series, use: pd.Series,
                    gaps: pd.DatetimeIndex) -> pd.Series:
    """Estimated stock on gap days from the used and donated units [user, 2026-12-01].

    Walks forward from the last real stock before the gap: stock(t) = stock(t-1) + donated(t-1)
    - used(t) (donated units are released ~1 day after drawing, as in project_stock). The walk
    misses the first real stock after the gap by some amount (losses, quarantine, transfers);
    that miss is spread evenly over the gap days, so the line meets the real values at both ends.
    A gap with no real stock after it is only walked forward. Never below 0. All series are
    daily and indexed by date; returns `stock` with the gap days replaced.
    """
    out = stock.astype(float).copy()
    d = don.astype(float).reindex(out.index).fillna(0.0)
    u = use.astype(float).reindex(out.index).fillna(0.0)
    change = d.shift(1).fillna(0.0) - u
    is_gap = out.index.isin(gaps)
    i = 0
    while i < len(out):
        if not is_gap[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(out) and is_gap[j + 1]:
            j += 1
        if i > 0:  # no real stock before the gap: nothing to walk from, left as is
            walk = out.iloc[i - 1] + change.iloc[i:j + 1].cumsum()
            if j + 1 < len(out):
                miss = out.iloc[j + 1] - (walk.iloc[-1] + change.iloc[j + 1])
                walk = walk + miss * np.arange(1, len(walk) + 1) / (len(walk) + 1)
            out.iloc[i:j + 1] = walk.clip(lower=0.0).round().to_numpy()
        i = j + 1
    return out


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
    typed = _read_typed_bookings()
    booked_by_type = typed[typed["status"] == "booket"].pivot_table(index="date", columns="blood_type", values="v", aggfunc="sum")
    gaps = stock_gap_days(rec)
    types: dict[str, object] = {}
    for bt in BLOOD_TYPES:
        sub = rec[rec["blood_type"] == bt]
        stock_series = sub.set_index("date")["stock"].astype(float)
        # recorded stock shown in the charts: reporting gaps (0 for every type) estimated from the
        # used and donated units and flagged "~" [user, 2026-12-01]. The forecast and its backtest
        # keep the raw series (they already skip the 0 days).
        idx = sub.set_index("date")
        filled = fill_stock_gaps(stock_series, idx["donations"], idx["usage"], gaps)
        on_gap = sub["date"].isin(gaps).to_numpy()
        sub = sub.assign(stock=filled.to_numpy(), stock_est=sub["stock_est"].to_numpy() | on_gap)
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
            "forecast": [p.__dict__ for p in seasonal_forecast(stock_series, as_of)],
            "forecastWithQuarantine": [p.__dict__ for p in seasonal_forecast(with_q_series, as_of)],
            # used / donated ahead: usage by weekday, donations from the real bookings per type
            "flowForecast": flow_forecast(sub.set_index("date"), as_of,
                                          booked_by_type.get(bt, pd.Series(dtype=float))),
            # measured accuracy of this forecast on past data, per days ahead (SPEC 4.6.45)
            "forecastAccuracy": accuracy_by_horizon(stock_series, bt),
        }
    return {
        "asOf": as_of.strftime("%Y-%m-%d"),
        "notes": {
            "recorded": "Raw files. '<5' replaced by seeded random 0-4 and flagged (SPEC 3).",
            "forecast": "Seasonal: % change on the same weekday within +-4 weeks of the date in all earlier years. Backtested on past data (forecastAccuracy).",
            "bookings": "Past: real Booking.csv (booket; cancelled = Aflyst + Sent aflyst + Udeblevet, "
                        "unconfirmed). Future: DEMO, synthetic, sized from Booking.csv. All blood types together. "
                        "bookingsByType: the same per donor blood type ('Bookingdata med blodtype.csv', "
                        "type 'Ukendt' left out).",
        },
        "types": types,
        "bookingsHistory": bookings_history(as_of, np.random.default_rng(seed + 2)),
        "bookingsByType": bookings_history_by_type(as_of, np.random.default_rng(seed + 4)),
        "bookingsDemo": demo_bookings(as_of, np.random.default_rng(seed + 1)),
        # per day and half hour, for the Bookings view heatmap [TEAM, 2026-11-23]
        "bookingSlots": booking_slots(as_of, np.random.default_rng(seed + 5)),
    }


def main() -> None:
    data = build()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(data, separators=(",", ":"), default=int), encoding="utf-8")
    print(f"Wrote {OUTPUT_PATH} ({OUTPUT_PATH.stat().st_size // 1024} KB), as of {data['asOf']}")


if __name__ == "__main__":
    main()
