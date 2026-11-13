/**
 * Circular line chart for one variable (SPEC 4.6.3 / 4.6.4), like Ed Hawkins'
 * climate spiral: the cycle goes round the circle (Jan at the top, clockwise).
 * Year / season: one line per year, colour = year on a light -> dark ramp (newest
 * darkest) plus a direct year label (V6). The years run on into each other
 * (Dec -> next Jan, autumn -> next winter), so the lines form one spiral.
 * Week: the typical day (median) as a closed loop, with a flat ring for the
 * middle 50 % of days (not blurred: blur is reserved for forecast, V5).
 * Radius starts at 0 (V1; 4.6.3 design risk); exact numbers in the tooltip.
 */
import { areaRadial, curveLinearClosed, lineRadial, max, scaleLinear } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSITIONS, type Cycle, type WeekPoint, type YearLine, type YearPoint } from "../cycles";

const SEASON_MONTHS = ["Dec–Feb", "Mar–May", "Jun–Aug", "Sep–Nov"];
/** ramp slots, oldest -> newest; a chart with n years uses the last n */
const YEAR_SLOTS = 4;

interface Props {
  title: string;
  /** value unit, e.g. "units per day" */
  unit: string;
  cycle: Cycle;
  lines: YearLine[];
  week: WeekPoint[];
  /** small switch shown in the chart header */
  controls?: ReactNode;
  note?: string;
  /** "%" values get one decimal */
  percent?: boolean;
  /** a level (stock), not a count per day: wording only */
  level?: boolean;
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

function yearColor(i: number, n: number): string {
  return `var(--yr-${YEAR_SLOTS - n + i})`;
}

/** push labels apart vertically so they do not overlap */
function spread<T extends { y: number }>(items: T[], gap = 12): T[] {
  const s = [...items].sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i]!.y - s[i - 1]!.y < gap) s[i]!.y = s[i - 1]!.y + gap;
  return s;
}

/** Each year's line as runs of consecutive positions. The first run is joined to
 *  the end of the previous year when that year ended on the last position
 *  (Dec -> Jan), so the years form one continuous spiral. */
function spiralRuns(lines: YearLine[], n: number): { year: number; run: YearPoint[] }[] {
  const out: { year: number; run: YearPoint[] }[] = [];
  lines.forEach((l, k) => {
    const runs: YearPoint[][] = [];
    for (const d of l.points) {
      const cur = runs.at(-1);
      if (cur && cur.at(-1)!.pos === d.pos - 1) cur.push(d);
      else runs.push([d]);
    }
    const prevLast = lines[k - 1]?.points.at(-1);
    const first = runs[0];
    if (prevLast && first && prevLast.pos === n - 1 && first[0]!.pos === 0 && lines[k - 1]!.year === l.year - 1) {
      first.unshift(prevLast);
    }
    for (const run of runs) out.push({ year: l.year, run });
  });
  return out;
}

export function CycleChart(p: Props) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<{ pos: number; x: number; y: number } | null>(null);
  const labels = POSITIONS[p.cycle];
  const n = labels.length;
  const isWeek = p.cycle === "week";
  const yMax = (isWeek ? max(p.week, (d) => d.q3) : max(p.lines.flatMap((l) => l.points), (d) => d.mean)) ?? 1;
  const fmt = (v: number) => (p.percent ? `${v.toFixed(1)} %` : v >= 10 ? Math.round(v).toLocaleString("en") : v.toFixed(1));
  const years = p.lines.map((l) => l.year);
  const colorOf = (year: number) => yearColor(years.indexOf(year), years.length);
  const empty = isWeek ? p.week.length === 0 : p.lines.length === 0;

  // geometry
  const S = Math.min(width, 380);
  const R = S / 2 - 34;
  const c = { x: width / 2, y: S / 2 };
  const r = scaleLinear().domain([0, yMax * 1.05]).nice(3).range([0, R]);
  const ang = (pos: number) => (pos / n) * 2 * Math.PI; // 0 = top, clockwise
  const pt = (pos: number, v: number) => ({ x: Math.sin(ang(pos)) * r(v), y: -Math.cos(ang(pos)) * r(v) });
  const sector = (2 * Math.PI) / n;
  const weekPath = lineRadial<WeekPoint>().angle((d) => ang(d.pos)).radius((d) => r(d.median));
  const yearPath = lineRadial<YearPoint>().angle((d) => ang(d.pos)).radius((d) => r(d.mean));
  const endLabels = spread(p.lines.flatMap((l) => {
    const last = l.points.at(-1);
    if (!last) return [];
    const q = pt(last.pos, last.mean);
    return [{ year: l.year, x: q.x, y: q.y }];
  }));

  const tip = hover && (() => {
    const head = `${labels[hover.pos]}${p.cycle === "season" ? ` (${SEASON_MONTHS[hover.pos]})` : ""}`;
    if (isWeek) {
      const w = p.week.find((d) => d.pos === hover.pos);
      return (
        <>
          <div className="tip-h">{head}</div>
          {w ? (
            <>
              <div>typical day (median) <b>{fmt(w.median)}{w.est ? "~" : ""}</b></div>
              <div>middle 50 % of days {fmt(w.q1)}–{fmt(w.q3)}</div>
              <div className="muted">{w.n} days</div>
            </>
          ) : <div className="muted">no data</div>}
        </>
      );
    }
    return (
      <>
        <div className="tip-h">{head} · {p.level ? "average level" : "average per day"}</div>
        {p.lines.map((l) => {
          const q = l.points.find((d) => d.pos === hover.pos);
          return (
            <div key={l.year} className="tip-row">
              <svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={colorOf(l.year)} strokeWidth="2.5" /></svg>
              {l.year}: {q ? <><b>{fmt(q.mean)}{q.est ? "~" : ""}</b> <span className="muted">({q.n} d)</span></> : <span className="muted">no data</span>}
            </div>
          );
        })}
      </>
    );
  })();

  return (
    <div className="card cyclechart">
      <div className="rowhead">
        <h2>{p.title}</h2>
        {p.controls}
      </div>
      <div className="sub">{isWeek ? "typical day per weekday" : `${p.level ? "average level" : "average per day"}, one line per year`} · {p.unit}</div>
      <div ref={ref} className="cycleplot" onPointerLeave={() => setHover(null)}>
        {empty ? <div className="muted" style={{ padding: 24 }}>Not enough data.</div> : (
          <svg width={width} height={S} role="img" aria-label={p.title} style={{ display: "block" }}>
            <g transform={`translate(${c.x},${c.y})`}>
              {r.ticks(3).filter((t) => t > 0).map((t) => (
                <g key={t}>
                  <circle r={r(t)} fill="none" stroke="var(--grid)" />
                  <text x={3} y={-r(t) - 2} style={{ fontSize: 10 }}>{p.percent ? `${t} %` : t.toLocaleString("en")}</text>
                </g>
              ))}
              {labels.map((l, i) => {
                const a = ang(i);
                return (
                  <g key={l}>
                    <line x2={Math.sin(a) * R} y2={-Math.cos(a) * R} stroke="var(--grid)" />
                    <text x={Math.sin(a) * (R + 16)} y={-Math.cos(a) * (R + 16)} dy="0.32em" textAnchor="middle">{l}</text>
                  </g>
                );
              })}
              {hover && (
                <path fill="var(--hover)" d={`M0,0 L${Math.sin(ang(hover.pos) - sector / 2) * R},${-Math.cos(ang(hover.pos) - sector / 2) * R}
                  A${R},${R} 0 0 1 ${Math.sin(ang(hover.pos) + sector / 2) * R},${-Math.cos(ang(hover.pos) + sector / 2) * R} Z`} />
              )}
              {isWeek ? (
                <>
                  <path d={areaRadial<WeekPoint>().angle((d) => ang(d.pos)).innerRadius((d) => r(d.q1)).outerRadius((d) => r(d.q3))
                    .curve(curveLinearClosed)(p.week) ?? ""} fill="var(--band)" />
                  <path d={(p.week.length === n ? weekPath.curve(curveLinearClosed) : weekPath)(p.week) ?? ""}
                    fill="none" stroke="var(--stock)" strokeWidth={2} />
                  {p.week.map((d) => { const q = pt(d.pos, d.median); return <circle key={d.pos} cx={q.x} cy={q.y} r={4} fill="var(--stock)" stroke="var(--surface)" strokeWidth={2} />; })}
                </>
              ) : (
                <>
                  {/* oldest first, so the newest year is drawn on top */}
                  {spiralRuns(p.lines, n).map(({ year, run }, i) => (
                    <path key={i} d={yearPath(run) ?? ""} fill="none" stroke={colorOf(year)} strokeWidth={2} />
                  ))}
                  {p.lines.map((l) => l.points.map((d) => {
                    const q = pt(d.pos, d.mean);
                    return <circle key={`${l.year}-${d.pos}`} cx={q.x} cy={q.y} r={4} fill={colorOf(l.year)} stroke="var(--surface)" strokeWidth={2} />;
                  }))}
                </>
              )}
              {endLabels.map((e) => (
                <text key={e.year} x={e.x + 7} y={e.y} dy="0.32em" style={{ fill: "var(--ink-2)" }}
                  stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{e.year}</text>
              ))}
              <circle r={R + 26} fill="transparent"
                onPointerMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement ?? e.currentTarget).getBoundingClientRect();
                  const px = e.clientX - box.left, py = e.clientY - box.top;
                  let a = Math.atan2(px - c.x, -(py - c.y));
                  if (a < 0) a += 2 * Math.PI;
                  setHover({ pos: Math.round(a / sector) % n, x: px, y: py });
                }} />
            </g>
          </svg>
        )}
        {hover && tip && (
          <div className="tip" style={{
            left: hover.x > width - 190 ? hover.x - 14 : hover.x + 14, top: Math.max(0, hover.y - 10),
            transform: hover.x > width - 190 ? "translateX(-100%)" : undefined,
          }}>{tip}</div>
        )}
      </div>
      <div className="legend" style={{ marginTop: 4 }}>
        {isWeek ? (
          <>
            <span className="key"><svg width="18" height="8"><line x1="0" x2="18" y1="4" y2="4" stroke="var(--stock)" strokeWidth="2" /></svg>typical day (median)</span>
            <span className="key"><svg width="14" height="10"><rect width="14" height="10" fill="var(--band)" /></svg>middle 50 % of days</span>
          </>
        ) : (
          <>
            {years.map((y) => (
              <span key={y} className="key"><svg width="18" height="8"><line x1="0" x2="18" y1="4" y2="4" stroke={colorOf(y)} strokeWidth="2.5" /></svg>{y}</span>
            ))}
            {p.cycle === "season" && <span className="key">winter = Dec of the year before + Jan–Feb</span>}
          </>
        )}
      </div>
      {p.note && <p className="sub" style={{ margin: "4px 0 0" }}>{p.note}</p>}
    </div>
  );
}
