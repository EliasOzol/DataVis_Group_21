/**
 * Explore [TEAM, 2026-11-17, branch explore-tryouts]: replaces the three circle charts.
 * Picked from docs/sketches/explore-cycles.html:
 * - "Week rhythm" (default): A3 = one line per Monday-Sunday week, each day as % vs that week's own
 *   average, with the typical week (median + middle 50 %); A4 = the same as a heatmap, one row per week.
 * - "Calendar" (switch): D1 = every day vs its own 3-month average, one block per year.
 * A switch picks the numbers: stock, used, donated or cancelled ("make it for everything").
 * All follow the selected blood types (cancelled: the bookings of those types) and the time window.
 * Hover shows the value at the pointer and fills the Numbers card.
 */
import { utcFormat } from "d3";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { withQuarantine } from "../data";
import type { BloodType, BookingHistoryDay, DemoData, TimeRange, TypeData } from "../types";
import { BLOOD_TYPES } from "../types";
import { calendarDays, exploreSeries, weekdayTypical, weekRows, type ExploreVar, type WeekRow } from "../weekly";
import type { FocusInfo } from "./CycleChart";

interface Props {
  data: DemoData;
  /** booking history of the selected blood types (all types = Booking.csv) */
  bookingHistory: readonly BookingHistoryDay[];
  inclQuarantine: boolean;
  /** selected blood types (header menu / overview); the charts add them up */
  types: readonly BloodType[];
  showTypical: boolean;
  /** time window (slider above the charts): only days inside it are used */
  range: TimeRange;
  /** values of the hovered weekday, for the Numbers card (null = nothing yet) */
  onNumbers?: (info: FocusInfo | null) => void;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const VARS: [ExploreVar, string][] = [["stock", "Stock"], ["usage", "Used"], ["donations", "Donated"], ["cancelled", "Cancelled"]];
const UNIT: Record<ExploreVar, string> = { stock: "units in stock", usage: "used per day", donations: "donated per day", cancelled: "cancelled bookings" };
const WEEK = utcFormat("%d %b %Y");
const DAY = utcFormat("%a %d %b %Y");
const MONTH = utcFormat("%b");
/** % at which a cell gets full colour, the same in every Explore chart */
const COLOR_SCALE = 25;
const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} %`;
/** diverging colour, reversed in Explore (TEAM 2026-11-17): blue = below, orange = above; full colour at `scale` % */
const relFill = (v: number | null, scale: number) => (v === null
  ? { fill: "var(--grid)", fillOpacity: 1 }
  : { fill: v < 0 ? "var(--above)" : "var(--below)", fillOpacity: 0.06 + 0.9 * Math.min(1, Math.abs(v) / scale) });

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Switch<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg small">
      {options.map(([v, label]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

/** colour per year (the same year colours Explore used before, --yr-*) */
function yearColors(weeks: readonly WeekRow[]): (y: number) => string {
  const years = [...new Set(weeks.map((w) => w.start.getUTCFullYear()))].sort();
  return (y) => `var(--yr-${Math.max(0, 4 - years.length) + Math.max(0, years.indexOf(y))})`;
}

type Tip = { x: number; y: number; head: string; lines: string[]; rel?: number | null } | null;

/**
 * "i" in the top-right corner of a chart card: the explanation opens on hover, keyboard focus or
 * click, instead of standing under the chart (TEAM, 2026-11-17).
 */
function Info({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const show = open || pinned;
  return (
    <span className="info" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button className="info-btn" aria-label="How to read this chart" aria-expanded={show}
        onClick={() => setPinned((p) => !p)} onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setPinned(false); }}>i</button>
      {show && <div className="info-pop" role="tooltip"><b>How to read</b>{children}</div>}
    </span>
  );
}

/**
 * Colour scale to read values off (TEAM, 2026-11-17): a gradient bar from -scale % to +scale %, with
 * the same colours as the cells (blue = below, orange = above in Explore), tick labels, and a marker
 * at the hovered cell's value.
 */
function ColorScale({ scale, below, mark }: { scale: number; below: string; mark?: number | null }) {
  const id = useId().replace(/:/g, "");
  const W = 300, m = { l: 14, r: 14 }, bw = W - m.l - m.r;
  const x = (v: number) => m.l + ((Math.max(-scale, Math.min(scale, v)) + scale) / (2 * scale)) * bw;
  const ticks = [-scale, -scale / 2, 0, scale / 2, scale];
  return (
    <svg width={W} height={44} role="img" aria-label={`Colour scale from ${-scale} % to +${scale} %`} style={{ maxWidth: "100%" }}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" style={{ stopColor: "var(--above)", stopOpacity: 0.96 }} />
          <stop offset="0.5" style={{ stopColor: "var(--above)", stopOpacity: 0.06 }} />
          <stop offset="0.5" style={{ stopColor: "var(--below)", stopOpacity: 0.06 }} />
          <stop offset="1" style={{ stopColor: "var(--below)", stopOpacity: 0.96 }} />
        </linearGradient>
      </defs>
      <rect x={m.l} y={4} width={bw} height={12} fill="var(--surface)" />
      <rect x={m.l} y={4} width={bw} height={12} fill={`url(#g${id})`} stroke="var(--border)" />
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={16} y2={20} stroke="var(--ink-2)" />
          <text x={x(t)} y={30} textAnchor="middle" style={{ fontSize: 10 }}>{t === 0 ? "0" : `${Math.abs(t) === scale ? (t > 0 ? "≥ " : "≤ ") : ""}${t > 0 ? "+" : "−"}${Math.abs(t)} %`}</text>
        </g>
      ))}
      <text x={m.l} y={42} style={{ fontSize: 9.5 }}>{below}</text>
      <text x={W - m.r} y={42} textAnchor="end" style={{ fontSize: 9.5 }}>above</text>
      {mark !== undefined && mark !== null && (
        <g>
          <path d={`M${x(mark) - 5},0 L${x(mark) + 5},0 L${x(mark)},6 Z`} fill="var(--ink)" />
          <line x1={x(mark)} x2={x(mark)} y1={4} y2={16} stroke="var(--ink)" strokeWidth={2} />
        </g>
      )}
    </svg>
  );
}

function TipBox({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>
      <div className="tip-h">{tip.head}</div>
      {tip.lines.map((l) => <div key={l}>{l}</div>)}
    </div>
  );
}

export function ExploreView({ data, bookingHistory, inclQuarantine, types: sel, showTypical, range, onNumbers }: Props) {
  const [v, setV] = useState<ExploreVar>("stock");
  const [mode, setMode] = useState<"week" | "calendar">("week");
  const types = useMemo(() => (inclQuarantine
    ? Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, withQuarantine(data.types[bt])])) as Record<BloodType, TypeData>
    : data.types), [data, inclQuarantine]);
  const selKey = sel.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- selKey stands for sel
  const series = useMemo(() => exploreSeries(types, sel, v, bookingHistory), [types, selKey, v, bookingHistory]);
  const weeks = useMemo(() => weekRows(series, range[0], range[1], v === "cancelled" ? 3 : 5), [series, range, v]);
  const typical = useMemo(() => weekdayTypical(weeks), [weeks]);
  const cal = useMemo(() => calendarDays(series, range[0], range[1]), [series, range]);
  const who = sel.length === BLOOD_TYPES.length ? "all types" : sel.length === 0 ? "no types selected" : sel.join(", ");
  const colorOf = useMemo(() => yearColors(weeks), [weeks]);
  // one fixed colour scale for every view and every number, so a colour always means the same
  // (TEAM, 2026-11-17); bigger differences (e.g. no donations at the weekend, -100 %) get full colour
  const scale = COLOR_SCALE;
  const calScale = COLOR_SCALE;
  const varName = VARS.find(([k]) => k === v)![1];

  // the Numbers card belongs to the data shown; clear it when that changes
  useEffect(() => { onNumbers?.(null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clear on these changes only
    [v, mode, selKey, range, inclQuarantine]);

  /** Numbers card for one weekday: every week's value there, newest first */
  const focusDay = (i: number) => {
    const t = typical[i];
    onNumbers?.({
      chart: `${varName} · ${who}`, position: DAYS[i]!, pinned: false,
      rowHead: "Week of", valueHead: `${UNIT[v]} (vs week average)`,
      rows: [...weeks].reverse().filter((w) => w.values[i] !== null).map((w) => ({
        key: w.start.getTime(), label: WEEK(w.start), color: colorOf(w.start.getUTCFullYear()),
        value: `${Math.round(w.values[i]!)} (${pct(w.rel[i]!)})`, vs: t ? pct(w.rel[i]! - t.median) : null,
      })),
      typical: t ? { median: pct(t.median), spread: `±${((t.q3 - t.q1) / 2).toFixed(1)} %`, middle: `${pct(t.q1)} to ${pct(t.q3)}`, n: t.n } : null,
    });
  };

  return (
    <div className="explore-weekly">
      <div className="card explore-head">
        <h2>Explore · {varName} · {who}</h2>
        <div className="explore-controls">
          <Switch value={v} onChange={setV} options={VARS} />
          <Switch value={mode} onChange={setMode} options={[["week", "Week rhythm"], ["calendar", "Calendar"]]} />
        </div>
      </div>
      {sel.length === 0 ? <div className="card">No blood types selected.</div> : mode === "week" ? (
        <div className="explore-grid">
          <WeekLines weeks={weeks} typical={typical} showTypical={showTypical} colorOf={colorOf} unit={UNIT[v]} onDay={focusDay} />
          <WeekHeatmap weeks={weeks} scale={scale} unit={UNIT[v]} onDay={focusDay} />
        </div>
      ) : (
        <Calendar days={cal} scale={calScale} unit={UNIT[v]} />
      )}
    </div>
  );
}

/* ---------- A3: lines over Mon-Sun ---------- */
function WeekLines({ weeks, typical, showTypical, colorOf, unit, onDay }: {
  weeks: WeekRow[]; typical: ReturnType<typeof weekdayTypical>; showTypical: boolean;
  colorOf: (y: number) => string; unit: string; onDay: (i: number) => void;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<{ i: number; tip: Tip } | null>(null);
  const W = Math.max(280, width - 24), H = 260, m = { l: 46, r: 10, t: 10, b: 24 };
  const all = weeks.flatMap((w) => w.rel).filter((x): x is number => x !== null);
  const lo = Math.min(-5, ...all), hi = Math.max(5, ...all);
  const pad = (hi - lo) * 0.05;
  const y0 = lo - pad, y1 = hi + pad;
  const x = (i: number) => m.l + (i * (W - m.l - m.r)) / 6;
  const y = (v: number) => m.t + ((y1 - v) / (y1 - y0)) * (H - m.t - m.b);
  const step = [5, 10, 20, 25, 50, 100].find((s) => (y1 - y0) / s <= 6) ?? 100;
  const ticks: number[] = [];
  for (let t = Math.ceil(y0 / step) * step; t <= y1; t += step) ticks.push(t);
  const line = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? "" : `${i && vals[i - 1] !== null ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  const med = typical.map((t) => t?.median ?? null);
  const band = typical.every((t) => t)
    ? typical.map((t, i) => `${i ? "L" : "M"}${x(i)},${y(t!.q3)}`).join("") + typical.slice().reverse().map((t, k) => `L${x(6 - k)},${y(t!.q1)}`).join("") + "Z"
    : "";
  const years = [...new Set(weeks.map((w) => w.start.getUTCFullYear()))];
  return (
    <div className="card" ref={ref} style={{ position: "relative" }}>
      <h3>Week rhythm, one line per week</h3>
      <Info><p>Monday to Sunday from left to right. Each thin line is one week, coloured by its year; its height is how far that day was above or below the average of its own week, so weeks at very different levels can be compared. Hover a weekday for its numbers (also in the Values card).</p></Info>
      <p className="sub">{unit}, each day as % above / below its own week's average · {weeks.length} weeks</p>
      <svg width={W} height={H} role="img" aria-label="One line per week, Monday to Sunday, as percent of the week's average"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const i = Math.max(0, Math.min(6, Math.round(((e.clientX - box.left - m.l) / (W - m.l - m.r)) * 6)));
          const t = typical[i];
          setHover({ i, tip: { x: e.clientX - box.left, y: e.clientY - box.top + 44, head: DAYS[i]!,
            lines: t ? [`typical ${pct(t.median)}`, `middle 50 %: ${pct(t.q1)} to ${pct(t.q3)}`, `${t.n} weeks`] : ["no data"] } });
          onDay(i);
        }}
        onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ink-2)" : "var(--grid)"} strokeDasharray={t === 0 ? "4 3" : undefined} />
            <text x={m.l - 5} y={y(t) + 3} textAnchor="end">{t > 0 ? "+" : ""}{t} %</text>
          </g>
        ))}
        {DAYS.map((d, i) => <text key={d} x={x(i)} y={H - 7} textAnchor="middle" style={{ fontWeight: hover?.i === i ? 700 : 400 }}>{d}</text>)}
        {hover && <line x1={x(hover.i)} x2={x(hover.i)} y1={m.t} y2={H - m.b} stroke="var(--ink-2)" />}
        {weeks.map((w) => <path key={w.start.getTime()} d={line(w.rel)} fill="none" stroke={colorOf(w.start.getUTCFullYear())} strokeWidth={1} opacity={weeks.length > 60 ? 0.18 : 0.35} />)}
        {showTypical && band && <path d={band} fill="var(--typical)" opacity={0.18} />}
        {showTypical && <path d={line(med)} fill="none" stroke="var(--typical)" strokeWidth={2.5} />}
        {showTypical && med.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill="var(--typical)" />)}
      </svg>
      <TipBox tip={hover?.tip ?? null} />
      <div className="legend">
        {years.map((yy) => (
          <span key={yy} className="key"><svg width="16" height="8"><line x1="0" x2="16" y1="4" y2="4" stroke={colorOf(yy)} strokeWidth="2" /></svg>{yy}</span>
        ))}
        {showTypical && <span className="key"><svg width="16" height="10"><rect width="16" height="10" fill="var(--typical)" opacity="0.2" /><line x1="0" x2="16" y1="5" y2="5" stroke="var(--typical)" strokeWidth="2.5" /></svg>typical week (median, middle 50 %)</span>}
        <span className="key"><svg width="16" height="8"><line x1="0" x2="16" y1="4" y2="4" stroke="var(--ink-2)" strokeDasharray="4 3" /></svg>0 % = the week's own average</span>
      </div>
    </div>
  );
}

/* ---------- A4: heatmap, one row per week ---------- */
function WeekHeatmap({ weeks, scale, unit, onDay }: { weeks: WeekRow[]; scale: number; unit: string; onDay: (i: number) => void }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<{ k: number; i: number; tip: Tip } | null>(null);
  const W = Math.max(280, width - 24), m = { l: 46, t: 16, r: 6 };
  const ch = Math.max(2, Math.min(14, Math.floor(300 / Math.max(1, weeks.length))));
  const H = m.t + weeks.length * ch + 6;
  const cw = (W - m.l - m.r) / 7;
  const firstOfYear = weeks.map((w, k) => k === 0 || w.start.getUTCFullYear() !== weeks[k - 1]!.start.getUTCFullYear());
  return (
    <div className="card" ref={ref} style={{ position: "relative" }}>
      <h3>Week rhythm, every week</h3>
      <Info><p>One row per week, one column per weekday. The stronger the colour, the further that day was from its own week's average. A whole column in the same colour = that weekday is always low (blue) or high (orange).</p></Info>
      <p className="sub">{unit}, % vs the week's average · one row per week, oldest at the top</p>
      <svg width={W} height={H} role="img" aria-label="Heatmap, one row per week, one column per weekday" onPointerLeave={() => setHover(null)}>
        {DAYS.map((d, i) => <text key={d} x={m.l + cw * (i + 0.5)} y={11} textAnchor="middle" style={{ fontWeight: hover?.i === i ? 700 : 400 }}>{d}</text>)}
        {weeks.map((w, k) => (
          <g key={w.start.getTime()}>
            {firstOfYear[k] && <text x={m.l - 5} y={m.t + k * ch + 9} textAnchor="end">{w.start.getUTCFullYear()}</text>}
            {w.rel.map((v, i) => (
              <rect key={i} x={m.l + i * cw} y={m.t + k * ch} width={cw - 1} height={Math.max(1, ch - (ch > 4 ? 1 : 0))} {...relFill(v, scale)}
                onPointerMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ k, i, tip: { x: e.clientX - box.left, y: e.clientY - box.top + 44, head: `${DAYS[i]}, week of ${WEEK(w.start)}`,
                    lines: v === null ? ["no data"] : [`${Math.round(w.values[i]!)} ${unit}`, `${pct(v)} vs the week's average (${Math.round(w.mean)})`] } });
                  onDay(i);
                }} />
            ))}
          </g>
        ))}
        {hover && <rect x={m.l + hover.i * cw - 0.5} y={m.t + hover.k * ch - 0.5} width={cw} height={ch} fill="none" stroke="var(--ink)" strokeWidth={1.2} />}
      </svg>
      <TipBox tip={hover?.tip ?? null} />
      <div className="legend">
        <ColorScale scale={scale} below="below the week's average" mark={hover ? weeks[hover.k]?.rel[hover.i] : undefined} />
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--grid)" /></svg>no data</span>
      </div>
    </div>
  );
}

/* ---------- D1: calendar, every day vs its 3-month average ---------- */
function Calendar({ days, scale, unit }: { days: ReturnType<typeof calendarDays>; scale: number; unit: string }) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip>(null);
  const years = [...new Set(days.map((d) => d.date.getUTCFullYear()))].sort();
  const W = Math.max(320, width - 24), m = { l: 58, t: 18 };
  const c = Math.max(6, Math.min(16, Math.floor((W - m.l - 8) / 54)));
  const blockH = 7 * c + 14;
  const H = m.t + years.length * blockH;
  return (
    <div className="card" ref={ref} style={{ position: "relative" }}>
      <h3>Calendar: every day vs its 3-month average</h3>
      <Info><p>Like a wall calendar: each small square is one day, columns are weeks (January on the left), rows are weekdays (Monday at the top). Colour = that day compared with the average of the 3 months around it. Horizontal stripes = the weekly rhythm; blocks of one colour = slower waves; grey = no data.</p></Info>
      <p className="sub">{unit}; columns = weeks, rows = Mon → Sun, one block per year</p>
      <svg width={W} height={H} role="img" aria-label="Calendar heatmap, one block per year" onPointerLeave={() => setTip(null)}>
        {Array.from({ length: 12 }, (_, i) => {
          const col = Math.floor((Date.UTC(2025, i, 1) - Date.UTC(2025, 0, 1)) / 86_400_000 / 7);
          return <text key={i} x={m.l + col * c} y={11}>{MONTH(new Date(Date.UTC(2025, i, 1)))}</text>;
        })}
        {years.map((yy, r) => (
          <g key={yy}>
            <text x={m.l - 22} y={m.t + r * blockH + 3.5 * c + 3} textAnchor="end" style={{ fontWeight: 600 }}>{yy}</text>
            {["M", "W", "F", "S"].map((t, k) => <text key={t} x={m.l - 6} y={m.t + r * blockH + [0, 2, 4, 6][k]! * c + c - 2} textAnchor="end" style={{ fontSize: 8 }}>{t}</text>)}
          </g>
        ))}
        {days.map((d) => {
          const yy = d.date.getUTCFullYear(), jan1 = Date.UTC(yy, 0, 1);
          const doy = Math.floor((d.date.getTime() - jan1) / 86_400_000), dow = (d.date.getUTCDay() + 6) % 7, jan1dow = (new Date(jan1).getUTCDay() + 6) % 7;
          const col = Math.floor((doy + jan1dow) / 7), r = years.indexOf(yy);
          return (
            <rect key={d.date.getTime()} x={m.l + col * c} y={m.t + r * blockH + dow * c} width={c - 1} height={c - 1} rx={1.5} {...relFill(d.rel, scale)}
              onPointerMove={(e) => {
                const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                setTip({ x: e.clientX - box.left, y: e.clientY - box.top + 44, head: DAY(d.date), rel: d.rel,
                  lines: d.value === null ? ["no data (reporting gap)"] : [`${Math.round(d.value)} ${unit}`, d.rel === null ? "no 3-month average yet" : `${pct(d.rel)} vs its 3-month average (${Math.round(d.trend!)})`] });
              }} />
          );
        })}
      </svg>
      <TipBox tip={tip} />
      <div className="legend">
        <ColorScale scale={scale} below="below its 3-month average" mark={tip?.rel} />
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--grid)" /></svg>no data</span>
      </div>
    </div>
  );
}
