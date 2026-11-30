/**
 * Bookings view [TEAM, 2026-11-23]: the booking slots per weekday and half hour.
 * From "Data booking_tid.csv" (5-minute slots, all blood types, 2026; grouped into half hours in
 * Backend/demo_data.py). Follows the time window (recorded days only: later days are not filled in).
 * Cells are square-cornered, like the bars (user, 2026-11-23).
 *
 * A Numbers / Percentage switch [user, 2026-11-24]. Both use the V1a layout of
 * docs/sketches/slot-heatmap-v1-colours.html: time of day as columns, weekdays as rows, a totals
 * column on the right and a totals row at the bottom.
 *  - Numbers [user, 2026-11-30, docs/sketches/slot-heatmap-numbers.html]: three heatmaps of COUNTS,
 *    one per question. Donors booked (teal) and cancellations (violet): where a meeting fits (few
 *    booked, many cancellations). Places left free (steel blue, placeholder): where fewer times are
 *    needed. Light = few, dark = many. No "per 5-minute slot" numbers any more (they meant nothing).
 *    Always the average per day over the days of that weekday in the window (the totals switch was
 *    removed, user 2026-11-30); right = a whole day, bottom = a week (Mon-Fri).
 *  - Percentage: how full each half hour is, booked ÷ (booked + free), in the same teal
 *    (was its own layout with weekdays as columns and half hours as rows; replaced, user 2026-11-24).
 * Pale cells / many free places are the slots that are rarely booked (the client's question: can a
 * slot such as 8 o'clock be removed?).
 */
import { utcDay, utcFormat } from "d3";
import { useMemo, useState, type ReactNode } from "react";
import { parseDate } from "../data";
import type { BookingSlotDay, TimeRange } from "../types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
const WEEKDAY_LONG = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays"] as const;
const RANGE_FMT = utcFormat("%d %b %Y");

interface Cell {
  booked: number;
  free: number;
  cancelled: number;
  /** 5-minute slot times offered (any booked or free place), summed over the days */
  offered: number;
  /** days this half hour had any slot (booked or free) */
  days: number;
}

interface Agg {
  cells: Map<string, Cell>;
  daysPerWeekday: number[];
  /** half hours (minute of day), sorted */
  mins: number[];
  first: Date | null;
  last: Date | null;
}

interface Props {
  slots: BookingSlotDay[];
  window: TimeRange;
  asOf: Date;
  width: number;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const key = (wd: number, min: number) => `${wd}-${min}`;
/** sequential fill: surface (0) → colour (1); a floor so 0 still reads as a cell */
const mix = (color: string, f: number, floor = 6) =>
  `color-mix(in oklab, ${color} ${Math.round(floor + Math.max(0, Math.min(1, f)) * (100 - floor))}%, var(--surface))`;
const fmt = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));
const offeredOf = (c: Cell | undefined) => !!c && c.booked + c.free > 0;

function useSlotAgg(slots: BookingSlotDay[], window: TimeRange, asOf: Date): Agg {
  return useMemo(() => {
    const end = Math.min(window[1].getTime(), utcDay.offset(asOf, 1).getTime());
    const cells = new Map<string, Cell>();
    const daysPerWeekday = [0, 0, 0, 0, 0];
    const mins = new Set<number>();
    let first: Date | null = null;
    let last: Date | null = null;
    for (const day of slots) {
      const d = parseDate(day.date);
      if (d < window[0] || d.getTime() >= end) continue;
      const wd = (d.getUTCDay() + 6) % 7; // Mon = 0
      if (wd > 4) continue;
      daysPerWeekday[wd]! += 1;
      if (!first || d < first) first = d;
      if (!last || d > last) last = d;
      for (const [min, booked, free, cancelled, offered] of day.s) {
        mins.add(min);
        const k = key(wd, min);
        const c = cells.get(k) ?? { booked: 0, free: 0, cancelled: 0, offered: 0, days: 0 };
        c.booked += booked;
        c.free += free;
        c.cancelled += cancelled;
        c.offered += offered ?? 0;
        if (booked + free > 0) c.days += 1;
        cells.set(k, c);
      }
    }
    return { cells, daysPerWeekday, mins: [...mins].sort((a, b) => a - b), first, last };
  }, [slots, window, asOf]);
}

/** the numbers behind one cell, in the pop-up of both modes: per day and in total */
function CellTip({ c, wd, min, n, x, y, flip, up }: { c: Cell | undefined; wd: number; min: number; n: number; x: number; y: number; flip: boolean; up: boolean }) {
  const both = (v: number) => `${n ? fmt(v / n) : "0"} per day · ${v} in total`;
  return (
    // flip = open to the left of the pointer (right edge); up = open above it (lower rows), so the
    // pop-up never hangs below the chart and makes the page taller [user, 2026-11-24]
    <div className="tip" style={{
      left: x + 14, top: up ? y + 10 : y - 10,
      transform: `${flip ? "translateX(calc(-100% - 28px))" : ""} ${up ? "translateY(-100%)" : ""}`.trim() || undefined,
    }}>
      <div className="tip-h">{WEEKDAYS[wd]} {hhmm(min)}–{hhmm(min + 30)}</div>
      {!c || !offeredOf(c) ? <div className="muted">no slots offered</div> : (
        <dl>
          <dt>Booked</dt><dd>{both(c.booked)}</dd>
          <dt>Cancelled</dt><dd>{both(c.cancelled)}</dd>
          <dt>Free places</dt><dd>{both(c.free)}</dd>
          <dt>Full</dt><dd>{Math.round((100 * c.booked) / (c.booked + c.free))} %</dd>
          <dt className="muted">Offered on</dt><dd className="muted">{c.days} of {n} {WEEKDAY_LONG[wd]}</dd>
        </dl>
      )}
    </div>
  );
}

const noSlotsKey = (
  <span className="key">
    <svg width="16" height="10" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="9" fill="none" stroke="var(--grid)" strokeDasharray="2 2" /></svg>
    no slots offered
  </span>
);

const ramp = (color: string) => (
  <svg width="130" height="10" aria-hidden="true">
    {Array.from({ length: 13 }, (_, i) => <rect key={i} x={i * 10} width={10} height={10} fill={mix(color, i / 12)} />)}
  </svg>
);

export function SlotHeatmap({ slots, window, asOf, width }: Props) {
  /** Numbers (booked + free heatmaps) or Percentage (how full) [user, 2026-11-24] */
  const [mode, setMode] = useState<"numbers" | "percent">("numbers");
  /** Numbers are always the average per day; the totals switch was removed: totals mostly reflect the
   *  length of the time window, not how busy a slot is [user, 2026-11-30] */
  const norm = true;
  const agg = useSlotAgg(slots, window, asOf);
  const { daysPerWeekday, first, last } = agg;
  const nDays = daysPerWeekday.reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="card slot-head">
        <div>
          <h2>Booking slots · all blood types</h2>
          <p className="sub">
            {nDays > 0 && first && last
              ? `${nDays} recorded days, ${RANGE_FMT(first)} – ${RANGE_FMT(last)}`
              : "no time-slot data in this time window (the file starts on 2 Jan 2026)"}
          </p>
        </div>
        <div className="slot-switches">
          <div className="seg small" role="group" aria-label="Show numbers or percentage">
            <button aria-pressed={mode === "numbers"} onClick={() => setMode("numbers")}>Numbers</button>
            <button aria-pressed={mode === "percent"} onClick={() => setMode("percent")}>Percentage</button>
          </div>
        </div>
      </div>
      {nDays > 0 && (mode === "numbers" ? (
        <>
          <CountHeatmap agg={agg} width={width} k="booked" color="var(--booked)" norm={norm}
            title="Donors booked" word="donors booked" />
          <CountHeatmap agg={agg} width={width} k="cancelled" color="var(--cancel-slot)" norm={norm}
            title="Cancellations" word="cancellations" />
          <CountHeatmap agg={agg} width={width} k="free" color="var(--free-place)" norm={norm}
            title="Places left free" word="places left free" />
        </>
      ) : (
        // Percentage: % full and the cancellation rate; "% free" is left out, it is 100 − % full [user, 2026-11-30]
        <>
          <PercentHeatmap agg={agg} width={width} />
          <CancelRateHeatmap agg={agg} width={width} />
        </>
      ))}
    </>
  );
}

/** One slot grid in the V1a layout; used by Numbers (booked / free) and Percentage. */
function SlotGrid({ agg, width, color, title, sub, value, min: lo = 0, max, cellText, head, rowTotal, bottomLabel, colTotal, legend }: {
  agg: Agg; width: number; color: string; title: string; sub: string;
  /** cell value, or null when no slot was offered */
  value: (c: Cell | undefined, wd: number, min: number) => number | null;
  /** value of the lightest colour (default 0) */
  min?: number;
  /** value of the darkest colour */
  max: number;
  cellText: (v: number) => string;
  head: string;
  rowTotal: (wd: number) => string;
  bottomLabel: string;
  colTotal: (min: number) => string;
  legend: ReactNode;
}) {
  const [hover, setHover] = useState<{ wd: number; min: number; x: number; y: number } | null>(null);
  const { cells, daysPerWeekday, mins } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));

  const m = { l: 66, t: 30, r: 8 };
  const TW = 74; // totals column
  const cw = Math.max(26, Math.min(64, Math.floor((width - m.l - TW - m.r) / Math.max(1, mins.length))));
  const ch = 30;
  const W = m.l + cw * mins.length + TW + m.r;
  const H = m.t + ch * (WEEKDAYS.length + 1) + 4;
  const every = cw < 34 ? 2 : 1;
  const yTot = m.t + WEEKDAYS.length * ch;
  const xTot = m.l + mins.length * cw + TW / 2 + 4;

  return (
    <div className="card">
      <h2>{title}</h2>
      <p className="sub">{sub}</p>
      <div style={{ position: "relative", width: W }} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={H} role="img" aria-label={`Heatmap: ${title}`} style={{ display: "block" }}>
          {mins.map((min, i) => i % every ? null : (
            <text key={min} x={m.l + i * cw + cw / 2} y={m.t - 10} textAnchor="middle"
              style={{ fill: min % 60 === 0 ? "var(--ink)" : undefined, fontWeight: hover?.min === min ? 700 : 400 }}>{hhmm(min)}</text>
          ))}
          <text x={xTot} y={m.t - 10} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{head}</text>
          {WEEKDAYS.map((d, wd) => {
            const y = m.t + wd * ch;
            return (
              <g key={d}>
                <text x={m.l - 8} y={y + ch / 2 + 4} textAnchor="end" style={{ fontWeight: hover?.wd === wd ? 700 : 600 }}>{d}</text>
                {mins.map((min, i) => {
                  const v = value(cellOf(wd, min), wd, min);
                  const x = m.l + i * cw;
                  const f = v === null ? 0 : (v - lo) / Math.max(1e-9, max - lo);
                  return (
                    <g key={min}
                      onPointerMove={(e) => {
                        const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                        setHover({ wd, min, x: e.clientX - box.left, y: e.clientY - box.top });
                      }}>
                      {v === null
                        ? <rect x={x + 0.5} y={y + 0.5} width={cw - 2} height={ch - 2} fill="none" stroke="var(--grid)" strokeDasharray="2 2" />
                        : <>
                            {/* 1 px surface gap between cells */}
                            <rect x={x} y={y} width={cw - 1} height={ch - 1} fill={mix(color, f)} />
                            <text x={x + (cw - 1) / 2} y={y + ch / 2 + 4} textAnchor="middle"
                              style={{ fill: f > 0.55 ? "var(--surface)" : "var(--ink)", fontSize: cw < 32 ? 10 : 11.5, pointerEvents: "none" }}>
                              {cellText(v)}
                            </text>
                          </>}
                    </g>
                  );
                })}
                <text x={xTot} y={y + ch / 2 + 4} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>
                  {daysPerWeekday[wd] ? rowTotal(wd) : "no days"}
                </text>
              </g>
            );
          })}
          <line x1={m.l} x2={m.l + mins.length * cw} y1={yTot + 1} y2={yTot + 1} stroke="var(--ink-2)" strokeOpacity={0.4} />
          <text x={m.l - 8} y={yTot + ch / 2 + 5} textAnchor="end" style={{ fontWeight: 600 }}>{bottomLabel}</text>
          {mins.map((min, i) => (
            <text key={min} x={m.l + i * cw + cw / 2} y={yTot + ch / 2 + 5} textAnchor="middle"
              style={{ fill: "var(--ink)", fontWeight: 600, fontSize: 10.5 }}>{colTotal(min)}</text>
          ))}
          {hover && (
            <rect x={m.l + mins.indexOf(hover.min) * cw - 0.5} y={m.t + hover.wd * ch - 0.5} width={cw} height={ch}
              fill="none" stroke="var(--ink)" strokeWidth={1.2} pointerEvents="none" />
          )}
        </svg>
        {hover && <CellTip c={cellOf(hover.wd, hover.min)} wd={hover.wd} min={hover.min} n={daysPerWeekday[hover.wd]!}
          x={hover.x} y={hover.y} flip={hover.x > W - 260} up={hover.y > H / 2} />}
      </div>
      <div className="legend">
        <span className="key">{legend}</span>
        {noSlotsKey}
      </div>
    </div>
  );
}

/**
 * One count heatmap (booked / cancelled / free), colour scaled to the largest cell [user, 2026-11-30].
 * Normalised: per day = the count divided by the days of that weekday in the window;
 * right = a whole day, bottom = a week (the weekdays added up).
 * Not normalised (the default): totals over the window; right = all those weekdays, bottom = all days.
 */
function CountHeatmap({ agg, width, k, color, title, word, norm }: {
  agg: Agg; width: number; k: "booked" | "cancelled" | "free"; color: string; title: string; word: string;
  norm: boolean;
}) {
  const { cells, mins, daysPerWeekday } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  /** count of a cell: per day of that weekday (normalised) or the total in the window */
  const count = (wd: number, min: number) => {
    const c = cellOf(wd, min);
    if (!c) return 0;
    return norm ? (daysPerWeekday[wd] ? c[k] / daysPerWeekday[wd]! : 0) : c[k];
  };
  const value = (c: Cell | undefined, wd: number, min: number) => (!c || !offeredOf(c) ? null : count(wd, min));
  const max = Math.max(0, ...mins.flatMap((min) => WEEKDAYS.map((_, wd) => value(cellOf(wd, min), wd, min) ?? 0))) || 1;
  const cellText = (v: number) => (norm ? v.toFixed(1) : String(Math.round(v)));
  return (
    <SlotGrid agg={agg} width={width} color={color} title={`${title} ${norm ? "per day" : "in the time window"}`}
      sub={norm
        ? `Number in a cell = ${word} in that half hour on an average day of that weekday · right = a whole day · bottom = a week`
        : `Number in a cell = ${word} in that half hour, all days in the time window added up · right = all those weekdays · bottom = all days`}
      value={value} max={max} cellText={cellText} head={norm ? "Per day" : "Total"}
      rowTotal={(wd) => cellText(mins.reduce((s, min) => s + count(wd, min), 0))}
      bottomLabel={norm ? "Per week" : "Total"}
      colTotal={(min) => cellText(WEEKDAYS.reduce((s, _, wd) => s + count(wd, min), 0))}
      legend={<>few {ramp(color)} many · 0 – {cellText(max)} {word} {norm ? "per day" : "in total"}</>} />
  );
}

/** Percentage: booked ÷ (booked + free) per half hour, same layout and teal as the booked heatmap */
function PercentHeatmap({ agg, width }: { agg: Agg; width: number }) {
  const { cells, mins } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  /** % full of a set of cells (whole day of a weekday, or one half hour over all weekdays) */
  const pct = (cs: (Cell | undefined)[]) => {
    let b = 0;
    let f = 0;
    for (const c of cs) if (c) { b += c.booked; f += c.free; }
    return b + f > 0 ? `${Math.round((100 * b) / (b + f))}` : "–";
  };
  /** colour runs from the emptiest to the fullest slot in view, not 0-100 %, so differences show
   *  (most slots are 60-100 % full) [user, 2026-11-24] */
  const vals = mins.flatMap((min) => WEEKDAYS.flatMap((_, wd) => {
    const c = cellOf(wd, min);
    return c && offeredOf(c) ? [c.booked / (c.booked + c.free)] : [];
  }));
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 1;
  return (
    <SlotGrid agg={agg} width={width} color="var(--booked)" title="How full is each slot?"
      sub="Number in a cell = % of the places that were booked, booked ÷ (booked + free) · right = whole day, bottom = all weekdays"
      value={(c) => (c && offeredOf(c) ? c.booked / (c.booked + c.free) : null)} min={lo} max={hi}
      cellText={(v) => `${Math.round(v * 100)}`} head="Whole day %"
      rowTotal={(wd) => pct(mins.map((min) => cellOf(wd, min)))}
      bottomLabel="All days %"
      colTotal={(min) => pct(WEEKDAYS.map((_, wd) => cellOf(wd, min)))}
      legend={<>emptiest {Math.round(lo * 100)} % {ramp("var(--booked)")} {Math.round(hi * 100)} % fullest · colour spans the slots shown, not 0–100 %</>} />
  );
}

/**
 * Percentage: the cancellation rate per half hour, cancelled ÷ (booked + cancelled), i.e. the share of
 * the bookings made for that half hour that were cancelled (cancelled, cancelled late, no-show)
 * [user, 2026-11-30]. Colour from 0 % to the highest rate in view, in the cancellations' violet.
 */
function CancelRateHeatmap({ agg, width }: { agg: Agg; width: number }) {
  const { cells, mins } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  const rate = (c: Cell | undefined) => (c && c.booked + c.cancelled > 0 ? c.cancelled / (c.booked + c.cancelled) : null);
  /** rate of a set of cells (whole day of a weekday, or one half hour over all weekdays) */
  const pct = (cs: (Cell | undefined)[]) => {
    let b = 0;
    let x = 0;
    for (const c of cs) if (c) { b += c.booked; x += c.cancelled; }
    return b + x > 0 ? `${Math.round((100 * x) / (b + x))}` : "–";
  };
  const vals = mins.flatMap((min) => WEEKDAYS.flatMap((_, wd) => {
    const c = cellOf(wd, min);
    const r = c && offeredOf(c) ? rate(c) : null;
    return r === null ? [] : [r];
  }));
  const hi = vals.length ? Math.max(...vals) : 1;
  return (
    <SlotGrid agg={agg} width={width} color="var(--cancel-slot)" title="How many bookings are cancelled?"
      sub="Number in a cell = % of the bookings for that half hour that were cancelled (cancelled, cancelled late, no-show) · right = whole day, bottom = all weekdays"
      value={(c) => (c && offeredOf(c) ? rate(c) : null)} min={0} max={hi}
      cellText={(v) => `${Math.round(v * 100)}`} head="Whole day %"
      rowTotal={(wd) => pct(mins.map((min) => cellOf(wd, min)))}
      bottomLabel="All days %"
      colTotal={(min) => pct(WEEKDAYS.map((_, wd) => cellOf(wd, min)))}
      legend={<>0 % {ramp("var(--cancel-slot)")} {Math.round(hi * 100)} % cancelled</>} />
  );
}
