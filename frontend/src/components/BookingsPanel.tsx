/**
 * Bookings, all blood types together (Booking.csv has no blood type, SPEC 3.1).
 * Past: REAL history, ONE bar per period (4.6.12): its full height = booked; the
 * cancelled part is the hatched top, marked as removed, with "−n (p %)" above it
 * when there is room. The solid part below is what was not cancelled.
 * Future: DEMO bookings, blurred (V3/V5); cancelled shown as a blurred range,
 * never one exact number (V4).
 */
import { max, scaleLinear } from "d3";
import { cancelShare, groupedBars, inRange, periodEnd } from "../data";
import type { BookingHistoryPeriod, BookingPeriod, Granularity, TimeRange } from "../types";
import { TimePanel } from "./TimePanel";
import { Swatch } from "./TypeRow";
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

const GAP = 2; // surface gap between the kept and the cancelled segment
/** cancelled as % of all bookings made (booked + cancelled): never over 100 % */
const pctText = (c: number, b: number) => {
  const s = cancelShare(c, b);
  return s === null ? "–" : `${Math.round(s)} %`;
};

export function BookingsPanel(p: Props) {
  const hist = p.history.filter((d) => inRange(d.start, p.window));
  const demo = p.demo.filter((d) => inRange(d.start, p.window));
  const yMax = max([...hist.map((d) => d.booked), ...demo.map((b) => b.booked)]) ?? 1;
  const hk = p.hovered?.getTime();
  const hh = hk === undefined ? undefined : hist.find((b) => b.start.getTime() === hk);
  const hd = hk === undefined ? undefined : demo.find((b) => b.start.getTime() === hk);

  let readout = "Hover a period for numbers";
  if (hh) {
    readout = `Booked ${hh.booked} · cancelled ${hh.cancelled} (${pctText(hh.cancelled, hh.booked)})${hh.estimated ? " · ~ includes est. <5" : ""}`;
  } else if (hd) {
    readout = `DEMO: booked ${hd.booked} · expected cancelled ${Math.round(hd.booked - hd.hi)}–${Math.round(hd.booked - hd.lo)}`;
  } else if (p.hovered && p.hovered <= p.asOf) {
    readout = "Booked 0 · cancelled 0 (no bookings that day)";
  }

  const tooltip = (d: Date) => {
    const t = d.getTime();
    const h = hist.find((b) => b.start.getTime() === t);
    const f = demo.find((b) => b.start.getTime() === t);
    if (h) return (
      <dl>
        <dt><Swatch c="var(--booked)" />Booked</dt><dd>{h.booked}</dd>
        <dt><Swatch c="var(--surface)" hatch="hatch-cancel" />Cancelled</dt>
        <dd>−{h.cancelled}{h.estimated ? " ~" : ""} ({pctText(h.cancelled, h.booked)})</dd>
        <dt>Not cancelled</dt><dd>{Math.max(0, h.booked - h.cancelled)}</dd>
      </dl>
    );
    if (f) return (
      <dl>
        <dt><i>Booked (demo)</i></dt><dd><i>{f.booked}</i></dd>
        <dt><i>Expected cancelled</i></dt><dd><i>{Math.round(f.booked - f.hi)}–{Math.round(f.booked - f.lo)}</i></dd>
      </dl>
    );
    // no rows that day: in the past that means no bookings (SPEC 3.1, assumption), so show 0s
    // like the blood-type charts do, instead of "no data" [TEAM, 2026-11-13]
    if (d <= p.asOf) return (
      <dl>
        <dt><Swatch c="var(--booked)" />Booked</dt><dd>0</dd>
        <dt><Swatch c="var(--surface)" hatch="hatch-cancel" />Cancelled</dt><dd>0</dd>
        <dt className="muted">no bookings that day</dt><dd></dd>
      </dl>
    );
    return <dl><dt><i>No demo bookings</i></dt><dd></dd></dl>;
  };

  return (
    <div className="card">
      <div className="rowhead">
        <h2>Bookings, all blood types</h2>
        <span className="readout">{readout}</span>
      </div>
      <div className="legend">
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--booked)" /></svg>booked, not cancelled</span>
        <span className="key"><svg width="12" height="12"><rect x="0.5" y="0.5" width="11" height="11" rx="2" fill="url(#hatch-cancel)" stroke="var(--cancelled)" /></svg>cancelled, removed from the top of the bar (Aflyst + Sent aflyst + Udeblevet, unconfirmed)</span>
        <span className="key">whole bar = booked</span>
        <span className="key"><svg width="14" height="14"><rect x="1" y="1" width="12" height="12" rx="2" fill="var(--booked)" opacity="0.4" filter="url(#blur-soft)" /></svg>future: demo data, blurred</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />
      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush}
        onClickPeriod={p.onClickPeriod} onBack={p.onBack} tooltip={tooltip}
        height={190} label="Bookings, with the cancelled part on top, all blood types">
        {(x, h) => {
          const x1 = x.range()[1] ?? 0;
          const sample = hist[0] ?? demo[0];
          const barW = sample ? (groupedBars(x(sample.start), x(periodEnd(sample.start, p.granularity)), 1)[0]?.w ?? 0) : 0;
          const labels = barW >= 24 ? (barW >= 62 ? 1 : 2) : 0; // lines of label text above each bar
          const y = scaleLinear().domain([0, yMax * (labels ? 1.2 : 1.08)]).range([h, 0]).nice();
          return (
            <>
              <YAxis y={y} width={x1} />
              {hist.map((d) => {
                const [b] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 1);
                if (!b) return null;
                const c = Math.min(d.cancelled, d.booked);
                const yKept = y(d.booked - c);
                const yTop = y(d.booked);
                const cancelH = Math.max(0, yKept - yTop - GAP);
                const num = `−${d.cancelled}${d.estimated ? "~" : ""}`;
                const pc = pctText(d.cancelled, d.booked);
                const cx = b.x + b.w / 2;
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={yKept} height={h - yKept} fill="var(--booked)" />
                    {cancelH > 0 && (
                      <rect x={b.x + 0.5} width={Math.max(0, b.w - 1)} y={yTop + 0.5} height={Math.max(0, cancelH - 1)}
                        fill="url(#hatch-cancel)" stroke="var(--cancelled)" strokeWidth={1} rx={Math.min(2, b.w / 2)} />
                    )}
                    {labels === 1 && <text x={cx} y={yTop - 4} textAnchor="middle" style={{ fill: "var(--ink-2)" }}>{num} ({pc})</text>}
                    {labels === 2 && (
                      <text x={cx} y={yTop - 16} textAnchor="middle" style={{ fill: "var(--ink-2)" }}>
                        <tspan x={cx}>{num}</tspan><tspan x={cx} dy={12}>{pc}</tspan>
                      </text>
                    )}
                  </g>
                );
              })}
              {demo.map((d) => {
                const [b] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 1);
                if (!b) return null;
                // kept for sure up to lo · uncertain lo–hi (blurred) · cancelled for sure above hi
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(d.lo)} height={h - y(d.lo)} fill="var(--booked)" opacity={0.4} filter="url(#blur-soft)" />
                    <rect x={b.x} width={b.w} y={y(d.hi)} height={Math.max(2, y(d.lo) - y(d.hi))} fill="var(--cancelled)" opacity={0.5} filter="url(#blur-soft)" />
                    <rect x={b.x} width={b.w} y={y(d.booked)} height={Math.max(0, y(d.hi) - y(d.booked))} fill="url(#hatch-cancel)" opacity={0.5} />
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
