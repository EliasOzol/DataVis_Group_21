/**
 * Front page [user, 2026-12-07, from their sketch]: the page the report opens on. "Today's numbers" with the
 * data date, a table of the stock per blood type on the left and a bar chart on the right: one bar per type,
 * with a dashed line across it at that type's desired stock (dashes = desired, as everywhere else, V5).
 * The date is the latest data date, not today: the data only runs to that day.
 */
import { scaleBand, scaleLinear, utcFormat } from "d3";
import { useLayoutEffect, useRef, useState } from "react";
import { btColor, TEXTURED } from "../compatibility";
import type { BloodType } from "../types";

export interface FrontRow {
  bloodType: BloodType;
  /** latest recorded stock (free, or free + quarantine), null = no value */
  stock: number | null;
  desired: number;
}

const DATE_FMT = utcFormat("%A %d-%m-%Y");
const M = { t: 16, r: 12, b: 38, l: 68 }; // l 68 + "Units" at x 20: clear of the box edge [user, 2026-12-07]

export function FrontPage({ rows, date, inclQuarantine }: {
  rows: FrontRow[]; date: Date; inclQuarantine: boolean;
}) {
  /** hovered blood type, from the chart (with the pointer, for the tip) or from the table (no tip): either one
   *  highlights the type in both [user, 2026-12-07] */
  const [hover, setHover] = useState<{ row: FrontRow; at?: { x: number; y: number } } | null>(null);
  const isOn = (bt: BloodType) => hover?.row.bloodType === bt;
  // the chart fills its box, which fills the page height [user, 2026-12-07]: drawn at the box's
  // real pixel size, so the text stays its normal size instead of scaling with the chart
  const plotRef = useRef<HTMLDivElement>(null);
  const [{ W, H }, setSize] = useState({ W: 760, H: 400 });
  useLayoutEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ W: Math.max(320, Math.floor(r.width)), H: Math.max(240, Math.floor(r.height)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const x = scaleBand<BloodType>().domain(rows.map((r) => r.bloodType)).range([M.l, W - M.r]).padding(0.35);
  const top = Math.max(1, ...rows.map((r) => Math.max(r.stock ?? 0, r.desired)));
  const y = scaleLinear().domain([0, top * 1.08]).range([H - M.b, M.t]).nice();
  const bw = x.bandwidth();
  const stockWord = inclQuarantine ? "Stock + quarantine" : "Stock";

  return (
    // [user, 2026-12-07, per their drawing]: heading + date centred above; the table and the bar chart
    // in two separate boxes, the table box only as big as the table; the table gridded like Excel
    <div className="front">
      <div className="front-head">
        <h2>Today's numbers</h2>
        {/* date as big as the heading, no "latest data" [user, 2026-12-07] */}
        <span className="front-date">{DATE_FMT(date)}</span>
      </div>
      <div className="front-body">
        <div className="card front-tablebox">
          <h3>Blood types</h3>
          <table className="front-table">
            <thead><tr><th>Type</th><th>{stockWord}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.bloodType} className={isOn(r.bloodType) ? "on" : undefined}
                  onPointerEnter={() => setHover({ row: r })} onPointerLeave={() => setHover(null)}>
                  {/* under desired: the number in the "below desired" colour of the overview [user, 2026-12-07] */}
                  <td>{r.bloodType}</td>
                  <td className={r.stock !== null && r.stock < r.desired ? "under" : undefined}
                    title={r.stock !== null && r.stock < r.desired ? `Below desired (${r.desired})` : undefined}>{r.stock ?? "–"}</td>
                </tr>
              ))}
              {/* total of all types [user, 2026-12-07]; in the body so it gets the same row height */}
              <tr className="total"><td>Total stock</td><td>{rows.reduce((s, r) => s + (r.stock ?? 0), 0)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="card front-chart" onPointerLeave={() => setHover(null)}>
          <div className="front-plot" ref={plotRef}>
          <svg width={W} height={H} role="img" aria-label="Stock per blood type, with the desired stock of each type">
            {/* about one gridline per 60 px, so a taller chart gets finer steps to read values off */}
            {y.ticks(Math.max(4, Math.round(H / 60))).map((t) => (
              <g key={t}>
                <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
                <text x={M.l - 6} y={y(t) + 4} textAnchor="end">{t}</text>
              </g>
            ))}
            <line x1={M.l} x2={W - M.r} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
            {/* the axis is in units (numbers, not %) [user, 2026-12-07] */}
            <text transform={`translate(20,${(M.t + H - M.b) / 2}) rotate(-90)`} textAnchor="middle" style={{ fill: "var(--ink-2)" }}>Units</text>
            {rows.map((r) => {
              const bx = x(r.bloodType)!;
              const on = isOn(r.bloodType);
              return (
                <g key={r.bloodType}
                  onPointerMove={(e) => {
                    // relative to the chart box (the tip is placed in it, past its padding)
                    const box = (e.currentTarget.closest(".front-chart") as HTMLElement).getBoundingClientRect();
                    setHover({ row: r, at: { x: e.clientX - box.left, y: e.clientY - box.top } });
                  }}>
                  {/* hit area: the whole column, bigger than the bar */}
                  <rect x={bx - (x.step() - bw) / 2} width={x.step()} y={M.t} height={H - M.b - M.t}
                    fill={on ? "var(--hover)" : "transparent"} />
                  {/* square top: the top edge is the value [as the other bars, user 2026-11-23].
                      Colour (+ texture) per blood type as on the Compatibility page [user, 2026-12-07] */}
                  {r.stock !== null && (<>
                    <rect x={bx} width={bw} y={y(r.stock)} height={y(0) - y(r.stock)} fill={btColor(r.bloodType)} />
                    {TEXTURED.has(r.bloodType) && (
                      <rect x={bx} width={bw} y={y(r.stock)} height={y(0) - y(r.stock)} fill="url(#texture)" />
                    )}
                  </>)}
                  {/* desired stock: dashed line across the bar, a little wider so it shows over and beside it */}
                  <line x1={bx - 6} x2={bx + bw + 6} y1={y(r.desired)} y2={y(r.desired)}
                    stroke="var(--surface)" strokeWidth={4} />
                  <line x1={bx - 6} x2={bx + bw + 6} y1={y(r.desired)} y2={y(r.desired)}
                    stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.6} />
                  <text x={bx + bw / 2} y={H - M.b + 20} textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 16, fontWeight: 600 }}>{r.bloodType}</text>
                </g>
              );
            })}
          </svg>
          </div>
          {hover?.at && (
            <div className="tip" style={{ left: hover.at.x + 14, top: hover.at.y - 10 }}>
              <div className="tip-h">{hover.row.bloodType}</div>
              <dl>
                <dt>{stockWord}</dt><dd>{hover.row.stock ?? "–"}</dd>
                {/* numbers only, no % [user, 2026-12-07] */}
                <dt>Desired</dt><dd>{hover.row.desired}</dd>
              </dl>
            </div>
          )}
          <div className="legend">
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth="1.6" /></svg>desired stock</span>
          </div>
        </div>
      </div>
    </div>
  );
}
