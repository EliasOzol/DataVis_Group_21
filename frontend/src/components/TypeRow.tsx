/** One blood type's "weather report": stock panel + usage/donations panel. */
import { area, line, max, scaleLinear, type ScaleTime } from "d3";
import { inRange, periodEnd } from "../data";
import type { BloodType, FlowMode, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";
import { TimePanel } from "./TimePanel";
import { YAxis } from "./YAxis";

interface Props {
  bloodType: BloodType;
  desired: number;
  recorded: TypePeriod[];
  forecast: ForecastPeriod[];
  width: number;
  window: TimeRange;
  granularity: Granularity;
  flowMode: FlowMode;
  asOf: Date;
  hovered: Date | null;
  brush: TimeRange | null;
  onHover: (d: Date | null) => void;
  onBrush: (r: TimeRange | null) => void;
}

const mid = (x: ScaleTime<number, number>, start: Date, g: Granularity) =>
  (x(start) + x(periodEnd(start, g))) / 2;

export function TypeRow(p: Props) {
  const rec = p.recorded.filter((r) => inRange(r.start, p.window));
  const fc = p.forecast.filter((r) => inRange(r.start, p.window));
  const last = rec.filter((r) => r.stock !== null).at(-1);
  const hoverRec = p.hovered ? rec.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const hoverFc = p.hovered ? fc.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const below = last?.stock != null && last.stock < p.desired;
  const shared = {
    width: p.width, window: p.window, granularity: p.granularity, asOf: p.asOf,
    hovered: p.hovered, brush: p.brush, onHover: p.onHover, onBrush: p.onBrush,
  };

  const stockMax = max([p.desired, ...rec.map((r) => r.stock ?? 0), ...fc.map((f) => f.hi)]) ?? 1;
  const flowMax = max(rec.flatMap((r) => [r.usage, r.donations])) ?? 1;

  let readout = `Stock ${last?.stock ?? "–"} · desired ${p.desired}`;
  if (hoverFc && !hoverRec) readout = `Forecast ${Math.round(hoverFc.mid)} (${Math.round(hoverFc.lo)}–${Math.round(hoverFc.hi)}) · desired ${p.desired}`;
  else if (hoverRec)
    readout = `Stock ${hoverRec.stock ?? "–"} · used ${hoverRec.usage} · donated ${hoverRec.donations}${hoverRec.estimated ? " · ~ includes est. <5" : ""}`;

  return (
    <div className="card">
      <div className="rowhead">
        <span>
          <span className="bt">{p.bloodType}</span>{" "}
          {below && <span className="below-tag">▼ below desired</span>}
        </span>
        <span className="readout">{readout}</span>
      </div>

      <TimePanel {...shared} height={130} label={`${p.bloodType} stock`} showAxis={false}>
        {(x, h) => {
          const y = scaleLinear().domain([0, stockMax * 1.08]).range([h, 0]).nice();
          const recLine = line<TypePeriod>()
            .defined((d) => d.stock !== null)
            .x((d) => mid(x, d.start, p.granularity))
            .y((d) => y(d.stock ?? 0));
          // Forecast starts from the last recorded point so the two connect.
          const fcPts = last
            ? [{ start: last.start, mid: last.stock ?? 0, lo: last.stock ?? 0, hi: last.stock ?? 0 }, ...fc]
            : fc;
          const fx = (d: { start: Date }) => mid(x, d.start, p.granularity);
          const band = area<(typeof fcPts)[number]>().x(fx).y0((d) => y(d.lo)).y1((d) => y(d.hi));
          const fcLine = line<(typeof fcPts)[number]>().x(fx).y((d) => y(d.mid));
          const yDes = y(p.desired);
          const x1 = x.range()[1] ?? 0;
          return (
            <>
              <YAxis y={y} width={x.range()[1] ?? 0} />
              {/* desired stock: crisp dashed line, only use of dashes (V5) */}
              <line x1={0} x2={x1} y1={yDes} y2={yDes} stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.2} />
              <text x={x1 + 4} y={yDes + 4}>desired</text>
              {/* forecast: blurred band + blurred line, never solid (V3) */}
              <path d={band(fcPts) ?? ""} fill="var(--stock)" opacity={0.18} filter="url(#blur-soft)" />
              <path d={fcLine(fcPts) ?? ""} fill="none" stroke="var(--stock)" strokeWidth={2} opacity={0.75}
                filter="url(#blur-line)" />
              {fc.length > 0 && (() => {
                const fy = y(fc.at(-1)!.mid);
                const ly = Math.abs(fy - yDes) < 14 ? (fy < yDes ? yDes - 14 : yDes + 16) : fy + 4;
                return <text x={x1 + 4} y={ly}>forecast</text>;
              })()}
              <path d={recLine(rec) ?? ""} fill="none" stroke="var(--stock)" strokeWidth={2} />
              {last && last.stock !== null && (
                <circle cx={mid(x, last.start, p.granularity)} cy={y(last.stock)} r={3.5} fill="var(--stock)"
                  stroke="var(--surface)" strokeWidth={2} />
              )}
            </>
          );
        }}
      </TimePanel>

      <TimePanel {...shared} height={96} label={`${p.bloodType} usage and donations`}>
        {(x, h) => {
          const y = scaleLinear().domain([0, flowMax * 1.1]).range([h, 0]).nice();
          const bw = Math.max(1, (x(periodEnd(rec[0]?.start ?? p.window[0], p.granularity)) - x(rec[0]?.start ?? p.window[0])));
          const barW = Math.max(1, (bw - 2) / 2 - 1);
          if (p.flowMode === "line") {
            const mk = (k: "usage" | "donations") =>
              line<TypePeriod>().x((d) => mid(x, d.start, p.granularity)).y((d) => y(d[k]))(rec) ?? "";
            return (
              <>
                <YAxis y={y} ticks={3} width={x.range()[1] ?? 0} />
                <path d={mk("usage")} fill="none" stroke="var(--usage)" strokeWidth={2} />
                <path d={mk("donations")} fill="none" stroke="var(--donations)" strokeWidth={2} />
              </>
            );
          }
          return (
            <>
              <YAxis y={y} ticks={3} width={x.range()[1] ?? 0} />
              {rec.map((r) => {
                const x0 = x(r.start) + 1;
                return (
                  <g key={r.start.getTime()}>
                    <rect x={x0} width={barW} y={y(r.usage)} height={h - y(r.usage)} fill="var(--usage)" rx={Math.min(2, barW / 2)} />
                    <rect x={x0 + barW + 2} width={barW} y={y(r.donations)} height={h - y(r.donations)} fill="var(--donations)" rx={Math.min(2, barW / 2)} />
                  </g>
                );
              })}
            </>
          );
        }}
      </TimePanel>
    </div>
  );
}
