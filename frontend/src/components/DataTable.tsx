/** Exact numbers for the selected range (drag on a chart) or hovered period. */
import { utcFormat } from "d3";
import { inRange } from "../data";
import type { BloodType, BookingPeriod, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";

interface Props {
  range: TimeRange;
  rangeLabel: string;
  granularity: Granularity;
  types: BloodType[];
  agg: Record<BloodType, { recorded: TypePeriod[]; forecast: ForecastPeriod[]; desired: number }>;
  bookings: BookingPeriod[];
  hovered: Date | null;
}

const fmt = { day: utcFormat("%a %d %b"), week: utcFormat("wk of %d %b"), month: utcFormat("%b %Y") };

export function DataTable(p: Props) {
  const f = fmt[p.granularity];
  const rows = p.types.flatMap((bt) => {
    const a = p.agg[bt];
    const rec = a.recorded.filter((r) => inRange(r.start, p.range)).map((r) => ({
      key: `${bt}-r-${r.start.getTime()}`, start: r.start, bt, fc: false,
      stock: r.stock === null ? "–" : `${r.stock}${r.stockEst ? " ~" : ""}`,
      usage: `${r.usage}${r.usageEst ? " ~" : ""}`, don: `${r.donations}${r.donationsEst ? " ~" : ""}`,
      desired: a.desired,
    }));
    const fc = a.forecast.filter((r) => inRange(r.start, p.range)).map((r) => ({
      key: `${bt}-f-${r.start.getTime()}`, start: r.start, bt, fc: true,
      stock: `${Math.round(r.mid)} (${Math.round(r.lo)}–${Math.round(r.hi)})`, usage: "", don: "",
      desired: a.desired,
    }));
    return [...rec, ...fc];
  }).sort((a, b) => a.start.getTime() - b.start.getTime() || a.bt.localeCompare(b.bt));
  const bk = p.bookings.filter((b) => inRange(b.start, p.range));

  return (
    <div className="card">
      <h2>Numbers: {p.rangeLabel}</h2>
      <p className="sub">Drag across any chart to select a range; click a chart to clear. Italic = forecast (demo). ~ = includes an estimated "&lt;5" value.</p>
      <div className="tablewrap">
        <table className="nums">
          <thead>
            <tr><th>Period</th><th>Type</th><th>Stock</th><th>Desired</th><th>Used</th><th>Donated</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6}>Select blood types to see numbers.</td></tr>}
            {rows.map((r) => (
              <tr key={r.key} className={r.fc ? "fc" : undefined}
                style={p.hovered && r.start.getTime() === p.hovered.getTime() ? { background: "var(--hover)" } : undefined}>
                <td>{f(r.start)}</td><td>{r.bt}</td>
                <td>{r.stock}</td><td>{r.desired}</td><td>{r.usage}</td><td>{r.don}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {bk.length > 0 && (
          <table className="nums" style={{ marginTop: 8 }}>
            <thead><tr><th>Period</th><th>All types</th><th>Booked</th><th colSpan={3}>Expected donations (range) · DEMO</th></tr></thead>
            <tbody>
              {bk.map((b) => (
                <tr key={b.start.getTime()} className="fc">
                  <td>{f(b.start)}</td><td>demo</td><td>{b.booked}</td>
                  <td colSpan={3}>{Math.round(b.expected)} ({Math.round(b.lo)}–{Math.round(b.hi)})</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
