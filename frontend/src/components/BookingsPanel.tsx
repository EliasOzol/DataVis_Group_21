/**
 * Bookings, all blood types together (Booking.csv has no blood type, SPEC 3.1).
 * Past: REAL history, grouped bars per period: booked | cancelled [TEAM].
 * Future: DEMO bookings, blurred (V3/V5); cancelled shown as a blurred range,
 * never one exact number (V4).
 */
import { max, scaleLinear } from "d3";
import { groupedBars, inRange, periodEnd } from "../data";
import type { BookingHistoryPeriod, BookingPeriod, Granularity, TimeRange } from "../types";
import { TimePanel } from "./TimePanel";
import { YAxis } from "./YAxis";
import { ZoomBar, type ZoomProps } from "./ZoomBar";

interface Props extends ZoomProps {
  history: BookingHistoryPeriod[];
  demo: BookingPeriod[];
  width: number;
  window: TimeRange;
  granularity: Granularity;
  asOf: Date;
  hovered: Date | null;
  brush: TimeRange | null;
  onHover: (d: Date | null) => void;
  onBrush: (r: TimeRange | null) => void;
}

export function BookingsPanel(p: Props) {
  const hist = p.history.filter((d) => inRange(d.start, p.window));
  const demo = p.demo.filter((d) => inRange(d.start, p.window));
  const yMax = max([...hist.map((d) => d.booked), ...demo.map((b) => b.booked)]) ?? 1;
  const hk = p.hovered?.getTime();
  const hh = hk === undefined ? undefined : hist.find((b) => b.start.getTime() === hk);
  const hd = hk === undefined ? undefined : demo.find((b) => b.start.getTime() === hk);

  let readout = "Hover a period for numbers";
  if (hh) {
    const pct = hh.booked > 0 ? Math.round((100 * hh.cancelled) / hh.booked) : 0;
    readout = `Booked ${hh.booked} · cancelled ${hh.cancelled} (${pct} %)${hh.estimated ? " · ~ includes est. <5" : ""}`;
  } else if (hd) {
    readout = `DEMO: booked ${hd.booked} · expected cancelled ${Math.round(hd.booked - hd.hi)}–${Math.round(hd.booked - hd.lo)}`;
  }

  return (
    <div className="card">
      <div className="rowhead">
        <h2>Bookings, all blood types</h2>
        <span className="readout">{readout}</span>
      </div>
      <div className="legend">
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--booked)" /></svg>booked</span>
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--cancelled)" /></svg>cancelled (Aflyst + Sent aflyst + Udeblevet, unconfirmed)</span>
        <span className="key"><svg width="14" height="14"><rect x="1" y="1" width="12" height="12" rx="2" fill="var(--booked)" opacity="0.4" filter="url(#blur-soft)" /></svg>future: demo data, blurred</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />
      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush} height={170} label="Bookings and cancellations, all blood types">
        {(x, h) => {
          const x1 = x.range()[1] ?? 0;
          const y = scaleLinear().domain([0, yMax * 1.08]).range([h, 0]).nice();
          return (
            <>
              <YAxis y={y} width={x1} />
              {hist.map((d) => {
                const [b, c] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 2);
                if (!b || !c) return null;
                const rx = Math.min(2, b.w / 2);
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(d.booked)} height={h - y(d.booked)} fill="var(--booked)" rx={rx} />
                    <rect x={c.x} width={c.w} y={y(d.cancelled)} height={h - y(d.cancelled)} fill="var(--cancelled)" rx={rx} />
                  </g>
                );
              })}
              {demo.map((d) => {
                const [b, c] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 2);
                if (!b || !c) return null;
                const cLo = d.booked - d.hi;
                const cHi = d.booked - d.lo;
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(d.booked)} height={h - y(d.booked)} fill="var(--booked)" opacity={0.4} filter="url(#blur-soft)" />
                    <rect x={c.x} width={c.w} y={y(cHi)} height={Math.max(2, y(cLo) - y(cHi))} fill="var(--cancelled)" opacity={0.55} filter="url(#blur-soft)" />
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
