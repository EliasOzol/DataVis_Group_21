"""Demo: radar overview of free stock as % of desired stock, one axis per type.

Run from the Backend folder:  python radar_demo.py
Writes radar_overview.png next to this file (gitignored output).
"""

import math

import matplotlib.pyplot as plt

from constants import BASE_DIR, THEME
from overview import TypeStatus, latest_reported_date, load_desired, load_stock, overview

OUTPUT_PATH = BASE_DIR / "radar_overview.png"


def plot_radar(statuses: list[TypeStatus], date_label: str) -> plt.Figure:
    n = len(statuses)
    angles = [2 * math.pi * i / n for i in range(n)]
    pcts = [s.pct_of_desired or 0.0 for s in statuses]
    r_max = max(150.0, math.ceil(max(pcts) / 25) * 25 + 10)

    fig, ax = plt.subplots(figsize=(7.5, 7.5), subplot_kw={"projection": "polar"})
    ax.set_theta_offset(math.pi / 2)  # first type at the top
    ax.set_theta_direction(-1)  # clockwise
    ax.set_ylim(0, r_max)  # radial (count-derived) axis starts at 0 (V1)
    ax.set_rgrids([50, 100, 150], labels=["50 %", "", "150 %"], color=THEME["grid"])
    ax.grid(color=THEME["grid"], linewidth=0.8)
    ax.spines["polar"].set_visible(False)

    # Desired stock = 100 % ring, dashed (V5: dashed line means desired stock only).
    ring = [a / 100 * 2 * math.pi for a in range(101)]
    ax.plot(ring, [100] * len(ring), linestyle="--", color=THEME["desired"],
            linewidth=1.4, label="Desired stock (100 %)")

    closed_a, closed_p = angles + angles[:1], pcts + pcts[:1]
    ax.plot(closed_a, closed_p, color=THEME["stock"], linewidth=2,
            label="Free stock, % of desired")
    ax.fill(closed_a, closed_p, color=THEME["stock"], alpha=0.12)

    # Per-type markers: below desired uses a different shape AND colour AND text (V6).
    for a, s in zip(angles, statuses):
        if s.pct_of_desired is None:
            continue
        below = bool(s.below_desired)
        ax.plot(a, s.pct_of_desired, marker="v" if below else "o", markersize=10 if below else 7,
                color=THEME["below"] if below else THEME["stock"], zorder=5)

    labels = []
    for s in statuses:
        if s.stock is None:
            labels.append(f"{s.blood_type}\nno data")
            continue
        flag = "  ▼ below" if s.below_desired else ""
        est = " est." if s.estimated else ""  # value from a hidden "<5" (SPEC 3)
        labels.append(f"{s.blood_type}{flag}\n{s.pct_of_desired:.0f} %  ({s.stock}{est}/{s.desired})")
    ax.set_xticks(angles)
    ax.set_xticklabels(labels, fontsize=10, color=THEME["text"])
    for tick, s in zip(ax.get_xticklabels(), statuses):
        if s.below_desired:
            tick.set_fontweight("bold")
    ax.tick_params(axis="x", pad=18)

    ax.set_title(f"Stock overview, {date_label}\nFree stock as % of desired stock (recorded data)",
                 pad=36, fontsize=13, color=THEME["text"])
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=2, frameon=False)
    fig.tight_layout()
    return fig


def main() -> None:
    stock = load_stock()
    day = latest_reported_date(stock)
    statuses = overview(stock, load_desired(), day)
    fig = plot_radar(statuses, day.strftime("%Y-%m-%d"))
    fig.savefig(OUTPUT_PATH, dpi=130, bbox_inches="tight")
    print(f"Saved {OUTPUT_PATH}")
    for s in statuses:
        print(s)


if __name__ == "__main__":
    main()
