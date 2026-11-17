"""Backtest of the "Future need" projection (demo_data.project_stock / need_signal).

For many past dates ("origins"), the projection is made from the data up to that date
only, and compared with the stock that was really recorded N days later:

- error   |projected - actual| as % of desired stock, against "stock stays as today"
- signals the Future need signal from the projection, against the same signal worked out
          from the real stock on that day ("would we have shown the right need?")

One leak on purpose: the projection gets the bookings as they finally ended up. At the
origin, the later days were not fully booked yet, so the real app knows less. The results
are therefore an upper bound on what the panel can do.

Reads the raw CSVs read-only. Prints aggregated numbers only (no raw rows).
Run from Backend/:  python future_need_backtest.py
"""
import numpy as np
import pandas as pd

from constants import BLOOD_TYPES
from demo_data import _read_typed_bookings, load_recorded, need_signal, project_stock, USUALLY_BELOW_SHARE
from overview import latest_reported_date, load_desired

HORIZONS = (7, 14, 28, 40)  # 40 = data date -> last complete booking day in the app now
ORIGIN_STEP_DAYS = 7
FIRST_ORIGIN = pd.Timestamp("2024-03-04")  # bookings start Jan 2024; 8 weeks of history needed
DOWN = {"need", "down"}


def outcomes(rec: pd.DataFrame, desired: dict[str, int], as_of: pd.Timestamp) -> pd.DataFrame:
    typed = _read_typed_bookings()
    booked = typed[typed["status"] == "booket"].pivot_table(index="date", columns="blood_type", values="v", aggfunc="sum")
    total = rec.groupby("date")["stock"].sum()
    gap_days = set(pd.DatetimeIndex(total[total == 0].index))  # all-zero reporting gaps (not real stock)
    rows = []
    for bt in BLOOD_TYPES:
        sub = rec[rec["blood_type"] == bt].set_index("date")
        sub.index = pd.DatetimeIndex(sub.index)
        stock = sub["stock"].astype(float)
        don, use = sub["donations"].astype(float), sub["usage"].astype(float)
        b = booked.get(bt, pd.Series(dtype=float))
        for origin in pd.date_range(FIRST_ORIGIN, as_of, freq=f"{ORIGIN_STEP_DAYS}D"):
            if origin in gap_days or pd.isna(stock.get(origin)):
                continue
            hist = stock[(stock.index > origin - pd.Timedelta(days=364)) & (stock.index <= origin) & (stock > 0)]
            usual_low = float(hist.quantile(0.25)) if len(hist) else None
            usually_below = bool(len(hist) and (hist < desired[bt]).mean() >= USUALLY_BELOW_SHARE)
            now = float(stock[origin])
            for h in HORIZONS:
                end = origin + pd.Timedelta(days=h)
                if end > as_of or end in gap_days or pd.isna(stock.get(end)):
                    continue
                # in the 8-week window, reporting gaps count as missing, not as 0 stock
                known = stock[stock.index <= origin].where(lambda s: ~s.index.isin(gap_days))
                proj = project_stock(known, don, use, b, origin, end)
                actual = float(stock[end])
                rows.append({
                    "bt": bt, "origin": origin, "h": h, "now": now, "proj": proj, "actual": actual,
                    "desired": desired[bt],
                    "pred": need_signal(now, proj, desired[bt], usual_low, usually_below),
                    "real": need_signal(now, actual, desired[bt], usual_low, usually_below),
                })
    return pd.DataFrame(rows)


def main() -> None:
    rec = load_recorded()
    as_of = latest_reported_date(rec.rename(columns={"stock": "free"})[["date", "free"]])
    rec = rec[rec["date"] <= as_of]
    desired = load_desired()
    df = outcomes(rec, desired, as_of)
    df["err"] = 100 * (df["proj"] - df["actual"]).abs() / df["desired"]
    df["naive"] = 100 * (df["now"] - df["actual"]).abs() / df["desired"]
    df["bias"] = 100 * (df["proj"] - df["actual"]) / df["desired"]
    print(f"Future-need backtest: {df['origin'].nunique()} past dates (every {ORIGIN_STEP_DAYS} days, "
          f"{df['origin'].min().date()} - {df['origin'].max().date()}), {len(df)} projections.\n"
          "Bookings as they finally ended up (an upper bound, see the docstring).\n")

    print("1) How far off is the projected stock? (% of desired, mean)")
    by_h = df.groupby("h").agg(projection=("err", "mean"), no_change=("naive", "mean"), bias=("bias", "mean"))
    print(by_h.round(1).to_string(), "\n")

    print("2) Would the panel have shown the right need? (all types)")
    for h, g in df.groupby("h"):
        pred_down, real_down = g["pred"].isin(DOWN), g["real"].isin(DOWN)
        need = g["pred"] == "need"
        hit = (pred_down & real_down).sum()
        print(f"   {h:>2} days: the stock really fell > 15 % in {real_down.mean():5.1%} of cases | "
              f"'down / need' shown {pred_down.sum():4d}x, right {hit / max(1, pred_down.sum()):5.1%} | "
              f"real drops caught {hit / max(1, real_down.sum()):5.1%} | "
              f"'more donors needed' shown {need.sum():3d}x, then really fell > 15 % "
              f"{((g['actual'] < g['now'] * 0.85) & need).sum() / max(1, need.sum()):5.1%} | "
              f"same signal {(g['pred'] == g['real']).mean():5.1%}")
    print()

    h = HORIZONS[-1]
    g = df[df["h"] == h]
    print(f"3) Per blood type, {h} days ahead (as in the app now)")
    per = g.groupby("bt").apply(lambda x: pd.Series({
        "error %": x["err"].mean(), "no change %": x["naive"].mean(),
        "real drops": int(x["real"].isin(DOWN).sum()),
        "caught": int((x["pred"].isin(DOWN) & x["real"].isin(DOWN)).sum()),
        "false alarms": int((x["pred"].isin(DOWN) & ~x["real"].isin(DOWN)).sum()),
    }), include_groups=False).loc[[bt for bt in ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"] if bt in g["bt"].values]]
    print(per.round(1).to_string(), "\n")

    print(f"4) Signal shown vs what really happened, {h} days ahead (rows = shown, columns = real)")
    print(pd.crosstab(g["pred"], g["real"], margins=True).to_string())


if __name__ == "__main__":
    main()
