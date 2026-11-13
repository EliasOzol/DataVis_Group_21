/**
 * Numbers card on the Explore page [TEAM, 2026-11-13]: the values of the circle
 * position you hover or click (every year / week at that month, weekday or season),
 * instead of the per-day table of the other pages, which has nothing to do with the circles.
 */
import type { FocusInfo } from "./CycleChart";

export function ExploreNumbers({ info }: { info: FocusInfo | null }) {
  if (!info) {
    return (
      <div className="card">
        <h2>Numbers</h2>
        <p className="sub" style={{ margin: 0 }}>Hover a circle to see every value at that point; click it to enlarge, then click a point to pin it.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h2>Numbers: {info.chart} · {info.position}{info.pinned ? " (pinned)" : ""} <span className="help" tabIndex={0}
        title={'Every line of the circle at this point, newest first.\n~ = includes an estimated "<5" value.'}>?</span></h2>
      <div className="tablewrap">
        <table className="nums">
          <thead>
            <tr><th>{info.rowHead}</th><th></th><th>{info.valueHead}</th>{info.typical && <th>vs typical</th>}</tr>
          </thead>
          <tbody>
            {info.typical && (
              <tr style={{ fontWeight: 600 }}>
                <td>typical (median)</td>
                <td><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke="var(--typical)" strokeWidth="3" /></svg></td>
                <td>{info.typical.median}</td>
                <td title={`middle 50 % of days ${info.typical.middle} · ${info.typical.n} days`}>spread {info.typical.spread}</td>
              </tr>
            )}
            {info.rows.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                <td><svg width="14" height="8"><line x1="0" x2="14" y1="4" y2="4" stroke={r.color} strokeWidth="2.5" /></svg></td>
                <td>{r.value}</td>
                {info.typical && <td>{r.vs ?? "–"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
