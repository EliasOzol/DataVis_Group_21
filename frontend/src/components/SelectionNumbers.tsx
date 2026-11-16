/**
 * Numbers for a range dragged on ONE chart: the rows for that chart's blood
 * type (or the bookings). No summary text: the table holds it all (4.6.9). Replaces the
 * all-types table while a selection exists.
 */
import { utcFormat } from "d3";
import { cancelShare, inRange } from "../data";
import type { AllocatedPeriod, CompatMode } from "../compatibility";
import type { BloodType, BookingHistoryPeriod, BookingPeriod, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";

/** `granularity`: periods of the zoomed chart; "day" after clicking a week or month (drill-down, 4.6.7) */
export type Selection =
  | { chart: "type" | "compat"; bt: BloodType; range: TimeRange; granularity: Granularity }
  | { chart: "bookings"; range: TimeRange; granularity: Granularity };

interface Props {
  selection: Selection;
  rangeLabel: string;
  granularity: Granularity;
  agg: Record<BloodType, { recorded: TypePeriod[]; forecast: ForecastPeriod[]; desired: number }>;
  compatPeriods: readonly AllocatedPeriod[];
  compatMode: CompatMode;
  order: readonly BloodType[];
  history: BookingHistoryPeriod[];
  bookings: BookingPeriod[];
  hovered: Date | null;
}

const fmtRow = { day: utcFormat("%a %d %b"), week: utcFormat("wk of %d %b"), month: utcFormat("%b %Y") };

const pctOf = (v: number, d: number) => `${Math.round((100 * v) / d)} %`;

export function SelectionNumbers(p: Props) {
  const sel = p.selection;
  const f = fmtRow[p.granularity];
  const hoverStyle = (start: Date) =>
    p.hovered && start.getTime() === p.hovered.getTime() ? { background: "var(--hover)" } : undefined;

  let title: string;
  let body: React.ReactNode;

  if (sel.chart === "type") {
    const a = p.agg[sel.bt];
    const rec = a.recorded.filter((r) => inRange(r.start, sel.range));
    const fc = a.forecast.filter((r) => inRange(r.start, sel.range));
    title = `${sel.bt} · ${p.rangeLabel}`;
    body = (
      <>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>Period</th><th>Stock</th><th>% desired</th><th>Used</th><th>Donated</th></tr></thead>
            <tbody>
              {rec.map((r) => (
                <tr key={r.start.getTime()} style={hoverStyle(r.start)}>
                  <td>{f(r.start)}</td>
                  <td>{r.stock === null ? "–" : `${r.stock}${r.stockEst ? " ~" : ""}`}</td>
                  <td>{r.stock === null ? "–" : pctOf(r.stock, a.desired)}</td>
                  <td>{r.usage}{r.usageEst ? " ~" : ""}</td><td>{r.donations}{r.donationsEst ? " ~" : ""}</td>
                </tr>
              ))}
              {fc.map((r) => (
                <tr key={`f${r.start.getTime()}`} className="fc" style={hoverStyle(r.start)}>
                  <td>{f(r.start)}</td><td>{Math.round(r.mid)} ({Math.round(r.lo)}–{Math.round(r.hi)})</td>
                  <td>{pctOf(r.mid, a.desired)}</td><td></td><td></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  } else if (sel.chart === "compat") {
    const desired = p.agg[sel.bt].desired;
    const per = p.compatPeriods.filter((c) => inRange(c.start, sel.range));
    const total = (c: AllocatedPeriod) => Object.values(c.alloc[sel.bt]).reduce((t, v) => t + (v ?? 0), 0);
    title = `${sel.bt} can receive · ${p.rangeLabel}`;
    body = (
      <>
        <p className="sub">{p.compatMode === "split" ? "Spread evenly (modelled, each unit once)" : p.compatMode === "own" ? "Own type only" : "All compatible added (double counted)"}</p>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>Period</th><th>Covered</th><th>% desired</th><th>Own type</th><th>From others</th></tr></thead>
            <tbody>
              {per.map((c) => {
                const t = total(c);
                const own = c.alloc[sel.bt][sel.bt] ?? 0;
                return (
                  <tr key={c.start.getTime()} style={hoverStyle(c.start)}>
                    <td>{f(c.start)}</td><td>{Math.round(t)}{c.estimated ? " ~" : ""}</td><td>{pctOf(t, desired)}</td>
                    <td>{Math.round(own)}</td><td>{Math.round(t - own)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  } else {
    const hist = p.history.filter((b) => inRange(b.start, sel.range));
    const demo = p.bookings.filter((b) => inRange(b.start, sel.range));
    title = `Bookings, all types · ${p.rangeLabel}`;
    body = (
      <>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>Period</th><th>Booked</th><th>Cancelled</th><th title="Cancelled ÷ (booked + cancelled)">% cancelled</th></tr></thead>
            <tbody>
              {hist.map((b) => (
                <tr key={b.start.getTime()} style={hoverStyle(b.start)}>
                  <td>{f(b.start)}</td><td>{b.booked}</td><td>{b.cancelled}{b.estimated ? " ~" : ""}</td>
                  <td>{(() => { const s = cancelShare(b.cancelled, b.booked); return s === null ? "–" : `${Math.round(s)} %`; })()}</td>
                </tr>
              ))}
              {demo.map((b) => (
                <tr key={`d${b.start.getTime()}`} className="fc" style={hoverStyle(b.start)}>
                  <td>{f(b.start)}</td><td>{b.booked}</td>
                  <td>{Math.round(b.booked - b.hi)}–{Math.round(b.booked - b.lo)}</td><td>demo</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <div className="card">
      <h2>Numbers: {title} <span className="help" tabIndex={0}
        title={'Selected on that chart only. Use "← Back" on the chart to go back.\nItalic = forecast. ~ = includes an estimated "<5" value.'}>?</span></h2>
      {body}
    </div>
  );
}
