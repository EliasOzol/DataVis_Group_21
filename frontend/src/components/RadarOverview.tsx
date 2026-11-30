/**
 * Radar overview: stock as % of desired stock, one common scale (SPEC 4.1b risk).
 * Follows the hovered period from any time panel (linked view). Click a type to
 * jump to its detail row; double-click to show/hide the row (keyboard: Enter / Space).
 * Hidden types get a dashed, lighter label. Markers (4.6.24): below desired = orange ▼,
 * above desired = blue ▲, exactly at desired = black dot (shape + colour + text, V6).
 * "Usually below" (Option B, TEAM 2026-11-17): a type below desired on at least 90 % of the
 * days in the last 12 months gets a hollow ▼ when it is below (no extra label text, TEAM 2026-11-17;
 * the legend explains it).
 */
import { lineRadial, curveLinearClosed } from "d3";
import { useEffect, useRef } from "react";
import type { RadarValue } from "../data";
import type { BloodType } from "../types";

interface Props {
  values: RadarValue[];
  selected: ReadonlySet<BloodType>;
  /** double-click: show / hide the type's report */
  onToggle: (bt: BloodType) => void;
  /** single click: show the type (if hidden) and jump to its report */
  onOpen: (bt: BloodType) => void;
  periodLabel: string;
  /** card title; defaults to the per-type overview */
  title?: string;
  /** what the values are (replaces "recorded" / "forecast" in the subtitle) */
  basis?: string;
  /** largest % the scale shows; bigger values sit on the rim, their label keeps the true % */
  cap?: number;
  /** "more than enough" from this % on (D2 of docs/sketches/compat-radar-intervals.html, user 2026-11-30):
   *  the scale ends here (the edge of the chart); types above it sit on that edge with chevrons » pointing
   *  out ("goes on, not to scale"). Their label still shows the actual %. Replaces `cap`. */
  trailFrom?: number;
  /** replaces the click instructions in the subtitle (Explore: click picks the type for the charts) */
  hint?: string;
  /** types that are below desired on >= 90 % of days in the last 12 months (hollow ▼ when below) */
  usuallyBelow?: ReadonlySet<BloodType>;
  /** usual range per type as % of desired (p25–p75 of the last 12 months): shaded band (Option A sketch) */
  usualRange?: Partial<Record<BloodType, [number, number]>>;
}

/** legend hover texts: what each mark means [user, 2026-11-24] */
const TIP = {
  desired: "The stock the blood bank aims to keep of each type. The dashed ring is 100 %: a point on the ring has exactly the desired stock.",
  below: "Stock is under the desired level for this type (under 100 %). The further in from the dashed ring, the bigger the shortfall.",
  usuallyBelow: "Below desired now, but that is normal for this type: it was below desired on at least 90 % of the days in the last 12 months.",
  above: "Stock is over the desired level for this type (over 100 %).",
  at: "Stock is exactly at the desired level (rounds to 100 %).",
  plenty: "More than enough: the stock is above the edge of the chart. The chevrons mean it goes on, but the distance is not to scale; the actual % is written under the blood type.",
  usual: "The shaded band shows where each type's stock normally is: the middle 50 % of the days in the last 12 months. Outside the band = unusually high or low for that type.",
} as const;

const SIZE = 340;
const R = 108;
/** room beside the square so the horizontal labels fit inside the picture */
const PAD = 12;
const RING_STEPS = [50, 100, 150, 200, 300, 400];

/** A single click waits this long, so a double-click can cancel it (no jump before a show/hide). */
const DOUBLE_CLICK_MS = 250;

export function RadarOverview({ values, selected, onToggle, onOpen, periodLabel, title, basis, cap = Infinity, trailFrom, usuallyBelow, usualRange }: Props) {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  const click = (bt: BloodType) => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => { pending.current = null; onOpen(bt); }, DOUBLE_CLICK_MS);
  };
  const doubleClick = (bt: BloodType) => {
    if (pending.current) { clearTimeout(pending.current); pending.current = null; }
    onToggle(bt);
  };
  const trail = trailFrom !== undefined;
  /** D2: the scale ends at `trailFrom` a bit inside R, leaving room for the chevrons before the labels */
  const INNER = trail ? R * 0.84 : R;
  const maxPct = trail ? trailFrom : Math.min(cap, Math.max(150, ...values.map((v) => v.pct ?? 0)));
  const clipped = !trail && values.some((v) => (v.pct ?? 0) > maxPct);
  const anyOver = trail && values.some((v) => (v.pct ?? 0) > maxPct);
  const RINGS = RING_STEPS.filter((p) => p <= maxPct);
  const r = (pct: number) => (Math.max(0, Math.min(pct, maxPct)) / maxPct) * INNER;
  const n = values.length;
  const angle = (i: number) => (2 * Math.PI * i) / n;
  const isForecast = values.some((v) => v.isForecast);
  const usual = (v: RadarValue) => usuallyBelow?.has(v.bloodType) ?? false;
  const anyUsual = values.some((v) => usual(v) && v.pct !== null && Math.round(v.pct) < 100);
  const poly = lineRadial<RadarValue>()
    .angle((_, i) => angle(i))
    .radius((v) => r(v.pct ?? 0))
    .curve(curveLinearClosed)(values);
  const ring = (pct: number) =>
    lineRadial<number>().angle((a) => a).radius(r(pct)).curve(curveLinearClosed)(
      Array.from({ length: 64 }, (_, i) => (2 * Math.PI * i) / 64),
    ) ?? "";
  /** usual band: a closed ribbon between the p25 and p75 polygons (even-odd fill); only when every type has a range */
  const usualOf = (v: RadarValue) => usualRange?.[v.bloodType];
  const band = values.length > 0 && values.every((v) => usualOf(v)) ? (() => {
    const pt = (i: number, pct: number) => {
      const a = angle(i) - Math.PI / 2;
      return `${(Math.cos(a) * r(pct)).toFixed(1)},${(Math.sin(a) * r(pct)).toFixed(1)}`;
    };
    const outer = values.map((v, i) => `${i ? "L" : "M"}${pt(i, usualOf(v)![1])}`).join("");
    const inner = values.map((v, i) => `${i ? "L" : "M"}${pt(i, usualOf(v)![0])}`).join("");
    return `${outer}Z${inner}Z`;
  })() : null;

  return (
    <div className="card">
      <h2>{title ?? "Overview: stock as % of desired"}</h2>
      <p className="sub">
        {periodLabel} · {basis ?? (isForecast ? "forecast" : "recorded")}
        {clipped ? ` · scale stops at ${maxPct} %` : ""}
        {anyOver ? ` · over ${maxPct} % = more than enough (not to scale)` : ""}
      </p>
      {/* side padding so the left / right labels are not cut off [TEAM, 2026-11-16] */}
      <svg width="100%" viewBox={`${-PAD} 0 ${SIZE + 2 * PAD} ${SIZE}`} role="img" aria-label="Radar overview of stock as percent of desired">
        <g transform={`translate(${SIZE / 2},${SIZE / 2})`}>
          {RINGS.filter((p) => p !== 100).map((p) => {
            /** D2: the last ring is the edge of the chart, drawn stronger */
            const edge = trail && p === maxPct;
            return (
              <g key={p}>
                <path d={ring(p)} fill="none" stroke={edge ? "var(--ink-2)" : "var(--grid)"} strokeWidth={edge ? 1.4 : 1} />
                <text x={3} y={-r(p) - 2} style={edge ? { fill: "var(--ink-2)", fontWeight: 600 } : undefined}>{p} %</text>
              </g>
            );
          })}
          {values.map((_, i) => {
            const a = angle(i) - Math.PI / 2;
            return <line key={i} x2={Math.cos(a) * INNER} y2={Math.sin(a) * INNER} stroke="var(--grid)" />;
          })}
          {band && <path d={band} fill="var(--usual)" fillRule="evenodd" stroke="none" />}
          {/* desired stock = 100 % ring, dashed (V5) */}
          <path d={ring(100)} fill="none" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.3} />
          <path d={poly ?? ""} fill="var(--stock)" fillOpacity={0.12} stroke="var(--stock)" strokeWidth={2}
            filter={isForecast ? "url(#blur-line)" : undefined} />
          {values.map((v, i) => {
            const a = angle(i) - Math.PI / 2;
            // rounded like the label: exactly 100 % = at desired (black dot) [TEAM, 2026-11-16]
            const atDesired = v.pct !== null && Math.round(v.pct) === 100;
            const below = v.pct !== null && !atDesired && v.pct < 100;
            /** below now, and below on most days anyway: hollow ▼, muted label (Option B) */
            const usualBelow = below && usual(v);
            /** D2: above the edge of the chart (more than enough); the label keeps the actual % [user, 2026-11-30] */
            const over = trail && v.pct !== null && v.pct > maxPct;
            const pr = r(v.pct ?? 0);
            const lx = Math.cos(a) * (R + 30);
            const ly = Math.sin(a) * (R + 30);
            const on = selected.has(v.bloodType);
            const ur = usualOf(v);
            const usualText = ur ? `, usual ${Math.round(ur[0])}–${Math.round(ur[1])} %` : "";
            const pctText = v.pct === null ? "no data" : `${Math.round(v.pct)} % of desired${usualText}${usualBelow ? ", usually below desired" : ""}`;
            const tx = lx;
            return (
              <g key={v.bloodType}>
                <g className="radar-btn" style={{ cursor: "pointer", userSelect: "none" }}
                  onClick={() => click(v.bloodType)} onDoubleClick={() => doubleClick(v.bloodType)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onOpen(v.bloodType);
                    if (e.key === " ") { e.preventDefault(); onToggle(v.bloodType); }
                  }}
                  tabIndex={0} role="button" aria-pressed={on}
                  aria-label={`${v.bloodType}: ${pctText}. ${on ? "Shown" : "Hidden"}. Click to open its weather report, double-click to ${on ? "hide" : "show"} it`}>
                  <title>{`${ur ? `${v.bloodType} usual range: ${Math.round(ur[0])}–${Math.round(ur[1])} % of desired\n` : ""}Click: open ${v.bloodType} · double-click: ${on ? "hide" : "show"} ${v.bloodType}`}</title>
                  {atDesired && (
                    <circle cx={Math.cos(a) * pr} cy={Math.sin(a) * pr} r={4.5} fill="var(--stock)" stroke="var(--surface)" strokeWidth={1.5} />
                  )}
                  {v.pct !== null && !atDesired && (
                    <path d={below ? "M-6,-4 L6,-4 L0,6 Z" : "M-6,4 L6,4 L0,-6 Z"}
                      transform={`translate(${Math.cos(a) * pr},${Math.sin(a) * pr})`}
                      fill={usualBelow ? "var(--surface)" : below ? "var(--below)" : "var(--above)"}
                      fillOpacity={over ? 0.55 : 1}
                      stroke={usualBelow ? "var(--below)" : "var(--surface)"} strokeWidth={1.5} />
                  )}
                  {/* D2: more than enough = chevrons pointing out past the edge, the outer one fainter
                      (same for every such type: not to scale) */}
                  {over && [0, 1].map((k) => {
                    const rr = INNER + 7 + k * 8;
                    return (
                      <path key={k} d="M-3,-5 L3,0 L-3,5" fill="none" stroke="var(--above)" strokeWidth={2}
                        strokeLinecap="round" strokeLinejoin="round" strokeOpacity={k ? 0.35 : 0.8}
                        transform={`translate(${Math.cos(a) * rr},${Math.sin(a) * rr}) rotate(${(a * 180) / Math.PI})`} />
                    );
                  })}
                  <rect x={lx - 38} y={ly - 17} width={76} height={34} rx={6}
                    fill={on ? "var(--hover)" : "transparent"} stroke={on ? "var(--ink-2)" : "var(--grid)"}
                    strokeDasharray={on ? undefined : "2 2"} />
                  <text x={tx} y={ly - 3} textAnchor="middle"
                    style={{ fill: on ? "var(--ink)" : "var(--muted)", fontSize: 13, fontWeight: on ? 700 : 500 }}>
                    {v.bloodType}
                  </text>
                  <text x={tx} y={ly + 11} textAnchor="middle" style={{ fill: below && !usualBelow ? "var(--below)" : "var(--ink-2)" }}>
                    {v.pct === null ? "no data" : `${Math.round(v.pct)} %${v.estimated ? " ~" : ""}`}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      {/* legend in two aligned columns: 3 left, 2 right; icons in a fixed-width slot (TEAM, 2026-11-17) */}
      <div className="legend radar-legend">
        <div>
          <span className="key" tabIndex={0} data-tip={TIP.desired}><span className="ico"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth="1.3" /></svg></span>desired (100 %)</span>
          <span className="key" tabIndex={0} data-tip={TIP.below}><span className="ico"><svg width="12" height="10"><path d="M0,1 L12,1 L6,10 Z" fill="var(--below)" /></svg></span>below desired</span>
          {anyUsual && (
            <span className="key" tabIndex={0} data-tip={TIP.usuallyBelow}>
              <span className="ico"><svg width="12" height="10"><path d="M1,1.5 L11,1.5 L6,9 Z" fill="none" stroke="var(--below)" strokeWidth="1.5" /></svg></span>usually below</span>
          )}
        </div>
        <div>
          <span className="key" tabIndex={0} data-tip={TIP.above}><span className="ico"><svg width="12" height="10"><path d="M0,9 L12,9 L6,0 Z" fill="var(--above)" /></svg></span>above desired</span>
          <span className="key" tabIndex={0} data-tip={TIP.at}><span className="ico"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--stock)" /></svg></span>at desired</span>
          {band && (
            <span className="key" tabIndex={0} data-tip={TIP.usual}>
              <span className="ico"><svg width="22" height="10"><rect width="22" height="10" fill="var(--usual)" /></svg></span>usual range</span>
          )}
          {anyOver && (
            <span className="key" tabIndex={0} data-tip={TIP.plenty}>
              <span className="ico"><svg width="22" height="10"><path d="M5,1 L10,5 L5,9" fill="none" stroke="var(--above)" strokeWidth="2" strokeOpacity={0.8} strokeLinecap="round" strokeLinejoin="round" /><path d="M13,1 L18,5 L13,9" fill="none" stroke="var(--above)" strokeWidth="2" strokeOpacity={0.35} strokeLinecap="round" strokeLinejoin="round" /></svg></span>more than enough</span>
          )}
        </div>
      </div>
    </div>
  );
}
