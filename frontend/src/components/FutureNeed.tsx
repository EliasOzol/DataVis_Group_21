/**
 * "Future need" dropdown under Numbers [TEAM, 2026-11-17; from docs/sketches/overview-sketches.html].
 * Per blood type: stock now -> the end of the same 14-day stock forecast the charts show
 * (TEAM, 2026-11-18; was a separate 40-day projection). The signal text sits under each bar
 * (the sketch's table was too wide for the side column).
 * The bars have no axis, so hovering a bar shows the value at the pointer (snaps to the bar end and
 * the desired mark), with a thin line where you are (TEAM, 2026-11-17).
 */
import { utcFormat } from "d3";
import { useState } from "react";
import { parseDate } from "../data";
import { BLOOD_TYPES, type BloodType, type FutureNeed as Need, type FutureNeedType } from "../types";

const DAY = utcFormat("%d %b");

/** small types: the forecast is no better than "stock stays as today" for them (forecast backtest,
 *  docs/FORECASTS.md 2), so a drop is not shown as a bold warning [TEAM, 2026-11-18; was grey,
 *  now the "usually below" colour, user 2026-11-30] */
const SMALL: ReadonlySet<BloodType> = new Set(["B-", "AB+", "AB-"]);

function signal(bt: BloodType, t: FutureNeedType): { text: string; tone: "need" | "usual" | "ok" | "at" } {
  const pct = Math.round((100 * t.projected) / t.desired);
  const drop = t.projected < t.now * 0.85;
  // below-desired signals in the overview's "usually below" colour, not grey [user, 2026-11-30];
  // the small types stay non-bold, so they still read as the weaker signal
  const warn = SMALL.has(bt) ? "usual" : "need";
  // soft wording (TEAM, 2026-11-18): a forecast, not a count of missing donors
  if (drop && t.usualLow !== null && t.projected < t.usualLow) return { text: `▼ may run low · ${pct} %`, tone: warn };
  if (drop) return { text: `▼ heading down · ${pct} %`, tone: warn };
  // % = forecast as % of desired. No own words: the overview legend's names and marks
  // (above / at / below desired, usually below) [user, 2026-11-30; were "fine" / "steady"]
  if (pct > 100) return { text: `▲ above desired · ${pct} %`, tone: "ok" };
  if (pct === 100) return { text: `● at desired · ${pct} %`, tone: "at" };
  return t.usuallyBelow ? { text: `▽ usually below · ${pct} %`, tone: "usual" } : { text: `▼ below desired · ${pct} %`, tone: "need" };
}

/** px from a mark (bar end, desired line) within which the readout names that mark */
const SNAP_PX = 5;

export function FutureNeed({ need }: { need: Need }) {
  const to = parseDate(need.to);
  /** pointer on a bar: the value at that spot of the bar (the bars have no axis, TEAM 2026-11-17) */
  const [hover, setHover] = useState<{ bt: (typeof BLOOD_TYPES)[number]; frac: number; x: number; y: number; text: string } | null>(null);
  return (
    <div className="future-need">
      <p className="sub">Stock now → forecast on {DAY(to)}, the same forecast as in the charts.</p>
      {BLOOD_TYPES.map((bt) => {
        const t = need.types[bt];
        if (!t) return null;
        const m = Math.max(t.now, t.projected, t.desired) * 1.15;
        const w = (v: number) => `${((100 * v) / m).toFixed(1)}%`;
        const s = signal(bt, t);
        const pct = (v: number) => `${Math.round((100 * v) / t.desired)} % of desired`;
        const readout = (e: React.PointerEvent<HTMLDivElement>) => {
          const box = e.currentTarget.getBoundingClientRect();
          const frac = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
          const near = (v: number) => Math.abs(frac * box.width - (v / m) * box.width) <= SNAP_PX;
          // near a mark: name it with its exact value; elsewhere: the value at the pointer
          const text = near(t.projected) ? `on ${DAY(to)}: ~${t.projected} (${t.lo}–${t.hi}) · ${pct(t.projected)}`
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
