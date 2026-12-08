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
 *  - Percentage: booked, free and cancelled as shares of booked + free + cancelled (they add up to
 *    100 %, user 2026-12-07; was booked ÷ (booked + free)), in the same colours as Numbers
 *    (was its own layout with weekdays as columns and half hours as rows; replaced, user 2026-11-24).
 * Pale cells / many free places are the slots that are rarely booked (the client's question: can a
 * slot such as 8 o'clock be removed?).
 */
import { scaleLinear, utcDay, utcFormat } from "d3";
import { useEffect, useMemo, useState } from "react";
import { parseDate } from "../data";
import type { BookingSlotDay, TimeRange } from "../types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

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
  mode: "numbers" | "percent";
  /** Percentage: cells on fewer places than this are black with "n=X" [user, 2026-12-07] */
  threshold?: number;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const key = (wd: number, min: number) => `${wd}-${min}`;
/** sequential fill: surface (0) → colour (1); a floor so 0 still reads as a cell */
const mix = (color: string, f: number, floor = 6) =>
  `color-mix(in oklab, ${color} ${Math.round(floor + Math.max(0, Math.min(1, f)) * (100 - floor))}%, var(--surface))`;
const fmt = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));
/** all places of a half hour: booked + free + cancelled, the 100 % of the Percentage heatmaps [user, 2026-12-07] */
const placesOf = (c: Cell) => c.booked + c.free + c.cancelled;
const offeredOf = (c: Cell | undefined) => !!c && placesOf(c) > 0;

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
        if (booked + free + cancelled > 0) c.days += 1;
        cells.set(k, c);
      }
    }
    return { cells, daysPerWeekday, mins: [...mins].sort((a, b) => a - b), first, last };
  }, [slots, window, asOf]);
}

/** the numbers behind one cell, in the pop-up of both modes: per day and in total */
const TIP_DATE = utcFormat("%d %b %Y");
const TipSwatch = ({ c }: { c: string }) => (
  <svg width="10" height="10" aria-hidden="true" style={{ marginRight: 5, verticalAlign: -1 }}><rect width="10" height="10" rx="2" fill={c} /></svg>
);

/**
 * The numbers behind one cell. Laid out like the marked-range box on Per blood type [user, 2026-12-07]: the
 * dates of the period as the heading, then one row per number, "value (extra)", with colour swatches.
 * Percentage: total (% of all slots); Numbers: per day (total).
 */
function CellTip({ c, wd, min, n, x, y, flip, up, period, pct }: {
  c: Cell | undefined; wd: number; min: number; n: number; x: number; y: number; flip: boolean; up: boolean;
  period: [Date, Date] | null; pct: boolean;
}) {
  const val = (v: number) => (pct
    ? `${v} (${Math.round((100 * v) / placesOf(c!))} %)`
    : `${n ? fmt(v / n) : "0"} per day (${v})`);
  return (
    // flip = open to the left of the pointer (right edge); up = open above it (lower rows / bottom of the
    // window), so the pop-up never hangs below the page and makes it taller [user, 2026-11-24, 2026-12-07]
    <div className="tip slot-tip" style={{
      left: x + 14, top: up ? y + 10 : y - 10,
      transform: `${flip ? "translateX(calc(-100% - 28px))" : ""} ${up ? "translateY(-100%)" : ""}`.trim() || undefined,
    }}>
      <div className="tip-h">{period ? `${TIP_DATE(period[0])} – ${TIP_DATE(period[1])}` : "No data"}{/* dash, no arrow [user, 2026-12-07] */}</div>
      <dl>
        <dt>Slot</dt><dd>{WEEKDAYS[wd]} {hhmm(min)} – {hhmm(min + 30)}</dd>{/* dash with a space each side, so it sits in the middle [user, 2026-12-07] */}
        {!c || !offeredOf(c) ? <><dt className="muted">No slots offered</dt><dd /></> : <>
          <dt><TipSwatch c="var(--booked)" />Booked{pct ? " (%)" : ""}</dt><dd>{val(c.booked)}</dd>
          <dt><TipSwatch c="var(--free-place)" />Not booked{pct ? " (%)" : ""}</dt><dd>{val(c.free)}</dd>
          <dt><TipSwatch c="var(--cancel-slot)" />Cancelled{pct ? " (%)" : ""}</dt><dd>{val(c.cancelled)}</dd>
          <dt>All slots</dt><dd>{pct ? placesOf(c) : `${n ? fmt(placesOf(c) / n) : "0"} per day (${placesOf(c)})`}</dd>
          {/* "Offered on" removed [user, 2026-12-07] */}
        </>}
      </dl>
    </div>
  );
}

const noSlotsKey = (
  <span className="key">
    <svg width="16" height="10" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="9" fill="none" stroke="var(--grid)" strokeDasharray="2 2" /></svg>
    no slots offered
  </span>
);

/**
 * Equalized colour scale [user, 2026-12-07; was linear from the lowest to the highest cell]: a cell's
 * shade is its rank among the cells shown (ties share the middle rank), so every shade holds about
 * as many cells and a few outliers (0 %, 100 %) no longer squeeze the rest into one or two shades.
 */
function equalizer(vals: number[]): (v: number) => number {
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  if (n < 2) return () => 1;
  const bound = (v: number, upper: boolean) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (upper ? s[mid]! <= v : s[mid]! < v) lo = mid + 1; else hi = mid;
    }
    return lo;
  };
  return (v) => ((bound(v, false) + bound(v, true) - 1) / 2) / (n - 1);
}

/** value at rank share q (0..1) of the sorted cells */
/**
 * Percentage legend [user, 2026-12-07]: a 0-100 % axis with evenly spaced labels (0, 25, 50, 75, 100). The cells
 * keep the equalized colours; the ramp shows, at each %, the colour that % actually gets in the heatmap, so
 * it is flat below the lowest cell, changes quickly where most cells lie, and is darkest above the highest.
 */
const pctRamp = (color: string, shade: (v: number) => number) => {
  const W = 200;
  const N = 50;
  return (
    // marginRight: room between the "100" label and the "% booked" text [user, 2026-12-07]
    <svg width={W + 16} height={24} aria-hidden="true" style={{ overflow: "visible", marginLeft: 8, marginRight: 10 }}>
      {Array.from({ length: N }, (_, i) => (
        <rect key={i} x={8 + (i * W) / N} width={W / N + 0.5} height={10} fill={mix(color, shade((i + 0.5) / N))} />
      ))}
      {[0, 25, 50, 75, 100].map((p) => (
        <text key={p} x={8 + (p / 100) * W} y={22} textAnchor="middle" style={{ fontSize: 10, fill: "var(--ink-2)" }}>{p}</text>
      ))}
    </svg>
  );
};

/**
 * Numbers legend [user, 2026-12-07: equidistant like the Percentage one; had the values at 0/25/50/75/100 %
 * of the cells]: an axis from 0 to a round number above the largest cell, with evenly spaced labels. As in
 * pctRamp, the ramp shows the equalized colour each value actually gets in the heatmap.
 */
const countRamp = (color: string, shade: (v: number) => number, vals: number[]) => {
  const W = 200; // same width as the Percentage legend [user, 2026-12-07; was 160]
  const N = 50;
  const x = scaleLinear().domain([0, Math.max(1, ...vals)]).nice(4);
  const max = x.domain()[1]!;
  return (
    <svg width={W + 16} height={24} aria-hidden="true" style={{ overflow: "visible", marginLeft: 8, marginRight: 10 }}>
      {Array.from({ length: N }, (_, i) => (
        <rect key={i} x={8 + (i * W) / N} width={W / N + 0.5} height={10} fill={mix(color, shade(((i + 0.5) / N) * max))} />
      ))}
      {x.ticks(4).map((t) => (
        <text key={t} x={8 + (t / max) * W} y={22} textAnchor="middle" style={{ fontSize: 10, fill: "var(--ink-2)" }}>{t}</text>
      ))}
    </svg>
  );
};

export function SlotHeatmap({ slots, window, asOf, width, mode, threshold = 0 }: Props) {
  /** Numbers or Percentage [user, 2026-11-24]: chosen in the header dropdown, shared with the bookings
   *  bars [user, 2026-12-07; was a switch on this card] */
  /** Numbers are always the average per day; the totals switch was removed: totals mostly reflect the
   *  length of the time window, not how busy a slot is [user, 2026-11-30] */
  const norm = true;
  const agg = useSlotAgg(slots, window, asOf);
  const { daysPerWeekday } = agg;
  const nDays = daysPerWeekday.reduce((a, b) => a + b, 0);

  return (
    <>
      {/* the "Booking slots · all blood types / N recorded days" card was removed [user, 2026-12-07];
          a note only when the window has no slot data, so the page is not just empty */}
      {nDays === 0 && <div className="card sub">No time-slot data in this time window (the file starts on 2 Jan 2026).</div>}
      {nDays > 0 && (mode === "numbers" ? (
        // same order as Percentage: booked, not booked, cancelled [user, 2026-12-08; cancelled was second]
        <>
          <CountHeatmap agg={agg} width={width} k="booked" color="var(--booked)" norm={norm}
            title="Donors booked" word="donors booked" />
          <CountHeatmap agg={agg} width={width} k="free" color="var(--free-place)" norm={norm}
            title="Places left free" word="slots not booked" />
          <CountHeatmap agg={agg} width={width} k="cancelled" color="var(--cancel-slot)" norm={norm}
            title="Cancellations" word="cancellations" />
        </>
      ) : (
        // Percentage: booked, free and cancelled as shares of the same places, adding up to 100 % [user, 2026-12-07]
        <>
          <ShareHeatmap agg={agg} width={width} k="booked" color="var(--booked)" title="How full is each slot?"
            word="booked" legend="% booked" threshold={threshold} />
          <ShareHeatmap agg={agg} width={width} k="free" color="var(--free-place)" title="How many slots are not booked?" /* [user, 2026-12-07; was "How many places are left free?"] */
            word="not booked" legend="% not booked" threshold={threshold} />
          <ShareHeatmap agg={agg} width={width} k="cancelled" color="var(--cancel-slot)" title="How many bookings are cancelled?" /* [user, 2026-12-07; was "How many places are cancelled?"] */
            word="cancelled (incl. cancelled late and no-show)" legend="% cancelled" threshold={threshold} />
        </>
      ))}
    </>
  );
}

/** One slot grid in the V1a layout; used by Numbers (booked / free) and Percentage. */
function SlotGrid({ agg, width, color, title, sub, value, cellText, totals, legend, darkText = false, threshold = 0, pctLegend = false }: {
  agg: Agg; width: number; color: string; title: string; sub: string;
  /** values are shares 0..1: legend on a 0-100 % axis with even labels [user, 2026-12-07] */
  pctLegend?: boolean;
  /** cells on fewer places than this: black with "n=X", left out of the colour scale [user, 2026-12-07] */
  threshold?: number;
  /** keep the numbers dark on the darkest cells too (light colours such as the rebooked yellow) */
  darkText?: boolean;
  /** cell value, or null when no slot was offered */
  value: (c: Cell | undefined, wd: number, min: number) => number | null;
  cellText: (v: number) => string;
  /** right totals column + bottom totals row; left out = no totals [user, 2026-12-07: "Whole day %" and
   *  "All days %" removed from the Percentage heatmaps] */
  totals?: {
    head: string;
    rowTotal: (wd: number) => string;
    bottomLabel: string;
    colTotal: (min: number) => string;
  };
  /** what the legend values are, e.g. "% full" */
  legend: string;
}) {
  /** low = too little room under the pointer in the window: the tip opens upwards [user, 2026-12-07: at the
   *  bottom of the page a downward tip made the page longer and scrollable] */
  const [hover, setHover] = useState<{ wd: number; min: number; x: number; y: number; low: boolean } | null>(null);
  const { cells, daysPerWeekday, mins } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  const low = (c: Cell | undefined) => !!c && placesOf(c) < threshold;
  const vals = mins.flatMap((min) => WEEKDAYS.flatMap((_, wd) => {
    const c = cellOf(wd, min);
    const v = value(c, wd, min);
    return v === null || low(c) ? [] : [v];
  }));
  const shade = equalizer(vals);

  // the grid is centred on the card [user, 2026-12-07]: measure the card's own inner width (the page
  // width passed in is wider than the card) and give the right side the same room as the weekday
  // labels on the left, so the cells sit in the middle of the box
  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null);
  const [boxW, setBoxW] = useState<number | null>(null);
  useEffect(() => {
    if (!boxEl) return;
    const ro = new ResizeObserver(([e]) => e && setBoxW(Math.floor(e.contentRect.width)));
    ro.observe(boxEl);
    return () => ro.disconnect();
  }, [boxEl]);
  const avail = boxW ?? width;
  const TW = totals ? 74 : 0; // totals column
  // l 88: "Per week" / "Total" clear of the card edge [user, 2026-12-07; was 66]. Without totals only
  // the weekday names sit on the left: 40 [user, 2026-12-07: too much margin beside the heatmap]
  const side = totals ? 88 : 40;
  // r 8 without totals: the gap right of the cells matches the gap left of the weekday names
  // ("Mon" ends 8 px before the cells and is ~26 px wide) [user, 2026-12-07]
  const m = { l: side, t: 30, r: totals ? Math.max(8, side - TW) : 8 };
  const cw = Math.max(26, Math.min(64, Math.floor((avail - m.l - TW - m.r) / Math.max(1, mins.length))));
  const ch = 30;
  const W = m.l + cw * mins.length + TW + m.r;
  const H = m.t + ch * (WEEKDAYS.length + (totals ? 1 : 0)) + 4;
  const every = cw < 34 ? 2 : 1;
  const yTot = m.t + WEEKDAYS.length * ch;
  const xTot = m.l + mins.length * cw + TW / 2 + 4;

  return (
    <div className="card">
      {/* the description sits behind a "?" beside the title, shown on hover / focus [user, 2026-12-07; was a line of text] */}
      <h2 className="with-help">{title}
        <span className="help" tabIndex={0} role="note" aria-label={sub} data-tip={sub}>?</span>
      </h2>
      {/* centred in the card [user, 2026-12-07] */}
      <div ref={setBoxEl} style={{ width: "100%" }}>
      <div style={{ position: "relative", width: W, margin: "0 auto" }} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={H} role="img" aria-label={`Heatmap: ${title}`} style={{ display: "block" }}>
          {mins.map((min, i) => i % every ? null : (
            <text key={min} x={m.l + i * cw + cw / 2} y={m.t - 10} textAnchor="middle"
              style={{ fill: min % 60 === 0 ? "var(--ink)" : undefined, fontWeight: hover?.min === min ? 700 : 400 }}>{hhmm(min)}</text>
          ))}
          {totals && <text x={xTot} y={m.t - 10} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{totals.head}</text>}
          {WEEKDAYS.map((d, wd) => {
            const y = m.t + wd * ch;
            return (
              <g key={d}>
                <text x={m.l - 8} y={y + ch / 2 + 4} textAnchor="end" style={{ fontWeight: hover?.wd === wd ? 700 : 600 }}>{d}</text>
                {mins.map((min, i) => {
                  const c = cellOf(wd, min);
                  const v = value(c, wd, min);
                  const x = m.l + i * cw;
                  const isLow = v !== null && low(c);
                  const f = v === null ? 0 : shade(v);
                  return (
                    <g key={min}
                      onPointerMove={(e) => {
                        const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                        setHover({ wd, min, x: e.clientX - box.left, y: e.clientY - box.top,
                          low: e.clientY + 220 > globalThis.innerHeight });
                      }}>
                      {v === null
                        ? <rect x={x + 0.5} y={y + 0.5} width={cw - 2} height={ch - 2} fill="none" stroke="var(--grid)" strokeDasharray="2 2" />
                        : isLow
                        ? <>
                            {/* under the threshold: plain black, no text [user, 2026-12-07; had "n=X", which was
                                confusing]. The count is still in the hover pop-up */}
                            <rect x={x} y={y} width={cw - 1} height={ch - 1} fill="var(--low-slot)" />
                          </>
                        : <>
                            {/* 1 px surface gap between cells */}
                            <rect x={x} y={y} width={cw - 1} height={ch - 1} fill={mix(color, f)} />
                            <text x={x + (cw - 1) / 2} y={y + ch / 2 + 4} textAnchor="middle"
                              style={{ fill: f > 0.55 ? (darkText ? "#1d1d1b" : "var(--surface)") : "var(--ink)", fontSize: cw < 32 ? 10 : 11.5, pointerEvents: "none" }}>
                              {cellText(v)}
                            </text>
                          </>}
                    </g>
                  );
                })}
                {totals && (
                  <text x={xTot} y={y + ch / 2 + 4} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>
                    {daysPerWeekday[wd] ? totals.rowTotal(wd) : "no days"}
                  </text>
                )}
              </g>
            );
          })}
          {totals && <>
            <line x1={m.l} x2={m.l + mins.length * cw} y1={yTot + 1} y2={yTot + 1} stroke="var(--ink-2)" strokeOpacity={0.4} />
            <text x={m.l - 8} y={yTot + ch / 2 + 5} textAnchor="end" style={{ fontWeight: 600 }}>{totals.bottomLabel}</text>
            {mins.map((min, i) => (
              <text key={min} x={m.l + i * cw + cw / 2} y={yTot + ch / 2 + 5} textAnchor="middle"
                style={{ fill: "var(--ink)", fontWeight: 600, fontSize: 10.5 }}>{totals.colTotal(min)}</text>
            ))}
          </>}
          {hover && (
            <rect x={m.l + mins.indexOf(hover.min) * cw - 0.5} y={m.t + hover.wd * ch - 0.5} width={cw} height={ch}
              fill="none" stroke="var(--ink)" strokeWidth={1.2} pointerEvents="none" />
          )}
        </svg>
        {hover && <CellTip c={cellOf(hover.wd, hover.min)} wd={hover.wd} min={hover.min} n={daysPerWeekday[hover.wd]!}
          x={hover.x} y={hover.y} flip={hover.x > W - 260} up={hover.y > H / 2 || hover.low}
          period={agg.first && agg.last ? [agg.first, agg.last] : null} pct={pctLegend} />}
      </div>
      </div>
      {/* more room between the cells and the legend [user, 2026-12-07: "% booked" too close] */}
      <div className="legend" style={{ marginTop: 16 }}>
        <span className="key">{pctLegend ? pctRamp(color, shade) : countRamp(color, shade, vals)} {legend}</span>
        {threshold > 0 && (
          <span className="key">
            <svg width="16" height="10" aria-hidden="true"><rect width="16" height="10" fill="var(--low-slot)" /></svg>
            too few: under {threshold} bookings
          </span>
        )}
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
  const { cells, daysPerWeekday } = agg;
  const cellOf = (wd: number, min: number) => cells.get(key(wd, min));
  /** count of a cell: per day of that weekday (normalised) or the total in the window */
  const count = (wd: number, min: number) => {
    const c = cellOf(wd, min);
    if (!c) return 0;
    return norm ? (daysPerWeekday[wd] ? c[k] / daysPerWeekday[wd]! : 0) : c[k];
  };
  const value = (c: Cell | undefined, wd: number, min: number) => (!c || !offeredOf(c) ? null : count(wd, min));
  const cellText = (v: number) => (norm ? v.toFixed(1) : String(Math.round(v)));
  return (
    <SlotGrid agg={agg} width={width} color={color} darkText={k === "free"} title={`${title} ${norm ? "per day" : "in the time window"}`}
      // short sentences, one per line (the "?" box keeps the line breaks) [user, 2026-12-07: the one-line
      // "Number in a cell = … · right = … · bottom = …" was confusing]
      sub={norm
        ? `Each cell: the ${word} in that half hour on an average day.`
        : `Each cell: the ${word} in that half hour, all days in the time window added up.`}
      // no totals column / row, as in Percentage [user, 2026-12-07]
      value={value} cellText={cellText}
      legend={`${word} ${norm ? "per day" : "in total"}`} />
  );
}

/**
 * One Percentage heatmap: the share of a half hour's places that were booked, left free or cancelled.
 * The 100 % is booked + free + cancelled [user, 2026-12-07: cancelled was left out of "full" and "free"
 * (was booked ÷ (booked + free)) and the cancel rate had its own base (booked + cancelled)], so the three
 * heatmaps add up to 100 % in every cell. Cancelled = cancelled, cancelled late, no-show.
 */
function ShareHeatmap({ agg, width, k, color, title, word, legend, threshold }: {
  agg: Agg; width: number; k: "booked" | "free" | "cancelled"; color: string; title: string; word: string; legend: string;
  threshold: number;
}) {
  // no "Whole day %" column and no "All days %" row [user, 2026-12-07]
  return (
    <SlotGrid agg={agg} width={width} color={color} darkText={k === "free"} threshold={threshold} pctLegend title={title}
      sub={`Each cell: how many % of the slots in that half hour were ${word}.\n`
        + "All slots = booked + not booked + cancelled, so the three heatmaps add up to 100 %."}
      value={(c) => (c && offeredOf(c) ? c[k] / placesOf(c) : null)}
      cellText={(v) => `${Math.round(v * 100)}`}
      legend={legend} />
  );
}
