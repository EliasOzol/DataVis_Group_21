/** Exact numbers for the selected range (drag on a chart) or hovered period. */
import { utcFormat } from "d3";
import { inRange } from "../data";
import type { BloodType, BookingHistoryPeriod, BookingPeriod, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";

interface Props {
  range: TimeRange;
  rangeLabel: string;
  granularity: Granularity;
  types: BloodType[];
  agg: Record<BloodType, { recorded: TypePeriod[]; forecast: ForecastPeriod[]; desired: number }>;
  bookings: BookingPeriod[];
  history: BookingHistoryPeriod[];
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
  // within a period, rows follow the order of `types` (O, A, B, AB; − before +), not the alphabet
  }).sort((a, b) => a.start.getTime() - b.start.getTime() || p.types.indexOf(a.bt) - p.types.indexOf(b.bt));
  const bk = [
    ...p.history.filter((b) => inRange(b.start, p.range)).map((b) => ({
      key: `h-${b.start.getTime()}`, start: b.start, demo: false, booked: String(b.booked),
      cancelled: `${b.cancelled}${b.estimated ? " ~" : ""}`,
    })),
    ...p.bookings.filter((b) => inRange(b.start, p.range)).map((b) => ({
      key: `d-${b.start.getTime()}`, start: b.start, demo: true, booked: String(b.booked),
      cancelled: `${Math.round(b.booked - b.hi)}–${Math.round(b.booked - b.lo)}`,
    })),
  ];

  return (
    <div className="card">
      <h2>Numbers: {p.rangeLabel}</h2>
      <p className="sub">Drag across a chart or click a period to zoom in on it. Italic = forecast (demo). ~ = includes an estimated "&lt;5" value.</p>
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
            <thead><tr><th>Period</th><th>Bookings</th><th>Booked</th><th colSpan={3}>Cancelled</th></tr></thead>
            <tbody>
              {bk.map((b) => (
                <tr key={b.key} className={b.demo ? "fc" : undefined}>
                  <td>{f(b.start)}</td><td>{b.demo ? "demo" : "all types"}</td><td>{b.booked}</td>
                  <td colSpan={3}>{b.cancelled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
