/**
 * Bookings view [TEAM, 2026-11-23]: the booking slots per weekday and half hour.
 * From "Data booking_tid.csv" (5-minute slots, all blood types, 2026; grouped into half hours in
 * Backend/demo_data.py). Follows the time window (recorded days only: later days are not filled in).
 * Cells are square-cornered, like the bars (user, 2026-11-23).
 *
 * A Numbers / Percentage switch [user, 2026-11-24]:
 *  - Numbers (V1a + B4 of docs/sketches/slot-heatmap-v1-colours.html): two heatmaps, time of day as
 *    columns, weekdays as rows. Booked donors in teal, free places in violet; light = few, dark = many.
 *    Cells = per 5-minute slot offered (so a half hour with only a few slot times is compared fairly).
 *    Totals are NOT normalised: right column = per day, bottom row = per week.
 *  - Percentage: how full each half hour is, booked ÷ (booked + free) (the first Bookings heatmap).
 * Pale cells / many free places are the slots that are rarely booked (the client's question: can a
 * slot such as 8 o'clock be removed?).
 */
import { utcDay, utcFormat } from "d3";
import { useMemo, useState } from "react";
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
const mix = (color: string, f: number, floor = 8) =>
  `color-mix(in oklab, ${color} ${Math.round(floor + Math.max(0, Math.min(1, f)) * (100 - floor))}%, var(--surface))`;
const fillColor = (f: number) => mix("var(--booked)", f);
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

/** the numbers behind one cell, in the pop-up of both modes */
function CellTip({ c, wd, min, n, x, y, flip }: { c: Cell | undefined; wd: number; min: number; n: number; x: number; y: number; flip: boolean }) {
  const perDay = (v: number) => (n ? fmt(v / n) : "0");
  const perSlot = (v: number) => (c && c.offered ? fmt(v / c.offered) : "0");
  return (
    <div className="tip" style={{ left: x + 14, top: y - 10, transform: flip ? "translateX(calc(-100% - 28px))" : undefined }}>
      <div className="tip-h">{WEEKDAYS[wd]} {hhmm(min)}–{hhmm(min + 30)}</div>
      {!c || !offeredOf(c) ? <div className="muted">no slots offered</div> : (
        <dl>
          <dt>Booked</dt><dd>{perSlot(c.booked)} per slot · {perDay(c.booked)} per day</dd>
          <dt>Free</dt><dd>{perSlot(c.free)} per slot · {perDay(c.free)} per day</dd>
          <dt>Cancelled</dt><dd>{perDay(c.cancelled)} per day</dd>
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

export function SlotHeatmap({ slots, window, asOf, width }: Props) {
  /** Numbers (booked + free heatmaps) or Percentage (how full) [user, 2026-11-24] */
  const [mode, setMode] = useState<"numbers" | "percent">("numbers");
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
        <div className="seg small" role="group" aria-label="Show numbers or percentage">
          <button aria-pressed={mode === "numbers"} onClick={() => setMode("numbers")}>Numbers</button>
          <button aria-pressed={mode === "percent"} onClick={() => setMode("percent")}>Percentage</button>
        </div>
      </div>
      {nDays > 0 && (mode === "numbers" ? (
        <>
          <CountHeatmap agg={agg} width={width} k="booked" color="var(--booked)"
            title="How many donors are booked in each slot?" word="booked" head="Booked/day" />
          <CountHeatmap agg={agg} width={width} k="free" color="var(--free-slot)"
            title="How many places are left free in each slot?" word="free places" head="Free/day" />
        </>
      ) : <PercentHeatmap agg={agg} width={width} />)}
    </>
  );
}

/**
 * V1a (booked, teal) / B4 (free, violet): time of day as columns, weekdays as rows. Cell = per
 * 5-minute slot offered, colour scaled to the largest cell. Right column = per day, bottom row =
 * per week, both not normalised.
 */
function CountHeatmap({ agg, width, k, color, title, word, head }: {
  agg: Agg; width: number; k: "booked" | "free"; color: string; title: string; word: string; head: string;
}) {
  const [hover, setHover] = useState<{ wd: number; min: number; x: number; y: number } | null>(null);
  const { cells, daysPerWeekday, mins } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  /** value per 5-minute slot offered, or null when no slot was offered */
  const valueOf = (c: Cell | undefined) => (c && offeredOf(c) ? c[k] / Math.max(1, c.offered) : null);
  /** per day of that weekday in the window (for the totals) */
  const perDayOf = (wd: number, c: Cell | undefined) => (c && daysPerWeekday[wd] ? c[k] / daysPerWeekday[wd]! : 0);
  const max = Math.max(0, ...mins.flatMap((min) => WEEKDAYS.map((_, wd) => valueOf(cellOf(wd, min)) ?? 0))) || 1;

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
      <p className="sub">Number in a cell = {word} per 5-minute slot offered · totals: right = {word} per day, bottom = per week</p>
      <div style={{ position: "relative", width: W, maxWidth: "100%", overflowX: "auto" }} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={H} role="img" aria-label={`Heatmap: ${title}`} style={{ display: "block" }}>
          {mins.map((min, i) => i % every ? null : (
            <text key={min} x={m.l + i * cw + cw / 2} y={m.t - 10} textAnchor="middle"
              style={{ fill: min % 60 === 0 ? "var(--ink)" : undefined, fontWeight: hover?.min === min ? 700 : 400 }}>{hhmm(min)}</text>
          ))}
          <text x={xTot} y={m.t - 10} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{head}</text>
          {WEEKDAYS.map((d, wd) => {
            const y = m.t + wd * ch;
            const n = daysPerWeekday[wd]!;
            const sum = mins.reduce((s, min) => s + perDayOf(wd, cellOf(wd, min)), 0);
            return (
              <g key={d}>
                <text x={m.l - 8} y={y + ch / 2 + 4} textAnchor="end" style={{ fontWeight: hover?.wd === wd ? 700 : 600 }}>{d}</text>
                {mins.map((min, i) => {
                  const c = cellOf(wd, min);
                  const v = valueOf(c);
                  const x = m.l + i * cw;
                  const f = v === null ? 0 : v / max;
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
                            <rect x={x} y={y} width={cw - 1} height={ch - 1} fill={mix(color, f, 6)} />
                            <text x={x + (cw - 1) / 2} y={y + ch / 2 + 4} textAnchor="middle"
                              style={{ fill: f > 0.55 ? "var(--surface)" : "var(--ink)", fontSize: cw < 32 ? 10 : 11.5, pointerEvents: "none" }}>
                              {fmt(v)}
                            </text>
                          </>}
                    </g>
                  );
                })}
                <text x={xTot} y={y + ch / 2 + 4} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>
                  {n ? fmt(sum) : "no days"}
                </text>
              </g>
            );
          })}
          {/* bottom row: per week = the per-day values of the five weekdays added up */}
          <line x1={m.l} x2={m.l + mins.length * cw} y1={yTot + 1} y2={yTot + 1} stroke="var(--ink-2)" strokeOpacity={0.4} />
          <text x={m.l - 8} y={yTot + ch / 2 + 5} textAnchor="end" style={{ fontWeight: 600 }}>Per week</text>
          {mins.map((min, i) => (
            <text key={min} x={m.l + i * cw + cw / 2} y={yTot + ch / 2 + 5} textAnchor="middle"
              style={{ fill: "var(--ink)", fontWeight: 600, fontSize: 10.5 }}>
              {fmt(WEEKDAYS.reduce((s, _, wd) => s + perDayOf(wd, cellOf(wd, min)), 0))}
            </text>
          ))}
          {hover && (
            <rect x={m.l + mins.indexOf(hover.min) * cw - 0.5} y={m.t + hover.wd * ch - 0.5} width={cw} height={ch}
              fill="none" stroke="var(--ink)" strokeWidth={1.2} pointerEvents="none" />
          )}
        </svg>
        {hover && <CellTip c={cellOf(hover.wd, hover.min)} wd={hover.wd} min={hover.min} n={daysPerWeekday[hover.wd]!}
          x={hover.x} y={hover.y} flip={hover.x > W - 260} />}
      </div>
      <div className="legend">
        <span className="key">
          <span>few</span>
          <svg width="130" height="10" aria-hidden="true">
            {Array.from({ length: 13 }, (_, i) => <rect key={i} x={i * 10} width={10} height={10} fill={mix(color, i / 12, 6)} />)}
          </svg>
          <span>many · 0 – {fmt(max)} {word} per 5-minute slot</span>
        </span>
        {noSlotsKey}
        <span className="key">totals = {word} per day / per week, not normalised</span>
      </div>
    </div>
  );
}

/** Percentage: how full each half hour is, booked ÷ (booked + free); weekdays as columns, half hours as rows */
function PercentHeatmap({ agg, width }: { agg: Agg; width: number }) {
  const [hover, setHover] = useState<{ wd: number; min: number; x: number; y: number } | null>(null);
  const { cells, daysPerWeekday, mins: rows } = agg;

  const m = { l: 52, t: 22, r: 8 };
  const cw = Math.max(44, Math.min(120, Math.floor((width - m.l - m.r) / WEEKDAYS.length)));
  const ch = 20;
  const W = m.l + cw * WEEKDAYS.length + m.r;
  const H = m.t + ch * rows.length + 4;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  const fillOf = (c: Cell | undefined) => (c && c.booked + c.free > 0 ? c.booked / (c.booked + c.free) : null);

  return (
    <div className="card">
      <h2>How full is each half hour?</h2>
      <p className="sub">booked ÷ (booked + free)</p>
      <div style={{ position: "relative", width: W }} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={H} role="img" aria-label="Heatmap of how full the booking slots are, per weekday and half hour" style={{ display: "block" }}>
          {WEEKDAYS.map((d, i) => (
            <text key={d} x={m.l + cw * (i + 0.5)} y={14} textAnchor="middle"
              style={{ fontWeight: hover?.wd === i ? 700 : 400 }}>{d}</text>
          ))}
          {rows.map((min, r) => (
            <g key={min}>
              <text x={m.l - 8} y={m.t + r * ch + ch / 2 + 4} textAnchor="end"
                style={{ fontWeight: hover?.min === min ? 700 : 400 }}>{hhmm(min)}</text>
              {WEEKDAYS.map((_, wd) => {
                const c = cellOf(wd, min);
                const f = fillOf(c);
                const x = m.l + wd * cw;
                const y = m.t + r * ch;
                return (
                  <g key={wd}
                    onPointerMove={(e) => {
                      const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                      setHover({ wd, min, x: e.clientX - box.left, y: e.clientY - box.top });
                    }}>
                    {/* 1 px surface gap between cells */}
                    <rect x={x} y={y} width={cw - 1} height={ch - 1}
                      fill={f === null ? "transparent" : fillColor(f)}
                      stroke={f === null ? "var(--grid)" : "none"} strokeDasharray={f === null ? "2 2" : undefined} />
                    {f !== null && cw >= 44 && (
                      <text x={x + (cw - 1) / 2} y={y + ch / 2 + 3.5} textAnchor="middle"
                        style={{ fill: f > 0.55 ? "var(--surface)" : "var(--ink-2)", fontSize: 10, pointerEvents: "none" }}>
                        {Math.round(f * 100)} %
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          ))}
          {hover && (
            <rect x={m.l + hover.wd * cw - 0.5} y={m.t + rows.indexOf(hover.min) * ch - 0.5} width={cw} height={ch}
              fill="none" stroke="var(--ink)" strokeWidth={1.2} pointerEvents="none" />
          )}
        </svg>
        {hover && <CellTip c={cellOf(hover.wd, hover.min)} wd={hover.wd} min={hover.min} n={daysPerWeekday[hover.wd]!}
          x={hover.x} y={hover.y} flip={hover.x > W - 260} />}
      </div>
      <div className="legend">
        <span className="key">
          <span>0 %</span>
          <svg width="120" height="10" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <rect key={i} x={i * 10} width={10} height={10} fill={fillColor(i / 11)} />
            ))}
          </svg>
          <span>100 % booked</span>
        </span>
        {noSlotsKey}
      </div>
    </div>
  );
}
