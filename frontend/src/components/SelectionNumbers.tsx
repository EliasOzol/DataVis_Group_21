/**
 * Numbers for a range dragged on ONE chart: a short summary for that chart's
 * blood type (or the bookings) and the rows behind it. Replaces the
 * all-types table while a selection exists.
 */
import { utcFormat } from "d3";
import { inRange, summarize, type RangeSummary } from "../data";
import { donorsFor, type AllocatedPeriod, type CompatMode } from "../compatibility";
import type { BloodType, BookingHistoryPeriod, BookingPeriod, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";

export type Selection =
  | { chart: "type" | "compat"; bt: BloodType; range: TimeRange }
  | { chart: "bookings"; range: TimeRange };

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
const UNIT = { day: ["day", "days"], week: ["week", "weeks"], month: ["month", "months"] } as const;

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(Math.round(n))}`;
const pctOf = (v: number, d: number) => `${Math.round((100 * v) / d)} %`;

function StockSummary({ s, desired, g, label }: { s: RangeSummary; desired: number; g: Granularity; label: string }) {
  const f = fmtRow[g];
  if (!s.first || !s.last || !s.low || !s.high || s.mean === null) return <p className="sub">No recorded {label} in this range.</p>;
  const [one, many] = UNIT[g];
  return (
    <>
      <dt>{label[0]!.toUpperCase() + label.slice(1)}, start → end</dt>
      <dd>{Math.round(s.first.value)} → {Math.round(s.last.value)} ({signed(s.last.value - s.first.value)})</dd>
      <dt>Lowest</dt><dd>{Math.round(s.low.value)} ({f(s.low.start)}) · {pctOf(s.low.value, desired)} of desired</dd>
      <dt>Highest</dt><dd>{Math.round(s.high.value)} ({f(s.high.start)})</dd>
      <dt>Average</dt><dd>{Math.round(s.mean)} · {pctOf(s.mean, desired)} of desired {desired}</dd>
      <dt>Below desired</dt><dd>{s.below} of {s.periods} {s.periods === 1 ? one : many}</dd>
    </>
  );
}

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
    const s = summarize(rec.map((r) => ({ start: r.start, value: r.stock })), a.desired);
    const used = rec.reduce((t, r) => t + r.usage, 0);
    const donated = rec.reduce((t, r) => t + r.donations, 0);
    const est = rec.some((r) => r.estimated);
    const lastFc = fc.at(-1);
    title = `${sel.bt} · ${p.rangeLabel}`;
    body = (
      <>
        <dl className="summary">
          <StockSummary s={s} desired={a.desired} g={p.granularity} label="stock" />
          <dt>Used · donated</dt>
          <dd>{used} · {donated} (net {signed(donated - used)}){est ? " ~" : ""}</dd>
          {lastFc && (
            <>
              <dt><i>Forecast (demo), end</i></dt>
              <dd><i>{Math.round(lastFc.mid)} ({Math.round(lastFc.lo)}–{Math.round(lastFc.hi)})</i></dd>
            </>
          )}
        </dl>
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
    const layers = p.order.filter((d) => donorsFor(sel.bt).includes(d));
    const per = p.compatPeriods.filter((c) => inRange(c.start, sel.range));
    const total = (c: AllocatedPeriod) => Object.values(c.alloc[sel.bt]).reduce((t, v) => t + (v ?? 0), 0);
    const s = summarize(per.map((c) => ({ start: c.start, value: total(c) })), desired);
    const avgFrom = layers.map((d) => ({
      d, v: per.length ? per.reduce((t, c) => t + (c.alloc[sel.bt][d] ?? 0), 0) / per.length : 0,
    })).filter((x) => x.v >= 0.5);
    title = `${sel.bt} can receive · ${p.rangeLabel}`;
    body = (
      <>
        <p className="sub">{p.compatMode === "split" ? "Spread evenly (modelled, each unit once)" : "All compatible added (double counted)"}</p>
        <dl className="summary">
          <StockSummary s={s} desired={desired} g={p.granularity} label="covered stock" />
          <dt>Average from</dt>
          <dd>{avgFrom.length ? avgFrom.map((x) => `${x.d} ${Math.round(x.v)}`).join(" · ") : "–"}</dd>
        </dl>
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
    const booked = hist.reduce((t, b) => t + b.booked, 0);
    const cancelled = hist.reduce((t, b) => t + b.cancelled, 0);
    title = `Bookings, all types · ${p.rangeLabel}`;
    body = (
      <>
        <dl className="summary">
          <dt>Booked (recorded)</dt><dd>{booked} over {hist.length} {hist.length === 1 ? UNIT[p.granularity][0] : UNIT[p.granularity][1]} with bookings</dd>
          <dt>Cancelled (recorded)</dt>
          <dd>{cancelled}{hist.some((b) => b.estimated) ? " ~" : ""} ({booked > 0 ? pctOf(cancelled, booked) : "–"} of booked, statuses unconfirmed)</dd>
          {demo.length > 0 && (
            <>
              <dt><i>Booked (demo)</i></dt>
              <dd><i>{demo.reduce((t, b) => t + b.booked, 0)}, expected to show {Math.round(demo.reduce((t, b) => t + b.lo, 0))}–{Math.round(demo.reduce((t, b) => t + b.hi, 0))}</i></dd>
            </>
          )}
        </dl>
        <div className="tablewrap">
          <table className="nums">
            <thead><tr><th>Period</th><th>Booked</th><th>Cancelled</th><th>% cancelled</th></tr></thead>
            <tbody>
              {hist.map((b) => (
                <tr key={b.start.getTime()} style={hoverStyle(b.start)}>
                  <td>{f(b.start)}</td><td>{b.booked}</td><td>{b.cancelled}{b.estimated ? " ~" : ""}</td>
                  <td>{b.booked > 0 ? pctOf(b.cancelled, b.booked) : "–"}</td>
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
      <h2>Numbers: {title}</h2>
      <p className="sub">Selected on that chart only. Click the chart or "Show full window" to go back. ~ = includes an estimated "&lt;5" value.</p>
      {body}
    </div>
  );
}
