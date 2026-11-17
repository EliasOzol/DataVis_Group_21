/**
 * "Future need" dropdown under Numbers [TEAM, 2026-11-17; from docs/sketches/overview-sketches.html].
 * Per blood type: stock now -> projected stock on the last day whose bookings are complete,
 * from the real bookings per blood type (demo_data.future_need, SKETCH numbers). The signal text
 * sits under each bar (the sketch's table was too wide for the side column).
 */
import { utcFormat } from "d3";
import { parseDate } from "../data";
import { BLOOD_TYPES, type FutureNeed as Need, type FutureNeedType } from "../types";

const DAY = utcFormat("%d %b");

function signal(t: FutureNeedType): { text: string; tone: "need" | "ok" | "dim" } {
  const pct = Math.round((100 * t.projected) / t.desired);
  const drop = t.projected < t.now * 0.85;
  if (drop && t.usualLow !== null && t.projected < t.usualLow) {
    return { text: `▼ more donors needed: about ${Math.round(Math.min(t.desired, t.now) - t.projected)} units short`, tone: "need" };
  }
  if (drop) return { text: `▼ heading down (${pct} % of desired)`, tone: "need" };
  if (pct >= 100) return { text: `▲ fine (${pct} % of desired)`, tone: "ok" };
  return { text: t.usuallyBelow ? `steady, below desired as usual (${pct} %)` : `steady (${pct} % of desired)`, tone: "dim" };
}

export function FutureNeed({ need }: { need: Need }) {
  const to = parseDate(need.to);
  return (
    <div className="future-need">
      <p className="sub">Stock now → on {DAY(to)}, from the real bookings per blood type. Rough sketch numbers.</p>
      {BLOOD_TYPES.map((bt) => {
        const t = need.types[bt];
        if (!t) return null;
        const m = Math.max(t.now, t.projected, t.desired) * 1.15;
        const w = (v: number) => `${((100 * v) / m).toFixed(1)}%`;
        const s = signal(t);
        return (
          <div key={bt} className="need-row">
            <div className="need-bar-line">
              <b className="need-bt">{bt}</b>
              <span className="num muted">{t.now}</span>
              <div className="need-bar" title={`${bt}: ${t.now} now, about ${t.projected} on ${DAY(to)}; desired ${t.desired}`}>
                <i style={{ width: w(t.projected) }} />
                <u style={{ left: w(t.desired) }} />
              </div>
              <span className="num">{t.projected}</span>
            </div>
            <div className={`need-signal ${s.tone}`}>{s.text}<span className="muted"> · {t.donorShare} % of donors</span></div>
          </div>
        );
      })}
    </div>
  );
}
