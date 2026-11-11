/**
 * Radar overview: stock as % of desired stock, one common scale (SPEC 4.1b risk).
 * Follows the hovered period from any time panel (linked view). Click a type to
 * show/hide its detail row. Below desired: ▼ marker + text + colour (V6).
 */
import { lineRadial, curveLinearClosed } from "d3";
import type { RadarValue } from "../data";
import type { BloodType } from "../types";

interface Props {
  values: RadarValue[];
  selected: ReadonlySet<BloodType>;
  onToggle: (bt: BloodType) => void;
  periodLabel: string;
}

const SIZE = 340;
const R = 108;
const RINGS = [50, 100, 150];

export function RadarOverview({ values, selected, onToggle, periodLabel }: Props) {
  const maxPct = Math.max(150, ...values.map((v) => v.pct ?? 0));
  const r = (pct: number) => (Math.min(pct, maxPct) / maxPct) * R;
  const n = values.length;
  const angle = (i: number) => (2 * Math.PI * i) / n;
  const isForecast = values.some((v) => v.isForecast);
  const poly = lineRadial<RadarValue>()
    .angle((_, i) => angle(i))
    .radius((v) => r(v.pct ?? 0))
    .curve(curveLinearClosed)(values);
  const ring = (pct: number) =>
    lineRadial<number>().angle((a) => a).radius(r(pct)).curve(curveLinearClosed)(
      Array.from({ length: 64 }, (_, i) => (2 * Math.PI * i) / 64),
    ) ?? "";

  return (
    <div className="card">
      <h2>Overview: stock as % of desired</h2>
      <p className="sub">
        {periodLabel} · {isForecast ? "forecast (demo baseline)" : "recorded"} · click a type to open its weather report
      </p>
      <svg width="100%" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Radar overview of stock as percent of desired">
        <g transform={`translate(${SIZE / 2},${SIZE / 2})`}>
          {RINGS.filter((p) => p !== 100).map((p) => (
            <g key={p}>
              <path d={ring(p)} fill="none" stroke="var(--grid)" />
              <text x={3} y={-r(p) - 2}>{p} %</text>
            </g>
          ))}
          {values.map((_, i) => {
            const a = angle(i) - Math.PI / 2;
            return <line key={i} x2={Math.cos(a) * R} y2={Math.sin(a) * R} stroke="var(--grid)" />;
          })}
          {/* desired stock = 100 % ring, dashed (V5) */}
          <path d={ring(100)} fill="none" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.3} />
          <path d={poly ?? ""} fill="var(--stock)" fillOpacity={0.12} stroke="var(--stock)" strokeWidth={2}
            filter={isForecast ? "url(#blur-line)" : undefined} />
          {values.map((v, i) => {
            const a = angle(i) - Math.PI / 2;
            const below = v.pct !== null && v.pct < 100;
            const pr = r(v.pct ?? 0);
            const lx = Math.cos(a) * (R + 30);
            const ly = Math.sin(a) * (R + 30);
            const on = selected.has(v.bloodType);
            return (
              <g key={v.bloodType} style={{ cursor: "pointer" }} onClick={() => onToggle(v.bloodType)}
                role="button" aria-pressed={on} aria-label={`${v.bloodType}: ${v.pct === null ? "no data" : `${Math.round(v.pct)} % of desired`}`}>
                {below ? (
                  <path d="M-6,-4 L6,-4 L0,6 Z" transform={`translate(${Math.cos(a) * pr},${Math.sin(a) * pr})`}
                    fill="var(--below)" stroke="var(--surface)" strokeWidth={1.5} />
                ) : (
                  <circle cx={Math.cos(a) * pr} cy={Math.sin(a) * pr} r={4} fill="var(--stock)" stroke="var(--surface)" strokeWidth={1.5} />
                )}
                <rect x={lx - 34} y={ly - 17} width={68} height={34} rx={6}
                  fill={on ? "var(--hover)" : "transparent"} stroke={on ? "var(--ink-2)" : "transparent"} />
                <text x={lx} y={ly - 3} textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 13, fontWeight: on ? 700 : 500 }}>
                  {v.bloodType}{below ? " ▼" : ""}
                </text>
                <text x={lx} y={ly + 11} textAnchor="middle" style={{ fill: below ? "var(--below)" : "var(--ink-2)" }}>
                  {v.pct === null ? "no data" : `${Math.round(v.pct)} %${v.estimated ? " ~" : ""}`}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="legend">
        <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth="1.3" /></svg>desired (100 %)</span>
        <span className="key"><svg width="12" height="10"><path d="M0,1 L12,1 L6,10 Z" fill="var(--below)" /></svg>below desired</span>
      </div>
    </div>
  );
}
