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
 * Future [user, 2026-11-30; like used / donated in the Per blood type charts, was blurred]: its own
 * "Forecast" panel after a white gap, grey bars, not coloured and not blurred: darker grey = attended,
 * lighter grey on top = cancelled (incl. rebooked and no-show), split as the last 8 weeks (fcParts,
 * user 2026-12-07). A week / month around the data date is split at it.
 */
import { max, scaleLinear, utcDay } from "d3";
import { groupedBars, inRange, periodEnd, periodStart } from "../data";
import { SHOWN_STATUSES, type BookingHistoryPeriod, type BookingPeriod, type Granularity, type ShownStatus, type TimeRange } from "../types";
import { MARGIN, TimePanel } from "./TimePanel";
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
  /** day after the last forecast booking day (for the days of a forecast period) */
  horizonEnd: Date;
  /** Percentage: every bar is 100 % of that period's bookings, split by what happened to them
   *  (the page's Numbers / Percentage choice, also used by the slot heatmaps) [user, 2026-12-07] */
  percent?: boolean;
}

/** label and colour token per status (theme.css), bottom → top */
export const STATUS: Record<ShownStatus, { label: string; color: string }> = {
  "Ombooket": { label: "rebooked", color: "var(--st-rebooked)" },
  "Aflyst": { label: "cancelled", color: "var(--st-cancelled)" },
  "Sent aflyst": { label: "cancelled late", color: "var(--st-late)" },
  "Udeblevet": { label: "no-show", color: "var(--st-noshow)" },
};

const GAP = 22; // white gap between recorded and forecast, as in TypeRow
const PLOT_TOP = 24; // room for the panel titles
const PANEL_INSET = 4;

const stackTotal = (d: BookingHistoryPeriod) => d.booked + SHOWN_STATUSES.reduce((s, st) => s + d.byStatus[st], 0);

export function BookingsPanel(p: Props) {
  // periods that overlap the window, also one that starts before it (cut at the left edge) [user, 2026-11-30]
  const overlaps = (s: Date) => periodEnd(s, p.granularity) > p.window[0] && s < p.window[1];
  const hist = p.history.filter((d) => overlaps(d.start));
  const demo = p.demo.filter((d) => overlaps(d.start));
  /** end of the data date: the gap sits here (same as TimePanel) */
  const cutAt = periodEnd(periodStart(p.asOf, "day"), "day");
  /** Week / Month: bars stay TOTALS per period (not averages: misleading, user 2026-11-30); a period
   *  with fewer days says "3 days" above its bar, so its lower bar is explained [user, 2026-11-30] */
  const perDay = p.granularity !== "day";
  const fullDays = (s: Date) => utcDay.count(s, periodEnd(s, p.granularity));
  const recDays = (s: Date) => Math.max(1, utcDay.count(s, new Date(Math.min(periodEnd(s, p.granularity).getTime(), cutAt.getTime()))));
  const fcDays = (s: Date) => Math.max(1, utcDay.count(new Date(Math.max(s.getTime(), cutAt.getTime())),
    new Date(Math.min(periodEnd(s, p.granularity).getTime(), p.horizonEnd.getTime()))));
  /**
   * Forecast split [user, 2026-12-07: the forecast bars were wrong]. The demo's `booked` is the usual number
   * of donors who ATTEND (median "booket" per weekday), but its cancellation share was the median of
   * Aflyst + Sent aflyst + Udeblevet only: no rebooked, and one number for every day. So every forecast bar
   * had the same split, 78 % attended, while the recorded bars right before it are ~67 %.
   * Now: attended (forecast) = `booked`; cancelled (forecast) on top = what the recorded bars of the last
   * 8 weeks say is not attended (rebooked + cancelled + cancelled late + no-show), per weekday at Day.
   * So the forecast bar has the same two meanings as the recorded bar: attended below, the rest on top.
   */
  const recentFrom = utcDay.offset(p.asOf, -56);
  const recent = p.history.filter((h) => h.start >= recentFrom && h.start <= p.asOf);
  const notAttended = (list: BookingHistoryPeriod[]) => {
    let att = 0;
    let tot = 0;
    for (const h of list) { att += h.booked; tot += stackTotal(h); }
    return tot > 0 ? 1 - att / tot : null;
  };
  const shareAll = notAttended(recent);
  const shareWd = [0, 1, 2, 3, 4, 5, 6].map((wd) => notAttended(recent.filter((h) => h.start.getUTCDay() === wd)));
  const cancelShare = (b: BookingPeriod) =>
    Math.min(0.95, Math.max(0, (p.granularity === "day" ? shareWd[b.start.getUTCDay()] : null) ?? shareAll ?? 0));
  /** attended and cancelled parts of a forecast bar */
  const fcParts = (b: BookingPeriod) => {
    const s = cancelShare(b);
    return { att: b.booked, can: Math.round((b.booked * s) / (1 - s)) };
  };
  const fcTotal = (b: BookingPeriod) => { const f = fcParts(b); return f.att + f.can; };
  /** scale per bar: 1 for Numbers, 100 ÷ the bar's total for Percentage */
  const pc = !!p.percent;
  const kRec = (d: BookingHistoryPeriod) => (pc ? (stackTotal(d) > 0 ? 100 / stackTotal(d) : 0) : 1);
  const kFc = (b: BookingPeriod) => (pc ? (fcTotal(b) > 0 ? 100 / fcTotal(b) : 0) : 1);
  const yMax = pc ? 100 : max([...hist.map((d) => stackTotal(d)), ...demo.map((b) => fcTotal(b))]) ?? 1;
  /** "312" or "312 · 62 %" (the share of that bar) */
  const share = (v: number, total: number) => (pc && total > 0 ? `${v} · ${Math.round((100 * v) / total)} %` : `${v}`);
  const hk = p.hovered?.getTime();
  const hh = hk === undefined ? undefined : hist.find((b) => b.start.getTime() === hk);
  const hd = hk === undefined ? undefined : demo.find((b) => b.start.getTime() === hk);

  let readout = "";
  if (hh && pc) {
    const tot = stackTotal(hh) || 1;
    const pr = (v: number) => `${Math.round((100 * v) / tot)} %`;
    readout = `attended ${pr(hh.booked)} · ` + SHOWN_STATUSES.map((st) => `${STATUS[st].label} ${pr(hh.byStatus[st])}`).join(" · ");
  } else if (hh) {
    readout = `attended ${hh.booked} · ` + SHOWN_STATUSES.map((st) => `${STATUS[st].label} ${hh.byStatus[st]}`).join(" · ");
  } else if (hd) {
    const f = fcParts(hd);
    readout = pc
      ? `Forecast: attended ${Math.round((100 * f.att) / (fcTotal(hd) || 1))} % · cancelled ${Math.round((100 * f.can) / (fcTotal(hd) || 1))} %`
      : `Forecast: attended ${f.att} · cancelled ${f.can}`;
  } else if (p.hovered && p.hovered <= p.asOf) {
    readout = "attended 0";
  }

  const tooltip = (d: Date) => {
    const t = d.getTime();
    const h = hist.find((b) => b.start.getTime() === t);
    const f = demo.find((b) => b.start.getTime() === t);
    if (h) return (
      <dl>
        {[...SHOWN_STATUSES].reverse().map((st) => (
          <span key={st} style={{ display: "contents" }}>
            <dt><Swatch c={STATUS[st].color} />{STATUS[st].label}</dt><dd>{share(h.byStatus[st], stackTotal(h))}</dd>
          </span>
        ))}
        <dt><Swatch c="var(--booked)" />attended</dt><dd>{share(h.booked, stackTotal(h))}</dd>
        {pc && <><dt className="muted">All bookings</dt><dd className="muted">{stackTotal(h)}</dd></>}
      </dl>
    );
    if (f) {
      const fp = fcParts(f);
      return (
        <dl>
          <dt><i><Swatch c="var(--fc-2)" />cancelled (forecast)</i></dt><dd><i>{share(fp.can, fcTotal(f))}</i></dd>
          <dt><i><Swatch c="var(--fc)" />attended (forecast)</i></dt><dd><i>{share(fp.att, fcTotal(f))}</i></dd>
          <dt className="muted"><i>cancelled share</i></dt><dd className="muted"><i>as the last 8 weeks{p.granularity === "day" ? ", same weekday" : ""}</i></dd>
        </dl>
      );
    }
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
          <dt><Swatch c="var(--booked)" />attended</dt><dd>{tot((x) => x.booked)}</dd>
        </>}
        {fR.length > 0 && <>
          <dt><i>attended (forecast)</i></dt><dd><i>{ftot((x) => fcParts(x).att)}</i></dd>
          <dt><i>cancelled (forecast)</i></dt><dd><i>{ftot((x) => fcParts(x).can)}</i></dd>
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
      {/* room above and below the legend, so it is not squeezed against the title and the chart [user, 2026-12-07] */}
      <div className="legend bookings-legend">
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--booked)" /></svg>attended</span>
        {SHOWN_STATUSES.map((st) => (
          <span key={st} className="key" title={st}><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={STATUS[st].color} /></svg>{STATUS[st].label}</span>
        ))}
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--fc)" /></svg>attended (forecast)</span>
        <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--fc-2)" /></svg>cancelled (forecast)</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />
      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush}
        onClickPeriod={p.onClickPeriod} onBack={p.onBack} tooltip={tooltip} rangeTip={rangeTip}
        onZoomMarked={p.onZoomMarked} onClearMarked={p.onClearMarked}
        height={216} padBottom={10} gap={GAP} hoverSpan={[PLOT_TOP, 216 - MARGIN.top - MARGIN.bottom - 10]}
        label={`Bookings: attended, with rebooked, cancelled, cancelled late and no-show on top, ${p.who}`}>
        {(x, h, cut) => {
          // right edge of the plot (the last range value: with a gap the scale has four)
          const x1 = x.range().at(-1) ?? 0;
          // Percentage: a fixed 0–100 % axis
          const y = pc ? scaleLinear().domain([0, 100]).range([h, PLOT_TOP])
            : scaleLinear().domain([0, yMax * 1.05]).range([h, PLOT_TOP]).nice();
          /** x span of a period's recorded part (ends at the gap) and of its forecast part (starts after it) */
          const recSpan = (st: Date): [number, number] => {
            const b = x(periodEnd(st, p.granularity));
            return [Math.max(0, x(st)), cut ? Math.min(b, cut[0]) : b];
          };
          /** "3 days" above a bar whose period part has fewer days than a full week / month */
          const daysLabel = (b: { x: number; w: number }, days: number, full: number, top: number, muted: boolean) =>
            perDay && days < full ? (
              <text x={b.x + b.w / 2} y={top - 5} textAnchor="middle"
                style={{ fontSize: 10, fontStyle: "italic", fill: muted ? "var(--muted)" : "var(--ink-2)" }}>{days} {days === 1 ? "day" : "days"}</text>
            ) : null;
          // clamped to the plot: a month that runs past the window end stops at the edge [user, 2026-11-30]
          const fcSpan = (st: Date): [number, number] => [cut ? Math.max(x(st), cut[1]) : x(st), Math.min(x1, x(periodEnd(st, p.granularity)))];
          // panels as in the Per blood type charts: recorded | forecast, white gap between
          const pL = -MARGIN.left + PANEL_INSET;
          const pR = x1 + MARGIN.right - PANEL_INSET;
          const pSplit = cut ? [cut[0] + PANEL_INSET, cut[1] - PANEL_INSET] as const : null;
          const pTop = -6;
          const pBot = h + 26;
          const titleStyle = { fill: "var(--ink)", fontSize: 11.5, fontWeight: 600 } as const;
          return (
            <>
              {pSplit ? (
                <>
                  <rect x={pL} y={pTop} width={pSplit[0] - pL} height={pBot - pTop} rx={8} fill="var(--panel)" />
                  <rect x={pSplit[1]} y={pTop} width={pR - pSplit[1]} height={pBot - pTop} rx={8} fill="var(--panel)" />
                </>
              ) : <rect x={pL} y={pTop} width={pR - pL} height={pBot - pTop} rx={8} fill="var(--panel)" />}
              <text x={pL + 12} y={12} style={titleStyle}>Bookings</text>{/* no "· recorded" [user, 2026-12-07] */}
              {cut && x1 - cut[1] > 50 && <text x={cut[1] + 8} y={12} style={{ ...titleStyle, fill: "var(--muted)" }}>Forecast</text>}
              <YAxis y={y} width={x1} label={pc ? "% of bookings" : "Bookings"} />
              {/* white gap between the two panels, over the gridlines */}
              {pSplit && <rect x={pSplit[0]} width={pSplit[1] - pSplit[0]} y={pTop - 1} height={pBot - pTop + 2} fill="var(--surface)" />}
              {hist.map((d) => {
                const [b] = groupedBars(...recSpan(d.start), 1);
                if (!b) return null;
                const k = kRec(d);
                let base = d.booked * k;
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(d.booked * k)} height={h - y(d.booked * k)} fill="var(--booked)" />
                    {/* statuses stacked right on top, no gaps (4.6.16) */}
                    {SHOWN_STATUSES.map((st) => {
                      const v = d.byStatus[st] * k;
                      if (v <= 0) return null;
                      const top = base + v;
                      const r = <rect key={st} x={b.x} width={b.w} y={y(top)} height={y(base) - y(top)} fill={STATUS[st].color} />;
                      base = top;
                      return r;
                    })}
                    {daysLabel(b, recDays(d.start), fullDays(d.start), y(stackTotal(d) * k), false)}
                  </g>
                );
              })}
              {/* forecast bookings: grey, not blurred [user, 2026-11-30]; darker = attended, lighter on top =
                  cancelled, split as in the recorded bars of the last 8 weeks (fcParts) [user, 2026-12-07] */}
              {demo.filter((d) => periodEnd(d.start, p.granularity) > cutAt).map((d) => {
                const [b] = groupedBars(...fcSpan(d.start), 1);
                if (!b) return null;
                const k = kFc(d);
                const fp = fcParts(d);
                const bk = fp.att * k;
                const cancel = fp.can * k;
                return (
                  <g key={d.start.getTime()}>
                    <rect x={b.x} width={b.w} y={y(bk)} height={h - y(bk)} fill="var(--fc)" />
                    <rect x={b.x} width={b.w} y={y(bk + cancel)} height={Math.max(0, y(bk) - y(bk + cancel))} fill="var(--fc-2)" />
                    {daysLabel(b, fcDays(d.start), fullDays(d.start), y(bk + cancel), true)}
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
