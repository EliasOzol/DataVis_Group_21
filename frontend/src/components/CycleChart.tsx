/**
 * Circular line chart for one variable (SPEC 4.6.3 / 4.6.4), like Ed Hawkins'
 * climate spiral: the cycle goes round the circle (first position at the top,
 * clockwise) and every line is the data itself: one line per year (month /
 * season) or one line per week (weekday, raw daily values). Lines run on into
 * each other (Dec -> Jan, Sun -> Mon), so they form one spiral.
 * Colour = year, light -> dark (newest darkest), one step per year. Up to 4 lines: a
 * direct label each (V6). Week lines (~150): thin, coloured by the year they start in.
 * The radius does not start at 0: line charts may cut the axis [TEAM, 2026-11-13];
 * the inner ring is labelled with its value.
 * "Typical" (optional overlay): median per position + flat ring for the middle 50 %.
 * Click the chart to enlarge it; enlarged, click a position to pin it in the table.
 */
import { areaRadial, curveLinearClosed, interpolateLab, lineRadial, max, min, scaleLinear } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSITIONS, type Cycle, type CycleLine, type TypicalPoint, type YearPoint } from "../cycles";

const SEASON_MONTHS = ["Dec–Feb", "Mar–May", "Jun–Aug", "Sep–Nov"];
const MONTHS = POSITIONS.year;
/** month a week of the year starts in (week index 0-51) */
const WEEK_MONTH = (pos: number) => MONTHS[new Date(Date.UTC(2025, 0, 1 + pos * 7)).getUTCMonth()]!;
/** ramp slots, oldest -> newest; a chart with n <= 4 lines uses the last n */
const YEAR_SLOTS = 4;
/** continuous ramp for many lines (same blue ramp, lightest step clears 2:1) */
const RAMP = { light: ["#86b6ef", "#0d366b"], dark: ["#184f95", "#b7d3f6"] } as const;

interface Props {
  title: string;
  /** value unit, e.g. "units per day" */
  unit: string;
  cycle: Cycle;
  lines: CycleLine[];
  /** null = typical overlay hidden */
  typical: TypicalPoint[] | null;
  /** small switch shown in the chart header */
  controls?: ReactNode;
  note?: string;
  /** "%" values get one decimal */
  percent?: boolean;
  /** a level (stock), not a count per day: wording only */
  level?: boolean;
  expanded: boolean;
  onExpand: () => void;
  onBack: () => void;
  /** reports the hovered / pinned position's values, for the Numbers card (TEAM, 2026-11-13) */
  onFocus?: (info: FocusInfo) => void;
}

/** what the Numbers card shows for one position of one circle */
export interface FocusInfo {
  chart: string;
  position: string;
  pinned: boolean;
  /** column header for the values */
  valueHead: string;
  rowHead: string;
  rows: { key: number; label: string; color: string; value: string; vs: string | null }[];
  typical: { median: string; spread: string; middle: string; n: number } | null;
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function useDark(): boolean {
  const q = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const [dark, setDark] = useState(q?.matches ?? false);
  useEffect(() => {
    if (!q) return;
    const f = (e: MediaQueryListEvent) => setDark(e.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, [q]);
  return dark;
}

/** push labels apart vertically so they do not overlap */
function spread<T extends { y: number }>(items: T[], gap = 12): T[] {
  const s = [...items].sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i]!.y - s[i - 1]!.y < gap) s[i]!.y = s[i - 1]!.y + gap;
  return s;
}

/** Each line as runs of consecutive positions; the first run starts at the previous
 *  line's last point when the line continues it, so the lines form one spiral. */
function spiralRuns(lines: CycleLine[]): { line: CycleLine; run: YearPoint[] }[] {
  const out: { line: CycleLine; run: YearPoint[] }[] = [];
  lines.forEach((l, k) => {
    const runs: YearPoint[][] = [];
    for (const d of l.points) {
      const cur = runs.at(-1);
      if (cur && cur.at(-1)!.pos === d.pos - 1) cur.push(d);
      else runs.push([d]);
    }
    const prevLast = lines[k - 1]?.points.at(-1);
    if (l.joinsPrev && prevLast && runs[0]) runs[0].unshift(prevLast);
    for (const run of runs) out.push({ line: l, run });
  });
  return out;
}

export function CycleChart(p: Props) {
  const [ref, width] = useWidth();
  const dark = useDark();
  /** hovered position, pointer, and the line nearest the pointer (index), if close enough */
  const [hover, setHover] = useState<{ pos: number; x: number; y: number; line: number | "typ" | null } | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  useEffect(() => { if (!p.expanded) setPinned(null); }, [p.expanded]);
  const labels = POSITIONS[p.cycle];
  const n = labels.length;
  const many = p.lines.length > YEAR_SLOTS;
  const fmt = (v: number) => (p.percent ? `${v.toFixed(1)} %` : v >= 10 ? Math.round(v).toLocaleString("en") : v.toFixed(1));
  const posLabel = (pos: number) => `${labels[pos]}${p.cycle === "season" ? ` (${SEASON_MONTHS[pos]})` : p.cycle === "weeks" ? ` (${WEEK_MONTH(pos)})` : ""}`;
  /** what one position is called in hints */
  const unitName = { week: "weekday", weeks: "week", year: "month", season: "season" }[p.cycle];
  /** labels round the circle: every position, except 52 weeks, which get the month names at their weeks */
  const marks = p.cycle === "weeks"
    ? MONTHS.map((m, i) => ({ pos: Math.floor((Date.UTC(2025, i, 1) - Date.UTC(2025, 0, 1)) / (7 * 86_400_000)), label: m }))
    : labels.map((l, i) => ({ pos: i, label: l }));
  const [rampA, rampB] = dark ? RAMP.dark : RAMP.light;
  const ramp = interpolateLab(rampA, rampB);
  /** the year a line belongs to: weeks by the year they start in (TEAM, 2026-11-13: colour weeks by year) */
  const yearOf = (l: CycleLine) => (p.cycle === "week" ? new Date(l.id).getUTCFullYear() : l.id);
  const years = [...new Set(p.lines.map(yearOf))];
  /** colour = year, one step of the light -> dark ramp per year (newest darkest);
   *  only if there are ever more than 4 years does it fall back to a continuous ramp */
  const yearColor = (y: number) => {
    const k = years.indexOf(y);
    return years.length <= YEAR_SLOTS ? `var(--yr-${YEAR_SLOTS - years.length + k})` : ramp(years.length === 1 ? 1 : k / (years.length - 1));
  };
  const colorOf = (i: number) => yearColor(yearOf(p.lines[i]!));
  const empty = p.lines.length === 0;

  // radius: fitted to the data, not from 0 (line chart, TEAM 2026-11-13)
  const vals = [...p.lines.flatMap((l) => l.points.map((d) => d.mean)), ...(p.typical ?? []).flatMap((t) => [t.q1, t.q3])];
  const lo = min(vals) ?? 0;
  const hi = max(vals) ?? 1;
  const pad = (hi - lo || hi || 1) * 0.08;
  const S = p.expanded ? Math.min(width, 620) : Math.min(width, 380);
  const R = S / 2 - 34;
  const c = { x: width / 2, y: S / 2 };
  const r = scaleLinear().domain([Math.max(0, lo - pad), hi + pad]).nice(4).range([R * 0.14, R]);
  const [d0, d1] = r.domain() as [number, number];
  const ang = (pos: number) => (pos / n) * 2 * Math.PI; // 0 = top, clockwise
  const pt = (pos: number, v: number) => ({ x: Math.sin(ang(pos)) * r(v), y: -Math.cos(ang(pos)) * r(v) });
  const sector = (2 * Math.PI) / n;
  const linePath = lineRadial<YearPoint>().angle((d) => ang(d.pos)).radius((d) => r(d.mean));
  const typPath = lineRadial<TypicalPoint>().angle((d) => ang(d.pos)).radius((d) => r(d.median));
  const endLabels = many ? [] : spread(p.lines.flatMap((l) => {
    const last = l.points.at(-1);
    if (!last) return [];
    const q = pt(last.pos, last.mean);
    return [{ label: l.label, x: q.x, y: q.y }];
  }));
  const focus = pinned ?? hover?.pos ?? null;

  /** values of every line at one position, newest first */
  const at = (pos: number) => p.lines.flatMap((l, i) => {
    const d = l.points.find((q) => q.pos === pos);
    return d ? [{ line: l, i, d }] : [];
  }).reverse();

  const typHl = hover?.line === "typ";
  /** highlighted data line (index); the typical line is handled by typHl */
  const hl = typeof hover?.line === "number" ? hover.line : null;
  const faded = hl !== null || typHl;
  const hint = <div className="muted">{p.expanded ? "click to pin" : "click to enlarge"}</div>;
  const typAt = (pos: number) => p.typical?.find((t) => t.pos === pos);
  /** usual spread around the typical value: half the middle-50 % range, in units and % of the median */
  const spreadOf = (t: TypicalPoint) => {
    const half = (t.q3 - t.q1) / 2;
    return `±${fmt(half)}${t.median > 0 ? ` (±${((100 * half) / t.median).toFixed(0)} %)` : ""}`;
  };
  /** how far a value is from the typical value at its position, in units and % */
  const vsTypical = (v: number, pos: number): string | null => {
    const t = typAt(pos);
    if (!t) return null;
    const diff = v - t.median;
    const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
    return `${sign}${fmt(Math.abs(diff))}${t.median > 0 ? ` (${sign}${Math.abs((100 * diff) / t.median).toFixed(1)} %)` : ""}`;
  };
  const tip = hover && (() => {
    const rows = at(hover.pos);
    const typ = typAt(hover.pos);
    if (typHl && typ) {
      return (
        <>
          <div className="tip-h">{posLabel(hover.pos)}, typical</div>
          <div className="tip-row">
            <svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke="var(--typical)" strokeWidth="3" /></svg>
            median <b>{fmt(typ.median)}{typ.est ? "~" : ""}</b>
          </div>
          <div>usual spread {spreadOf(typ)}</div>
          <div className="muted">middle 50 % of days {fmt(typ.q1)}–{fmt(typ.q3)} · {typ.n} days</div>
          {hint}
        </>
      );
    }
    const typRow = typ && <div>typical (median) <b>{fmt(typ.median)}</b> · usual spread {spreadOf(typ)}</div>;
    if (many) {
      const vs = rows.map((r) => r.d.mean);
      const own = hl !== null ? rows.find((r) => r.i === hl) : undefined;
      const diff = own && vsTypical(own.d.mean, hover.pos);
      return (
        <>
          <div className="tip-h">{own ? `${posLabel(hover.pos)}, ${own.line.label}` : posLabel(hover.pos)}</div>
          {own && (
            <div className="tip-row">
              <svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(own.i)} strokeWidth="3" /></svg>
              <b>{fmt(own.d.mean)}{own.d.est ? "~" : ""}</b>
            </div>
          )}
          {diff && <div>vs typical: <b>{diff}</b></div>}
          {rows.length ? (
            <div className="muted">all {rows.length} weeks: lowest {fmt(min(vs)!)} · highest {fmt(max(vs)!)}</div>
          ) : <div className="muted">no data</div>}
          {typRow}
          {hint}
        </>
      );
    }
    return (
      <>
        <div className="tip-h">{posLabel(hover.pos)} · {p.level ? "average level" : "average per day"}</div>
        {p.lines.map((l, i) => {
          const q = l.points.find((d) => d.pos === hover.pos);
          return (
            <div key={l.id} className="tip-row" style={hl !== null && hl !== i ? { opacity: 0.45 } : undefined}>
              <svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(i)} strokeWidth="2.5" /></svg>
              {l.label}: {q ? <><b>{fmt(q.mean)}{q.est ? "~" : ""}</b> <span className="muted">({q.n} d)</span>
                {hl === i && vsTypical(q.mean, hover.pos) && <span> · vs typical <b>{vsTypical(q.mean, hover.pos)}</b></span>}</>
                : <span className="muted">no data</span>}
            </div>
          );
        })}
        {typRow}
        {hint}
      </>
    );
  })();

  // report the focused position to the Numbers card (kept there after the pointer leaves)
  const onFocusRef = useRef(p.onFocus);
  onFocusRef.current = p.onFocus;
  useEffect(() => {
    if (focus === null || !onFocusRef.current) return;
    const typ = typAt(focus);
    onFocusRef.current({
      chart: p.title,
      position: posLabel(focus),
      pinned: pinned !== null,
      rowHead: many ? "Week" : "Year",
      valueHead: many ? "Value that day" : p.level ? "Average level" : "Average per day",
      rows: at(focus).map(({ line: l, i, d }) => ({
        key: l.id, label: l.label, color: colorOf(i), value: `${fmt(d.mean)}${d.est ? " ~" : ""}`, vs: vsTypical(d.mean, focus),
      })),
      typical: typ ? { median: fmt(typ.median), spread: spreadOf(typ), middle: `${fmt(typ.q1)}–${fmt(typ.q3)}`, n: typ.n } : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the values come from these inputs
  }, [focus, pinned, p.lines, p.typical, p.title]);

  /** the line whose value at the hovered position is nearest the pointer's distance
   *  from the centre (within 12 px), as an index; null = none close enough */
  const nearestLine = (pos: number, px: number, py: number): number | "typ" | null => {
    const pr = Math.hypot(px - c.x, py - c.y);
    let best: number | "typ" | null = null;
    let bestD = 12;
    // the typical line is drawn on top and thicker: within 6 px it always wins,
    // otherwise many week lines nearby would make it impossible to hover
    const t = typAt(pos);
    if (t && Math.abs(r(t.median) - pr) <= 6) return "typ";
    p.lines.forEach((l, i) => {
      const d = l.points.find((q) => q.pos === pos);
      if (!d) return;
      const dist = Math.abs(r(d.mean) - pr);
      if (dist <= bestD) { bestD = dist; best = i; }
    });
    return best;
  };

  return (
    <div className={`card cyclechart${p.expanded ? " expanded" : ""}`}>
      {p.expanded && (
        <div className="zoombar" role="status">
          <div className="zoombar-text">
            <strong>Enlarged: {p.title}</strong>
            <span>click a {unitName} to pin its numbers</span>
          </div>
          <button className="backbtn" onClick={p.onBack} title="Back to the three charts">← Back</button>
        </div>
      )}
      <div className="rowhead">
        <h2>{p.title}</h2>
        {!p.expanded && p.controls}
      </div>
      <div className="sub">
        {p.cycle === "week" ? "one line per week, daily values" : `${p.level ? "average level" : "average per day"}, one line per year`} · {p.unit}
        {d0 > 0 && ` · centre = ${fmt(d0)}, not 0`}
      </div>
      {p.expanded && p.controls && <div style={{ margin: "4px 0" }}>{p.controls}</div>}
      <div ref={ref} className="cycleplot" onPointerLeave={() => setHover(null)}>
        {empty ? <div className="muted" style={{ padding: 24 }}>Not enough data.</div> : (
          <svg width={width} height={S} role="img" aria-label={p.title} style={{ display: "block", cursor: p.expanded ? "pointer" : "zoom-in" }}>
            <g transform={`translate(${c.x},${c.y})`}>
              {/* rings: inner ring = the centre value (axis is cut), then ticks */}
              {[d0, ...r.ticks(4).filter((t) => t > d0 && t <= d1)].map((t) => (
                <g key={t}>
                  <circle r={r(t)} fill="none" stroke="var(--grid)" />
                  <text x={3} y={-r(t) - 2} style={{ fontSize: 10 }}>{p.percent ? `${t} %` : t.toLocaleString("en")}</text>
                </g>
              ))}
              {marks.map(({ pos, label: l }) => {
                const a = ang(pos);
                return (
                  <g key={l}>
                    <line x1={Math.sin(a) * r(d0)} y1={-Math.cos(a) * r(d0)} x2={Math.sin(a) * R} y2={-Math.cos(a) * R} stroke="var(--grid)" />
                    <text x={Math.sin(a) * (R + 16)} y={-Math.cos(a) * (R + 16)} dy="0.32em" textAnchor="middle"
                      style={pinned === pos ? { fill: "var(--ink)", fontWeight: 700 } : undefined}>{l}</text>
                  </g>
                );
              })}
              {focus !== null && (
                <path fill="var(--hover)" d={`M0,0 L${Math.sin(ang(focus) - sector / 2) * R},${-Math.cos(ang(focus) - sector / 2) * R}
                  A${R},${R} 0 0 1 ${Math.sin(ang(focus) + sector / 2) * R},${-Math.cos(ang(focus) + sector / 2) * R} Z`} />
              )}
              {/* the data: oldest first, so the newest line is drawn on top. With "typical" on,
                  the data lines step back so the orange spread stays readable (150 week lines would hide it). */}
              {spiralRuns(p.lines).map(({ line: l, run }, k) => (
                <path key={k} d={linePath(run) ?? ""} fill="none" stroke={colorOf(p.lines.indexOf(l))}
                  strokeWidth={many ? 1.2 : 2}
                  strokeOpacity={faded ? (many ? 0.18 : 0.3) : p.typical ? (many ? 0.3 : 0.6) : many ? 0.75 : 1} />
              ))}
              {/* spread (middle 50 % of days) ON TOP of the data, with orange edges, so it is always visible */}
              {p.typical && p.typical.length > 0 && (() => {
                const closed = p.typical.length === n;
                const edge = (get: (t: TypicalPoint) => number) => {
                  const l = lineRadial<TypicalPoint>().angle((d) => ang(d.pos)).radius((d) => r(get(d)));
                  return (closed ? l.curve(curveLinearClosed) : l)(p.typical!) ?? "";
                };
                return (
                  <g style={{ pointerEvents: "none" }} opacity={hl !== null ? 0.35 : 1}>
                    <path d={areaRadial<TypicalPoint>().angle((d) => ang(d.pos)).innerRadius((d) => r(d.q1)).outerRadius((d) => r(d.q3))
                      .curve(curveLinearClosed)(p.typical) ?? ""} fill="var(--typical-band)" />
                    <path d={edge((t) => t.q1)} fill="none" stroke="var(--typical)" strokeWidth={1.2} strokeOpacity={0.8} />
                    <path d={edge((t) => t.q3)} fill="none" stroke="var(--typical)" strokeWidth={1.2} strokeOpacity={0.8} />
                  </g>
                );
              })()}
              {!many && p.lines.map((l, i) => l.points.map((d) => {
                const q = pt(d.pos, d.mean);
                return <circle key={`${l.id}-${d.pos}`} cx={q.x} cy={q.y} r={n > 12 ? 2.5 : 4} fill={colorOf(i)} stroke="var(--surface)" strokeWidth={n > 12 ? 1 : 2}
                  opacity={faded && hl !== i ? 0.3 : 1} />;
              }))}
              {/* highlighted line (nearest the pointer): on top, thicker, with its points */}
              {hl !== null && p.lines[hl] && (() => {
                const l = p.lines[hl]!;
                const cur = hover?.pos;
                return (
                  <g style={{ pointerEvents: "none" }}>
                    {spiralRuns(p.lines).filter((s) => s.line === l).map(({ run }, k) => (
                      <path key={k} d={linePath(run) ?? ""} fill="none" stroke={colorOf(hl)} strokeWidth={3} />
                    ))}
                    {l.points.map((d) => {
                      const q = pt(d.pos, d.mean);
                      return <circle key={d.pos} cx={q.x} cy={q.y} r={d.pos === cur ? 6 : 4} fill={colorOf(hl)} stroke="var(--surface)" strokeWidth={2} />;
                    })}
                  </g>
                );
              })()}
              {p.typical && p.typical.length > 0 && (
                <>
                  <path d={(p.typical.length === n ? typPath.curve(curveLinearClosed) : typPath)(p.typical) ?? ""}
                    fill="none" stroke="var(--typical)" strokeWidth={typHl ? 4 : 2.5} strokeOpacity={hl !== null ? 0.35 : 1} />
                  {p.typical.map((d) => {
                    const q = pt(d.pos, d.median);
                    return <circle key={d.pos} cx={q.x} cy={q.y} r={typHl && d.pos === hover?.pos ? 6 : 4} fill="var(--typical)"
                      stroke="var(--surface)" strokeWidth={2} opacity={hl !== null ? 0.35 : 1} />;
                  })}
                </>
              )}
              {endLabels.map((e) => (
                <text key={e.label} x={e.x + 7} y={e.y} dy="0.32em" style={{ fill: "var(--ink-2)" }}
                  stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{e.label}</text>
              ))}
              <circle r={R + 26} fill="transparent"
                onPointerMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement ?? e.currentTarget).getBoundingClientRect();
                  const px = e.clientX - box.left, py = e.clientY - box.top;
                  let a = Math.atan2(px - c.x, -(py - c.y));
                  if (a < 0) a += 2 * Math.PI;
                  const pos = Math.round(a / sector) % n;
                  setHover({ pos, x: px, y: py, line: nearestLine(pos, px, py) });
                }}
                onClick={() => {
                  if (!p.expanded) { p.onExpand(); return; }
                  if (hover) setPinned((q) => (q === hover.pos ? null : hover.pos));
                }} />
            </g>
          </svg>
        )}
        {tip && hover && (
          <div className="tip" style={{
            left: hover.x > width - 220 ? hover.x - 14 : hover.x + 14, top: Math.max(0, hover.y - 10),
            transform: hover.x > width - 220 ? "translateX(-100%)" : undefined,
          }}>{tip}</div>
        )}
      </div>
      <div className="legend" style={{ marginTop: 4 }}>
        {many ? (
          <>
            {years.map((y) => (
              <span key={y} className="key"><svg width="18" height="8"><line x1="0" x2="18" y1="4" y2="4" stroke={yearColor(y)} strokeWidth="2.5" /></svg>{y}</span>
            ))}
            <span className="key">· {p.lines.length} weeks, coloured by year</span>
          </>
        ) : p.lines.map((l, i) => (
          <span key={l.id} className="key"><svg width="18" height="8"><line x1="0" x2="18" y1="4" y2="4" stroke={colorOf(i)} strokeWidth="2.5" /></svg>{l.label}</span>
        ))}
        {p.typical && <span className="key"><svg width="18" height="10"><rect width="18" height="10" fill="var(--typical-band)" /><line x1="0" x2="18" y1="5" y2="5" stroke="var(--typical)" strokeWidth="2.5" /></svg>typical (median, middle 50 %)</span>}
        {p.cycle === "season" && <span className="key">winter = Dec of the year before + Jan–Feb</span>}
      </div>
      {p.note && <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>}
      {p.expanded && valuesTable()}
    </div>
  );

  /** enlarged: every line's value at the pinned (or hovered) position */
  function valuesTable() {
    if (focus === null) return <p className="sub" style={{ marginTop: 8 }}>Hover or click a {unitName} to see every value there.</p>;
    const rows = at(focus);
    const typ = typAt(focus);
    return (
      <div style={{ marginTop: 8 }}>
        <h2>{posLabel(focus)}{pinned !== null ? " (pinned)" : ""} · {rows.length} {many ? "weeks" : "years"}</h2>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>{many ? "Week" : "Year"}</th><th></th><th>{many ? "Value that day" : p.level ? "Average level" : "Average per day"}</th>{typ && <th>vs typical</th>}{!many && <th>Days</th>}</tr></thead>
            <tbody>
              {typ && (
                <tr>
                  <td><b>typical</b></td><td>median</td><td><b>{fmt(typ.median)}</b></td>
                  <td>usual spread {spreadOf(typ)}</td>{!many && <td>{typ.n}</td>}
                </tr>
              )}
              {rows.map(({ line: l, i, d }) => (
                <tr key={l.id} style={hl === i ? { fontWeight: 700 } : undefined}>
                  <td>{l.label}</td>
                  <td><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(i)} strokeWidth="2.5" /></svg></td>
                  <td>{fmt(d.mean)}{d.est ? " ~" : ""}</td>
                  {typ && <td>{vsTypical(d.mean, focus)}</td>}
                  {!many && <td>{d.n}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
}
