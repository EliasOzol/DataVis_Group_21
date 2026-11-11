/**
 * Donations, all blood types together: recorded (past) + expected from DEMO
 * bookings (future) with a blurred uncertainty band (SPEC V4). Bookings have no
 * blood type (SPEC 3.1), so this panel is not split by type.
 */
import { max, scaleLinear } from "d3";
import { inRange, periodEnd } from "../data";
import type { BookingPeriod, DonationTotalPeriod, Granularity, TimeRange } from "../types";
import { TimePanel } from "./TimePanel";
import { YAxis } from "./YAxis";

interface Props {
  donations: DonationTotalPeriod[];
  bookings: BookingPeriod[];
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
  const don = p.donations.filter((d) => inRange(d.start, p.window));
  const bk = p.bookings.filter((d) => inRange(d.start, p.window));
  const yMax = max([...don.map((d) => d.donations), ...bk.map((b) => b.booked)]) ?? 1;
  const hb = p.hovered ? bk.find((b) => b.start.getTime() === p.hovered!.getTime()) : undefined;
  const hd = p.hovered ? don.find((b) => b.start.getTime() === p.hovered!.getTime()) : undefined;

  let readout = "Hover a period for numbers";
  if (hb) readout = `Booked ${hb.booked} · expected donations ${Math.round(hb.expected)} (${Math.round(hb.lo)}–${Math.round(hb.hi)}) · DEMO`;
  else if (hd) readout = `Recorded donations ${hd.donations}${hd.estimated ? " (~ includes est. <5)" : ""}`;

  return (
    <div className="card">
      <div className="rowhead">
        <h2>Donations, all blood types <span className="badge">bookings: DEMO DATA</span></h2>
        <span className="readout">{readout}</span>
      </div>
      <div className="legend">
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--donations)" /></svg>recorded donations</span>
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--donations)" opacity="0.45" filter="url(#blur-soft)" /></svg>expected from bookings (range = cancellation uncertainty)</span>
        <span className="key"><svg width="12" height="12"><rect x="1" y="1" width="10" height="10" rx="2" fill="none" stroke="var(--ink-2)" /></svg>booked</span>
      </div>
      <TimePanel {...p} height={150} label="Donations, all blood types">
        {(x, h) => {
          const y = scaleLinear().domain([0, yMax * 1.08]).range([h, 0]).nice();
          const w = (d: Date) => Math.max(1, x(periodEnd(d, p.granularity)) - x(d) - 2);
          return (
            <>
              <YAxis y={y} width={x.range()[1] ?? 0} />
              {don.map((d) => (
                <rect key={d.start.getTime()} x={x(d.start) + 1} width={w(d.start)} y={y(d.donations)}
                  height={h - y(d.donations)} fill="var(--donations)" rx={Math.min(2, w(d.start) / 2)} />
              ))}
              {bk.map((b) => {
                const bw = w(b.start);
                const x0 = x(b.start) + 1;
                return (
                  <g key={b.start.getTime()}>
                    {/* booked: outline only */}
                    <rect x={x0} width={bw} y={y(b.booked)} height={h - y(b.booked)} fill="none"
                      stroke="var(--ink-2)" strokeWidth={1} rx={2} />
                    {/* expected: soft bar up to lo, blurred band lo..hi */}
                    <rect x={x0 + 2} width={Math.max(1, bw - 4)} y={y(b.lo)} height={h - y(b.lo)}
                      fill="var(--donations)" opacity={0.45} rx={2} />
                    <rect x={x0 + 2} width={Math.max(1, bw - 4)} y={y(b.hi)} height={y(b.lo) - y(b.hi)}
                      fill="var(--donations)" opacity={0.35} filter="url(#blur-soft)" />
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
