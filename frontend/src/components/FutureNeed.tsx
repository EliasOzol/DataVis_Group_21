/**
 * "Future need" dropdown under Numbers [TEAM, 2026-11-17; from docs/sketches/overview-sketches.html].
 * Per blood type: stock now -> projected stock on the last day whose bookings are complete,
 * from the real bookings per blood type (demo_data.future_need, SKETCH numbers). The signal text
 * sits under each bar (the sketch's table was too wide for the side column).
 * The bars have no axis, so hovering a bar shows the value at the pointer (snaps to the bar end and
 * the desired mark), with a thin line where you are (TEAM, 2026-11-17).
 */
import { utcFormat } from "d3";
import { useState } from "react";
import { parseDate } from "../data";
import { BLOOD_TYPES, type FutureNeed as Need, type FutureNeedType } from "../types";

const DAY = utcFormat("%d %b");

function signal(t: FutureNeedType): { text: string; tone: "need" | "ok" | "dim" } {
  const pct = Math.round((100 * t.projected) / t.desired);
  const drop = t.projected < t.now * 0.85;
  if (drop && t.usualLow !== null && t.projected < t.usualLow) {
    return { text: `▼ need donors · ~${Math.round(Math.min(t.desired, t.now) - t.projected)} short`, tone: "need" };
  }
  // short texts (TEAM, 2026-11-17); % = projected as % of desired; ▽ = usually below, as in the overview
  if (drop) return { text: `▼ heading down · ${pct} %`, tone: "need" };
  if (pct >= 100) return { text: `▲ fine · ${pct} %`, tone: "ok" };
  return { text: t.usuallyBelow ? `▽ steady · ${pct} %` : `steady · ${pct} %`, tone: "dim" };
}

/** px from a mark (bar end, desired line) within which the readout names that mark */
const SNAP_PX = 5;

export function FutureNeed({ need }: { need: Need }) {
  const to = parseDate(need.to);
  /** pointer on a bar: the value at that spot of the bar (the bars have no axis, TEAM 2026-11-17) */
  const [hover, setHover] = useState<{ bt: (typeof BLOOD_TYPES)[number]; frac: number; x: number; y: number; text: string } | null>(null);
  return (
    <div className="future-need">
      <p className="sub">Stock now → on {DAY(to)}, from the real bookings per blood type. Rough sketch numbers.</p>
      {BLOOD_TYPES.map((bt) => {
        const t = need.types[bt];
        if (!t) return null;
        const m = Math.max(t.now, t.projected, t.desired) * 1.15;
        const w = (v: number) => `${((100 * v) / m).toFixed(1)}%`;
        const s = signal(t);
        const pct = (v: number) => `${Math.round((100 * v) / t.desired)} % of desired`;
        const readout = (e: React.PointerEvent<HTMLDivElement>) => {
          const box = e.currentTarget.getBoundingClientRect();
          const frac = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
          const near = (v: number) => Math.abs(frac * box.width - (v / m) * box.width) <= SNAP_PX;
          // near a mark: name it with its exact value; elsewhere: the value at the pointer
          const text = near(t.projected) ? `on ${DAY(to)}: ~${t.projected} · ${pct(t.projected)}`
            : near(t.desired) ? `desired: ${t.desired}`
            : `${Math.round(frac * m)} units · ${pct(frac * m)}`;
          setHover({ bt, frac, x: e.clientX, y: e.clientY, text });
        };
        return (
          <div key={bt} className={`need-row${hover?.bt === bt ? " on" : ""}`}>
            <div className="need-bar-line">
              <b className="need-bt">{bt}</b>
              <span className="num muted" title="stock now">{t.now}</span>
              <div className="need-bar" onPointerMove={readout} onPointerLeave={() => setHover(null)}>
                <i style={{ width: w(t.projected) }} />
                <u style={{ left: w(t.desired) }} />
                {hover?.bt === bt && <b className="need-cursor" style={{ left: `${(100 * hover.frac).toFixed(2)}%` }} />}
              </div>
              <span className="num" title={`projected on ${DAY(to)}`}>{t.projected}</span>
            </div>
            <div className={`need-signal ${s.tone}`}>{s.text}</div>
          </div>
        );
      })}
      {hover && (
        // fixed to the viewport (the side column scrolls), just above the pointer
        <div className="tip" style={{ position: "fixed", left: hover.x + 10, top: hover.y - 34 }}>{hover.text}</div>
      )}
    </div>
  );
}
