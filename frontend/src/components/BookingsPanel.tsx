/**
 * Bookings for the selected blood types (per-type booking data, TEAM 2026-11-17; all types =
 * Booking.csv). Demo future bookings have no type: scaled by the selected types' share.
 * Past: REAL history, ONE bar per period. The solid bottom part = attended ("booket": still booked
 * after the day, i.e. the donor came; CLIENT 2026-11-17, label TEAM 2026-11-18);
 * on top of it, touching (4.6.16), one segment per status [TEAM, 2026-11-16]:
 * rebooked (Ombooket), cancelled (Aflyst), cancelled late (Sent aflyst), no-show
 * (Udeblevet), each in its own shade, not merged into one "cancelled".
 * "Booket" excludes them, so the whole bar = all bookings made for that day, split by what
 * happened to them (attended + each status); nothing is counted twice [TEAM, 2026-11-18].
 * Future: forecast (synthetic) bookings, softly blurred as one group (V3/V5); the expected
 * cancellations fade out above the bar, never one exact number (V4).
 */
import { max, scaleLinear } from "d3";
import { groupedBars, inRange, periodEnd } from "../data";
import { SHOWN_STATUSES, type BookingHistoryPeriod, type BookingPeriod, type Granularity, type ShownStatus, type TimeRange } from "../types";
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
  /** which blood types the bars add up, e.g. "all blood types" or "O-, O+" */
  who: string;
}

/** label and colour token per status (theme.css), bottom → top */
export const STATUS: Record<ShownStatus, { label: string; color: string }> = {
  "Ombooket": { label: "rebooked", color: "var(--st-rebooked)" },
  "Aflyst": { label: "cancelled", color: "var(--st-cancelled)" },
  "Sent aflyst": { label: "cancelled late", color: "var(--st-late)" },
  "Udeblevet": { label: "no-show", color: "var(--st-noshow)" },
};

const stackTotal = (d: BookingHistoryPeriod) => d.booked + SHOWN_STATUSES.reduce((s, st) => s + d.byStatus[st], 0);

export function BookingsPanel(p: Props) {
  const hist = p.history.filter((d) => inRange(d.start, p.window));
  const demo = p.demo.filter((d) => inRange(d.start, p.window));
  const yMax = max([...hist.map(stackTotal), ...demo.map((b) => 2 * b.booked - b.lo)]) ?? 1;
  const hk = p.hovered?.getTime();
  const hh = hk === undefined ? undefined : hist.find((b) => b.start.getTime() === hk);
  const hd = hk === undefined ? undefined : demo.find((b) => b.start.getTime() === hk);

  let readout = "";
  if (hh) {
    readout = `Attended ${hh.booked} · ` + SHOWN_STATUSES.map((st) => `${STATUS[st].label} ${hh.byStatus[st]}`).join(" · ")
      + (hh.estimated ? " ~" : "");
  } else if (hd) {
    readout = `Forecast: booked ${hd.booked} · cancelled ${Math.round(hd.booked - hd.hi)}–${Math.round(hd.booked - hd.lo)}`;
  } else if (p.hovered && p.hovered <= p.asOf) {
    readout = "Attended 0";
  }

  const tooltip = (d: Date) => {
    const t = d.getTime();
    const h = hist.find((b) => b.start.getTime() === t);
    const f = demo.find((b) => b.start.getTime() === t);
    if (h) return (
      <dl>
        {[...SHOWN_STATUSES].reverse().map((st) => (
          <span key={st} style={{ display: "contents" }}>
            <dt><Swatch c={STATUS[st].color} />{STATUS[st].label}</dt><dd>{h.byStatus[st]}</dd>
          </span>
        ))}
        <dt><Swatch c="var(--booked)" />attended</dt><dd>{h.booked}{h.estimated ? " ~" : ""}</dd>
      </dl>
    );
    if (f) return (
      <dl>
        <dt><i>booked (forecast)</i></dt><dd><i>{f.booked}</i></dd>
        <dt><i>cancelled (forecast)</i></dt><dd><i>{Math.round(f.booked - f.hi)}–{Math.round(f.booked - f.lo)}</i></dd>
      </dl>
    );
    // no rows that day: in the past that means no bookings (SPEC 3.1, assumption) [TEAM, 2026-11-13]
    if (d <= p.asOf) return <dl><dt><Swatch c="var(--booked)" />attended</dt><dd>0</dd></dl>;
    return <dl><dt><i>No forecast bookings</i></dt><dd></dd></dl>;
  };

  /** totals of a marked range (TEAM, 2026-11-16) */
  const rangeTip = (r: TimeRange) => {
    const inR = hist.filter((x) => inRange(x.start, r));
    // demo bookings in the range, after the real history (like the chart and the pop-up)
    const fR = demo.filter((x) => inRange(x.start, r) && !inR.some((h) => h.start.getTime() === x.start.getTime()));
    if (!inR.length && !fR.length) return null;
    const tot = (f: (x: BookingHistoryPeriod) => number) => inR.reduce((s, x) => s + f(x), 0);
    const ftot = (f: (x: BookingPeriod) => number) => fR.reduce((s, x) => s + f(x), 0);
    return (
      <dl>
        {inR.length > 0 && <>
          {[...SHOWN_STATUSES].reverse().map((st) => (
            <span key={st} style={{ display: "contents" }}>
              <dt><Swatch c={STATUS[st].color} />{STATUS[st].label}</dt><dd>{tot((x) => x.byStatus[st])}</dd>
            </span>
          ))}
          <dt><Swatch c="var(--booked)" />attended</dt><dd>{tot((x) => x.booked)}{inR.some((x) => x.estimated) ? " ~" : ""}</dd>
        </>}
        {fR.length > 0 && <>
          <dt><i>booked (forecast)</i></dt><dd><i>{ftot((x) => x.booked)}</i></dd>
          <dt><i>cancelled (forecast)</i></dt><dd><i>{Math.round(ftot((x) => x.booked - x.hi))}–{Math.round(ftot((x) => x.booked - x.lo))}</i></dd>
        </>}
      </dl>
    );
  };

  return (
    <div className="card">
      <div className="rowhead">
        <h2>Bookings · {p.who}</h2>
        <span className="readout">{readout}</span>
      </div>
      <div className="legend">
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--booked)" /></svg>attended</span>
        {SHOWN_STATUSES.map((st) => (
          <span key={st} className="key" title={st}><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={STATUS[st].color} /></svg>{STATUS[st].label}</span>
        ))}
        <span className="key"><svg width="14" height="14"><rect x="1" y="1" width="12" height="12" rx="2" fill="var(--booked)" opacity="0.4" filter="url(#blur-soft)" /></svg>forecast</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />
      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush}
        onClickPeriod={p.onClickPeriod} onBack={p.onBack} tooltip={tooltip} rangeTip={rangeTip}
        onZoomMarked={p.onZoomMarked} onClearMarked={p.onClearMarked}
        height={190} label={`Bookings: attended, with rebooked, cancelled, cancelled late and no-show on top, ${p.who}`}>
        {(x, h) => {
          const x1 = x.range()[1] ?? 0;
          const y = scaleLinear().domain([0, yMax * 1.05]).range([h, 0]).nice();
          return (
            <>
              <defs>
                {/* demo: expected cancellations fade out upwards (uncertain, V4) */}
                <linearGradient id="demo-cancel-fade" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0" style={{ stopColor: "var(--st-cancelled)" }} stopOpacity={0.55} />
                  <stop offset="1" style={{ stopColor: "var(--st-cancelled)" }} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis y={y} width={x1} label="Bookings" />
              {hist.map((d) => {
                const [b] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 1);
                if (!b) return null;
                let base = d.booked;
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(d.booked)} height={h - y(d.booked)} fill="var(--booked)" />
                    {/* statuses stacked right on top, no gaps (4.6.16) */}
                    {SHOWN_STATUSES.map((st) => {
                      const v = d.byStatus[st];
                      if (v <= 0) return null;
                      const top = base + v;
                      const r = <rect key={st} x={b.x} width={b.w} y={y(top)} height={y(base) - y(top)} fill={STATUS[st].color} />;
                      base = top;
                      return r;
                    })}
                  </g>
                );
              })}
              {/* demo bars blurred as ONE group: blurring each thin bar on its own clipped the
                  blur into a glitchy strip (TEAM, 2026-11-16) */}
              <g filter="url(#blur-soft)" opacity={0.55}>
                {demo.map((d) => {
                  const [b] = groupedBars(x(d.start), x(periodEnd(d.start, p.granularity)), 1);
                  if (!b) return null;
                  const cancelHi = d.booked - d.lo; // most cancellations expected
                  return (
                    <g key={d.start.getTime()}>
                      <rect x={b.x} width={b.w} y={y(d.booked)} height={h - y(d.booked)} fill="var(--booked)" />
                      <rect x={b.x} width={b.w} y={y(d.booked + cancelHi)} height={Math.max(0, y(d.booked) - y(d.booked + cancelHi))}
                        fill="url(#demo-cancel-fade)" />
                    </g>
                  );
                })}
              </g>
            </>
          );
        }}
      </TimePanel>
    </div>
  );
}
