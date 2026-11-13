/**
 * Circular line chart for one variable (SPEC 4.6.3 / 4.6.4), like Ed Hawkins'
 * climate spiral: the cycle goes round the circle (first position at the top,
 * clockwise) and every line is the data itself: one line per year (month /
 * season) or one line per week (weekday, raw daily values). Lines run on into
 * each other (Dec -> Jan, Sun -> Mon), so they form one spiral.
 * Colour = time, light -> dark (newest darkest). Up to 4 lines: one step each with
 * a direct label (V6). More lines (weeks): a continuous ramp, thin lines.
 * The radius does not start at 0: line charts may cut the axis [TEAM, 2026-11-13];
 * the inner ring is labelled with its value.
 * "Typical" (optional overlay): median per position + flat ring for the middle 50 %.
 * Click the chart to enlarge it; enlarged, click a position to pin it in the table.
 */
import { areaRadial, curveLinearClosed, interpolateLab, lineRadial, max, min, scaleLinear } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSITIONS, type Cycle, type CycleLine, type TypicalPoint, type YearPoint } from "../cycles";

const SEASON_MONTHS = ["Dec–Feb", "Mar–May", "Jun–Aug", "Sep–Nov"];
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
  const [hover, setHover] = useState<{ pos: number; x: number; y: number; line: number | null } | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  useEffect(() => { if (!p.expanded) setPinned(null); }, [p.expanded]);
  const labels = POSITIONS[p.cycle];
  const n = labels.length;
  const many = p.lines.length > YEAR_SLOTS;
  const fmt = (v: number) => (p.percent ? `${v.toFixed(1)} %` : v >= 10 ? Math.round(v).toLocaleString("en") : v.toFixed(1));
  const posLabel = (pos: number) => `${labels[pos]}${p.cycle === "season" ? ` (${SEASON_MONTHS[pos]})` : ""}`;
  const [rampA, rampB] = dark ? RAMP.dark : RAMP.light;
  const ramp = interpolateLab(rampA, rampB);
  const colorOf = (i: number) => (many ? ramp(p.lines.length === 1 ? 1 : i / (p.lines.length - 1)) : `var(--yr-${YEAR_SLOTS - p.lines.length + i})`);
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

  const hl = hover?.line ?? null;
  const hint = <div className="muted">{p.expanded ? "click to pin" : "click to enlarge"}</div>;
  const tip = hover && (() => {
    const rows = at(hover.pos);
    const typ = p.typical?.find((t) => t.pos === hover.pos);
    const typRow = typ && <div>typical (median) <b>{fmt(typ.median)}</b> · middle 50 % {fmt(typ.q1)}–{fmt(typ.q3)}</div>;
    if (many) {
      const vs = rows.map((r) => r.d.mean);
      const own = hl !== null ? rows.find((r) => r.i === hl) : undefined;
      return (
        <>
          <div className="tip-h">{own ? `${posLabel(hover.pos)}, ${own.line.label}` : posLabel(hover.pos)}</div>
          {own && (
            <div className="tip-row">
              <svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(own.i)} strokeWidth="3" /></svg>
              <b>{fmt(own.d.mean)}{own.d.est ? "~" : ""}</b>
            </div>
          )}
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
              {l.label}: {q ? <><b>{fmt(q.mean)}{q.est ? "~" : ""}</b> <span className="muted">({q.n} d)</span></> : <span className="muted">no data</span>}
            </div>
          );
        })}
        {typRow}
        {hint}
      </>
    );
  })();

  /** the line whose value at the hovered position is nearest the pointer's distance
   *  from the centre (within 12 px), as an index; null = none close enough */
  const nearestLine = (pos: number, px: number, py: number): number | null => {
    const pr = Math.hypot(px - c.x, py - c.y);
    let best: number | null = null;
    let bestD = 12;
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
            <span>click a {p.cycle === "week" ? "weekday" : p.cycle === "year" ? "month" : "season"} to pin its numbers</span>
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
              {labels.map((l, i) => {
                const a = ang(i);
                return (
                  <g key={l}>
                    <line x1={Math.sin(a) * r(d0)} y1={-Math.cos(a) * r(d0)} x2={Math.sin(a) * R} y2={-Math.cos(a) * R} stroke="var(--grid)" />
                    <text x={Math.sin(a) * (R + 16)} y={-Math.cos(a) * (R + 16)} dy="0.32em" textAnchor="middle"
                      style={pinned === i ? { fill: "var(--ink)", fontWeight: 700 } : undefined}>{l}</text>
                  </g>
                );
              })}
              {focus !== null && (
                <path fill="var(--hover)" d={`M0,0 L${Math.sin(ang(focus) - sector / 2) * R},${-Math.cos(ang(focus) - sector / 2) * R}
                  A${R},${R} 0 0 1 ${Math.sin(ang(focus) + sector / 2) * R},${-Math.cos(ang(focus) + sector / 2) * R} Z`} />
              )}
              {p.typical && p.typical.length > 0 && (
                <path d={areaRadial<TypicalPoint>().angle((d) => ang(d.pos)).innerRadius((d) => r(d.q1)).outerRadius((d) => r(d.q3))
                  .curve(curveLinearClosed)(p.typical) ?? ""} fill="var(--band)" />
              )}
              {/* the data: oldest first, so the newest line is drawn on top */}
              {spiralRuns(p.lines).map(({ line: l, run }, k) => (
                <path key={k} d={linePath(run) ?? ""} fill="none" stroke={colorOf(p.lines.indexOf(l))}
                  strokeWidth={many ? 1.2 : 2} strokeOpacity={hl !== null ? (many ? 0.18 : 0.3) : many ? 0.75 : 1} />
              ))}
              {!many && p.lines.map((l, i) => l.points.map((d) => {
                const q = pt(d.pos, d.mean);
                return <circle key={`${l.id}-${d.pos}`} cx={q.x} cy={q.y} r={4} fill={colorOf(i)} stroke="var(--surface)" strokeWidth={2}
                  opacity={hl !== null && hl !== i ? 0.3 : 1} />;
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
                    fill="none" stroke="var(--stock)" strokeWidth={2.5} />
                  {p.typical.map((d) => { const q = pt(d.pos, d.median); return <circle key={d.pos} cx={q.x} cy={q.y} r={4} fill="var(--stock)" stroke="var(--surface)" strokeWidth={2} />; })}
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
          <span className="key">
            {p.lines[0]!.label.replace("week of ", "")}
            <svg width="80" height="8"><defs><linearGradient id={`g-${p.title.length}-${p.lines.length}`}>
              <stop offset="0" stopColor={colorOf(0)} /><stop offset="1" stopColor={colorOf(p.lines.length - 1)} />
            </linearGradient></defs><rect width="80" height="8" rx="2" fill={`url(#g-${p.title.length}-${p.lines.length})`} /></svg>
            {p.lines.at(-1)!.label.replace("week of ", "")} · {p.lines.length} weeks, newest darkest
          </span>
        ) : p.lines.map((l, i) => (
          <span key={l.id} className="key"><svg width="18" height="8"><line x1="0" x2="18" y1="4" y2="4" stroke={colorOf(i)} strokeWidth="2.5" /></svg>{l.label}</span>
        ))}
        {p.typical && <span className="key"><svg width="18" height="10"><rect width="18" height="10" fill="var(--band)" /><line x1="0" x2="18" y1="5" y2="5" stroke="var(--stock)" strokeWidth="2.5" /></svg>typical (median, middle 50 %)</span>}
        {p.cycle === "season" && <span className="key">winter = Dec of the year before + Jan–Feb</span>}
      </div>
      {p.note && <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>}
      {p.expanded && valuesTable()}
    </div>
  );

  /** enlarged: every line's value at the pinned (or hovered) position */
  function valuesTable() {
    if (focus === null) return <p className="sub" style={{ marginTop: 8 }}>Hover or click a {p.cycle === "week" ? "weekday" : p.cycle === "year" ? "month" : "season"} to see every value there.</p>;
    const rows = at(focus);
    const typ = p.typical?.find((t) => t.pos === focus);
    return (
      <div style={{ marginTop: 8 }}>
        <h2>{posLabel(focus)}{pinned !== null ? " (pinned)" : ""} · {rows.length} {many ? "weeks" : "years"}</h2>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>{many ? "Week" : "Year"}</th><th></th><th>{many ? "Value that day" : p.level ? "Average level" : "Average per day"}</th>{!many && <th>Days</th>}</tr></thead>
            <tbody>
              {typ && <tr><td><b>typical</b></td><td>median · middle 50 %</td><td><b>{fmt(typ.median)}</b> · {fmt(typ.q1)}–{fmt(typ.q3)}</td>{!many && <td>{typ.n}</td>}</tr>}
              {rows.map(({ line: l, i, d }) => (
                <tr key={l.id}>
                  <td>{l.label}</td>
                  <td><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(i)} strokeWidth="2.5" /></svg></td>
                  <td>{fmt(d.mean)}{d.est ? " ~" : ""}</td>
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
