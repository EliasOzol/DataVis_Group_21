/**
 * One blood type's "weather report": TWO charts in one box (SPEC 4.7.3, sketch A3 in
 * docs/sketches/split-chart-sketches.html) [TEAM, 2026-11-23, after the TA feedback; replaces the
 * overlaid DMI-style window of 4.6.32]. Stock on top, used / donated below, each on its own faint
 * panel with a title and its own left y-axis and gridlines, so every mark has one axis to be read
 * against. One time axis (the dates once, at the bottom) and one TimePanel, so hover, marking a
 * range, zoom and the pop-ups work across both parts.
 *
 * Known data vs forecast [user, 2026-11-30, from the supervisor notes; docs/sketches/type-forecast-split.html]:
 * a white gap separates the recorded part from the forecast part; the forecast is grey, not coloured, so it
 * is not read as fact. Stock ahead = only the grey range, no middle line (sketch D); used / donated ahead =
 * grey bars, darker = used, lighter = donated (sketch B). The forecast pop-up has no accuracy info box.
 */
import { area, line, max, scaleLinear, utcDay, utcFormat, utcMonth } from "d3";
import { groupedBars, inRange, periodEnd, periodStart } from "../data";
import type { BloodType, FlowForecastPeriod, ForecastAccuracy, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "../types";
import { MARGIN, TimePanel } from "./TimePanel";
import { YAxis } from "./YAxis";
import { ZoomBar, type ZoomProps } from "./ZoomBar";

interface Props extends ZoomProps {
  id?: string;
  /** briefly highlight after a jump from the radar */
  flash?: boolean;
  bloodType: BloodType;
  desired: number;
  /** below desired on >= 90 % of days in the last 12 months: hollow ▼, as in the overview (Option B) */
  usuallyBelow?: boolean;
  /** average stock of the recorded days in the shown window (4.6.5; follows the window, TEAM 2026-11-13) */
  average: number | null;
  recorded: TypePeriod[];
  forecast: ForecastPeriod[];
  /** used / donated ahead per period (usage by weekday, donations from real bookings, TEAM 2026-11-17) */
  flowForecast?: FlowForecastPeriod[];
  /** backtest accuracy per days ahead (4.6.48) */
  accuracy?: ForecastAccuracy[];
  width: number;
  window: TimeRange;
  granularity: Granularity;
  asOf: Date;
  hovered: Date | null;
  brush: TimeRange | null;
  onHover: (d: Date | null) => void;
  onBrush: (r: TimeRange | null) => void;
  /** Compare overlay on the stock chart [user, 2026-12-07]: the stock of earlier dates drawn on the same time axis */
  compare?: CompareMode;
}

/**
 * "year": the same dates a year back, 52 weeks (364 days) so weekdays line up (12 months at Month).
 * "none" = the normal view. ("Previous period" was removed [user, 2026-12-07].)
 */
export type CompareMode = "none" | "year" | "years";
export const COMPARE_LABEL: Record<CompareMode, string> = {
  none: "None", year: "Previous year", years: "Previous 3 years",
};
/** "years" [user, 2026-12-07]: one line for each of the last 3 years (a fixed number, so it stays the same
 *  as more years of data come in; was "Previous years" = all years); a year without data is left out; older = fainter */
export const MAX_YEARS_BACK = 3;
export const yearsBackOpacity = (k: number) => [0.95, 0.6, 0.35][k - 1] ?? 0.3;
/** the actual year of the window k years back, e.g. "2024"; "2024–25" when that stretch crosses New Year
 *  [user, 2026-12-07: years, not "2 years ago"] */
export function yearBackLabel(window: TimeRange, k: number): string {
  const a = utcDay.offset(window[0], -364 * k).getUTCFullYear();
  const b = utcDay.offset(window[1], -364 * k - 1).getUTCFullYear();
  return a === b ? `${a}` : `${a}–${String(b).slice(2)}`;
}
const COMPARE_FMT = { day: utcFormat("%a %d %b %Y"), week: utcFormat("week of %d %b %Y"), month: utcFormat("%B %Y") };

/**
 * Split layout (sketch A3), in plot coordinates (0 = top of the TimePanel's inner area; the
 * bars' baseline is the bottom, innerH). Panels have 12 px side padding (the title sits 12 px in
 * from the panel edge), the title 18 px below the panel top, and 14 px of plain card between them.
 */
const CHART_H = 340;
const PAD_BOTTOM = 10; // room under the date labels for the lower panel
const SPLIT = {
  p1Top: -6, sTitle: 12, sTop: 30, sBase: 158, // stock part
  p2Top: 184, bTitle: 202, bTop: 218, // used / donated part (bottom = innerH)
};
const PANEL_INSET = 4; // panel edge from the svg edge
const GAP = 22; // white gap between the recorded and the forecast part [user, 2026-11-30]

export const Swatch = ({ c, hatch }: { c: string; hatch?: string }) => (
  <svg width="9" height="9" style={{ marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true">
    <rect width="9" height="9" rx="2" fill={c} />
    {hatch && <rect width="9" height="9" rx="2" fill={`url(#${hatch})`} />}
  </svg>
);

/**
 * Desired and average labels both on the left, above their lines [TEAM, 2026-11-16: same side].
 * When the two lines are too close, the lower line's label goes below its line.
 */
export function refLabelY(yDes: number, yAvg: number | null): { des: number; avg: number } {
  const above = (v: number) => v - 4;
  const below = (v: number) => v + 12;
  if (yAvg === null || Math.abs(yAvg - yDes) >= 13) return { des: above(yDes), avg: above(yAvg ?? 0) };
  return yAvg > yDes ? { des: above(yDes), avg: below(yAvg) } : { des: below(yDes), avg: above(yAvg) };
}


export function TypeRow(p: Props) {
  // periods that overlap the window, also one that starts before it (drawn cut at the left edge),
  // so a week / month view does not start with a hole [user, 2026-11-30]
  const overlaps = (s: Date) => periodEnd(s, p.granularity) > p.window[0] && s < p.window[1];
  const rec = p.recorded.filter((r) => overlaps(r.start));
  const fc = p.forecast.filter((r) => overlaps(r.start));
  const ff = (p.flowForecast ?? []).filter((r) => overlaps(r.start));
  const lastAll = p.recorded.filter((r) => r.stock !== null).at(-1);
  const hoverRec = p.hovered ? rec.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const hoverFc = p.hovered ? fc.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const below = lastAll?.stock != null && lastAll.stock < p.desired;
  /** end of the data date: the gap sits here (same as TimePanel); a week / month around it is split */
  const cutAt = periodEnd(periodStart(p.asOf, "day"), "day");
  /** Week / Month: bars stay TOTALS per period (not averages: misleading, user 2026-11-30); a period
   *  with fewer days (the week of the data date, split in a recorded and a forecast part; the last
   *  forecast week) says "3 days" above its bars, so its lower bars are explained [user, 2026-11-30] */
  const perDay = p.granularity !== "day";
  const fcEndAt = p.forecast.length ? utcDay.offset(p.forecast.at(-1)!.through, 1) : cutAt;
  const fullDays = (s: Date) => utcDay.count(s, periodEnd(s, p.granularity));
  const recDays = (s: Date) => Math.max(1, utcDay.count(s, new Date(Math.min(periodEnd(s, p.granularity).getTime(), cutAt.getTime()))));
  const fcDays = (s: Date) => Math.max(1, utcDay.count(new Date(Math.max(s.getTime(), cutAt.getTime())),
    new Date(Math.min(periodEnd(s, p.granularity).getTime(), fcEndAt.getTime()))));
  const recV = (r: TypePeriod, k: "usage" | "donations") => r[k];
  const fcV = (f: FlowForecastPeriod, k: "usage" | "donations") => f[k];

  /** Compare overlay: for every period on the time axis (recorded and forecast part), the recorded stock
   *  of the period `back(s)` [user, 2026-12-07] */
  const cmp = p.compare ?? "none";
  const g = p.granularity;
  /** k = how many years back */
  const back = (s: Date, k: number): Date => (g === "month" ? utcMonth.offset(s, -12 * k) : utcDay.offset(s, -364 * k));
  type CmpPt = { s: Date; src: Date; v: number | null };
  /** one series per k; "years" keeps only the years back that have data in this window */
  const cmpSeries = (() => {
    if (cmp === "none") return [];
    const byStart = new Map(p.recorded.map((r) => [r.start.getTime(), r]));
    const ks = cmp === "years" ? Array.from({ length: MAX_YEARS_BACK }, (_, i) => i + 1) : [1];
    return ks.map((k) => {
      const pts: CmpPt[] = [];
      for (let s = periodStart(p.window[0], g); s < p.window[1]; s = periodEnd(s, g)) {
        const src = back(s, k);
        pts.push({ s, src, v: byStart.get(src.getTime())?.stock ?? null });
      }
      return { k, pts };
    }).filter((ser) => ser.pts.some((c) => c.v !== null));
  })();
  const cmpName = (k: number) => yearBackLabel(p.window, k);

  const stockMax = max([p.desired, p.average ?? 0, ...rec.map((r) => r.stock ?? 0), ...fc.map((f) => f.hi),
    ...cmpSeries.flatMap((ser) => ser.pts.map((c) => c.v ?? 0))]) ?? 1;
  const pct = (v: number) => `${Math.round((100 * v) / p.desired)} %`;

  /** numbers at the pointer (4.6.6 / 4.6.11); forecast only as a range (V4), in grey, without the
   *  accuracy info box [user, 2026-11-30] */
  const tooltip = (d: Date) => {
    const t = d.getTime();
    const r = rec.find((x) => x.start.getTime() === t);
    const f = fc.find((x) => x.start.getTime() === t);
    const fl = ff.find((x) => x.start.getTime() === t);
    if (!r && !f && !fl) return null;
    return (
      <dl>
        {r && r.stock !== null && <><dt>Stock</dt><dd>{r.stock} · {pct(r.stock)}</dd></>}
        {cmpSeries.map(({ k, pts }) => {
          const c = pts.find((x) => x.s.getTime() === t);
          if (!c) return null;
          const diff = c.v !== null && r?.stock != null ? r.stock - c.v : null;
          return (
            <span key={k} style={{ display: "contents" }}>
              <dt><svg width="9" height="9" style={{ marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true">
                <rect width="9" height="9" rx="2" fill="var(--compare)" fillOpacity={cmp === "years" ? yearsBackOpacity(k) : 0.95} /></svg>
                {cmpName(k)}</dt>
              <dd>{c.v === null ? "no data" : `${c.v}${diff !== null ? ` (${diff > 0 ? "+" : ""}${diff})` : ""}`}
                <span className="muted"> · {COMPARE_FMT[g](c.src)}</span></dd>
            </span>
          );
        })}
        {r && <><dt><Swatch c="var(--usage)" />Used</dt><dd>{r.usage}</dd></>}
        {r && <><dt><Swatch c="var(--donations)" />Donated</dt><dd>{r.donations}</dd></>}
        {r && perDay && recDays(r.start) < fullDays(r.start) && <><dt className="muted">Days</dt><dd className="muted">{recDays(r.start)} of {fullDays(r.start)}</dd></>}
        {f && <><dt className="muted"><i>Stock probably</i></dt><dd className="muted"><i>{Math.round(f.lo)}–{Math.round(f.hi)}</i></dd></>}
        {fl && <><dt className="muted"><i><Swatch c="var(--fc)" />Used (forecast{r ? ", rest" : ""})</i></dt><dd className="muted"><i>{Math.round(fl.usageLo)}–{Math.round(fl.usageHi)}</i></dd></>}
        {fl && <><dt className="muted"><i><Swatch c="var(--fc-2)" />Donated (forecast{r ? ", rest" : ""})</i></dt><dd className="muted"><i>{Math.round(fl.donationsLo)}–{Math.round(fl.donationsHi)}</i></dd></>}
        {fl && perDay && fcDays(fl.start) < fullDays(fl.start) && <><dt className="muted"><i>Forecast days</i></dt><dd className="muted"><i>{fcDays(fl.start)} of {fullDays(fl.start)}</i></dd></>}
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
  };
  /** values of a marked range (TEAM, 2026-11-16) */
  const rangeTip = (r: TimeRange) => {
    const inR = rec.filter((x) => inRange(x.start, r));
    const st = inR.flatMap((x) => (x.stock === null ? [] : [x.stock]));
    // forecast periods in the range (a week / month around the data date has both)
    const fR = fc.filter((x) => inRange(x.start, r));
    const flR = ff.filter((x) => inRange(x.start, r));
    if (!inR.length && !fR.length && !flR.length) return null;
    const fsum = (k: keyof Omit<FlowForecastPeriod, "start">) => Math.round(flR.reduce((s, x) => s + x[k], 0));
    const sum = (k: "usage" | "donations") => inR.reduce((s, x) => s + x[k], 0);
    const fEnd = fR.at(-1);
    const fLow = fR.reduce<ForecastPeriod | undefined>((m, x) => (!m || x.mid < m.mid ? x : m), undefined);
    const fBelow = fR.filter((x) => x.mid < p.desired).length;
    return (
      <dl>
        {st.length > 0 && <><dt>Stock</dt><dd>{st[0]} → {st.at(-1)}</dd></>}
        {st.length > 0 && <><dt>Low · High</dt><dd>{Math.min(...st)} · {Math.max(...st)}</dd></>}
        {/* "Average (%)": units, then % of desired in brackets [user, 2026-12-07; was "Average  233 · 77 %"] */}
        {st.length > 0 && <><dt>Average (%)</dt><dd>{Math.round(st.reduce((a, b) => a + b, 0) / st.length)} ({pct(st.reduce((a, b) => a + b, 0) / st.length)})</dd></>}
        {inR.length > 0 && <>
          <dt><Swatch c="var(--usage)" />Used</dt><dd>{sum("usage")}</dd>
          <dt><Swatch c="var(--donations)" />Donated</dt><dd>{sum("donations")}</dd>
          <dt>Difference</dt>{/* was "Net" [user, 2026-12-07] */}<dd>{sum("donations") - sum("usage") > 0 ? "+" : ""}{sum("donations") - sum("usage")}</dd>
        </>}
        {/* forecast only as ranges, in italics like the pop-up (V4) */}
        {fEnd && <><dt><i>Forecast at end</i></dt><dd><i>{Math.round(fEnd.lo)}–{Math.round(fEnd.hi)}</i></dd></>}
        {fLow && fR.length > 1 && <><dt><i>Forecast lowest</i></dt><dd><i>{Math.round(fLow.lo)}–{Math.round(fLow.hi)}</i></dd></>}
        {flR.length > 0 && <><dt><i><Swatch c="var(--fc)" />Used (forecast)</i></dt><dd><i>{fsum("usageLo")}–{fsum("usageHi")}</i></dd></>}
        {flR.length > 0 && <><dt><i><Swatch c="var(--fc-2)" />Donated (forecast)</i></dt><dd><i>{fsum("donationsLo")}–{fsum("donationsHi")}</i></dd></>}
        {fR.length > 0 && <><dt><i>Below desired</i></dt><dd><i>{fBelow} of {fR.length} {unit}{fR.length === 1 ? "" : "s"}</i></dd></>}
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
  };
  // recorded and forecast bars are never stacked (a split period has them on both sides of the gap)
  const flowMax = max([...rec.flatMap((r) => [recV(r, "usage"), recV(r, "donations")]), ...ff.flatMap((f) => [fcV(f, "usage"), fcV(f, "donations")])]) ?? 1;
  const unit = p.granularity === "day" ? "day" : p.granularity === "week" ? "week" : "month";

  // each item after "·" starts with a capital: "Desired", "Used", "Donated" [user, 2026-12-07]
  let readout = `Stock ${lastAll?.stock ?? "–"} · Desired ${p.desired}`;
  if (hoverFc && !hoverRec) readout = `Forecast: stock probably ${Math.round(hoverFc.lo)}–${Math.round(hoverFc.hi)} · Desired ${p.desired}`;
  else if (hoverRec)
    readout = `Stock ${hoverRec.stock ?? "–"} · Used ${hoverRec.usage} · Donated ${hoverRec.donations}`;

  return (
    <div className={`card report${p.flash ? " flash" : ""}`} id={p.id}>
      <div className="rowhead">
        <span>
          <span className="bt">{p.bloodType}</span>{" "}
          {/* same triangle as the overview: filled = below, hollow = below but usually is (TEAM, 2026-11-17) */}
          {below && (
            <span className={`below-tag${p.usuallyBelow ? " usual" : ""}`}
              title={p.usuallyBelow ? "Below desired, as on at least 90 % of the days in the last 12 months" : "Below desired"}>
              <svg width="11" height="9" aria-hidden="true"><path d={p.usuallyBelow ? "M1,1.2 L10,1.2 L5.5,8 Z" : "M0,0.5 L11,0.5 L5.5,9 Z"}
                fill={p.usuallyBelow ? "none" : "var(--below)"} stroke="var(--below)" strokeWidth={p.usuallyBelow ? 1.4 : 0} /></svg>
              below
            </span>
          )}
        </span>
        <span className="readout">{readout}</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />

      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush}
        onClickPeriod={p.onClickPeriod} onBack={p.onBack} tooltip={tooltip} rangeTip={rangeTip}
        onZoomMarked={p.onZoomMarked} onClearMarked={p.onClearMarked}
        height={CHART_H} padBottom={PAD_BOTTOM} gap={GAP}
        nowSegments={[[SPLIT.sTop - 8, SPLIT.sBase], [SPLIT.bTop - 8, CHART_H - MARGIN.top - MARGIN.bottom - PAD_BOTTOM]]}
        label={`${p.bloodType}: stock, and used / donated`}>
        {(x, h, cut) => {
          // right edge of the plot (the last range value: with a gap the scale has four)
          const x1 = x.range().at(-1) ?? 0;
          const y = scaleLinear().domain([0, stockMax * 1.08]).range([SPLIT.sBase, SPLIT.sTop]).nice();
          const yBar = scaleLinear().domain([0, flowMax]).range([h, SPLIT.bTop]).nice();
          // panels run (almost) the full width of the svg, into the margins
          const px = -MARGIN.left + PANEL_INSET;
          const pw = x1 + MARGIN.left + MARGIN.right - 2 * PANEL_INSET;
          const titleX = px + 12;
          /** with the gap: each panel is cut in two rounded panels, recorded | forecast, 4 px into the gap */
          const pEnd = px + pw;
          const pSplit = cut ? [cut[0] + PANEL_INSET, cut[1] - PANEL_INSET] as const : null;
          const titleStyle = { fill: "var(--ink)", fontSize: 11.5, fontWeight: 600 } as const;
          /** x span of a period's recorded part: ends at the gap (a week / month around the data date
           *  only shows its recorded days left of the gap) [user, 2026-11-30] */
          const recSpan = (s: Date): [number, number] => {
            const b = x(periodEnd(s, p.granularity));
            return [Math.max(0, x(s)), cut ? Math.min(b, cut[0]) : b];
          };
          /** "3 days" above a bar pair whose period part has fewer days than a full week / month */
          const daysLabel = (span: [number, number], days: number, full: number, top: number, key: string, muted: boolean) =>
            perDay && days < full ? (
              <text key={key} x={(span[0] + span[1]) / 2} y={top - 5} textAnchor="middle"
                style={{ fontSize: 10, fontStyle: "italic", fill: muted ? "var(--muted)" : "var(--ink-2)" }}>{days} {days === 1 ? "day" : "days"}</text>
            ) : null;
          /** x span of a period's forecast part: starts right of the gap (the rest of a split period) */
          // clamped to the plot: a month that runs past the window end stops at the edge [user, 2026-11-30]
          const fcSpan = (s: Date): [number, number] => [cut ? Math.max(x(s), cut[1]) : x(s), Math.min(x1, x(periodEnd(s, p.granularity)))];
          const recLine = line<TypePeriod>()
            .defined((d) => d.stock !== null)
            .x((d) => { const [a, b] = recSpan(d.start); return (a + b) / 2; })
            .y((d) => y(d.stock ?? 0));
          // Forecast as its own part, not joined to the last recorded point [user, 2026-11-30]
          const fcPts = fc.filter((f) => periodEnd(f.start, p.granularity) > cutAt);
          const fx = (d: { start: Date }) => { const [a, b] = fcSpan(d.start); return (a + b) / 2; };
          /** points of the forecast range; ONE period (e.g. Month) is drawn across its span, not as a line */
          const fcDraw = fcPts.length === 1
            ? fcSpan(fcPts[0]!.start).map((xx) => ({ ...fcPts[0]!, xx }))
            : fcPts.map((f) => ({ ...f, xx: fx(f) }));
          const band = area<(typeof fcDraw)[number]>().x((d) => d.xx).y0((d) => y(d.lo)).y1((d) => y(d.hi));
          const yDes = y(p.desired);
          const ly = refLabelY(yDes, p.average === null ? null : y(p.average));

          // usage + donations always as bars (Bars / Lines switch removed, TEAM 2026-11-16)
          const bars = rec.map((r) => {
                const span = recSpan(r.start);
                const [u, d] = groupedBars(...span, 2);
                if (!u || !d) return null;
                const vu = recV(r, "usage");
                const vd = recV(r, "donations");
                // square tops, no rounded corners: the top edge is the value [user, 2026-11-23]
                return (
                  <g key={r.start.getTime()}>
                    <rect x={u.x} width={u.w} y={yBar(vu)} height={h - yBar(vu)} fill="var(--usage)" />
                    <rect x={d.x} width={d.w} y={yBar(vd)} height={h - yBar(vd)} fill="var(--donations)" />
                    {daysLabel(span, recDays(r.start), fullDays(r.start), Math.min(yBar(vu), yBar(vd)), "n", false)}
                  </g>
                );
              });

          // used / donated ahead: the same grouped bars in grey, not blurred [user, 2026-11-30, sketch B;
          // was blurred in colour, TEAM 2026-11-17]. A period that is partly recorded (the week / month of
          // the data date) shows its forecast rest here, right of the gap, not stacked on the recorded bar
          // [user, 2026-11-30: the stacked mix was confusing].
          const fBars = ff.map((f) => {
            const span = fcSpan(f.start);
            const [u, d] = groupedBars(...span, 2);
            if (!u || !d) return null;
            const vu = fcV(f, "usage");
            const vd = fcV(f, "donations");
            return (
              <g key={`f-${f.start.getTime()}`}>
                <rect x={u.x} width={u.w} y={yBar(vu)} height={h - yBar(vu)} fill="var(--fc)" />
                <rect x={d.x} width={d.w} y={yBar(vd)} height={h - yBar(vd)} fill="var(--fc-2)" />
                {daysLabel(span, fcDays(f.start), fullDays(f.start), Math.min(yBar(vu), yBar(vd)), "n", true)}
              </g>
            );
          });

          return (
            <>
              {/* two faint panels with plain card between them (sketch A3); with the gap, each is split
                  into a recorded and a forecast panel (sketch D, docs/sketches/type-forecast-split.html) */}
              {([[SPLIT.p1Top, SPLIT.sBase + 14], [SPLIT.p2Top, h + 26]] as const).map(([t, b]) => pSplit ? (
                <g key={t}>
                  <rect x={px} y={t} width={pSplit[0] - px} height={b - t} rx={8} fill="var(--panel)" />
                  <rect x={pSplit[1]} y={t} width={pEnd - pSplit[1]} height={b - t} rx={8} fill="var(--panel)" />
                </g>
              ) : <rect key={t} x={px} y={t} width={pw} height={b - t} rx={8} fill="var(--panel)" />)}
              <text x={titleX} y={SPLIT.sTitle} style={titleStyle}>Stock (units)</text>{/* no "· recorded" [user, 2026-12-07] */}
              <text x={titleX} y={SPLIT.bTitle} style={titleStyle}>Used · Donated (units per {unit})</text>{/* capital D [user, 2026-12-07] */}
              {cut && x1 - cut[1] > 50 && <>
                <text x={cut[1] + 8} y={SPLIT.sTitle} style={{ ...titleStyle, fill: "var(--muted)" }}>Forecast</text>
                <text x={cut[1] + 8} y={SPLIT.bTitle} style={{ ...titleStyle, fill: "var(--muted)" }}>Forecast</text>
              </>}
              <YAxis y={y} width={x1} />
              <line x1={0} x2={x1} y1={SPLIT.sBase} y2={SPLIT.sBase} stroke="var(--axis)" />
              <YAxis y={yBar} width={x1} ticks={3} />
              {bars}
              {fBars}
              {/* desired stock: crisp dashed line, only use of dashes (V5) */}
              <line x1={0} x2={x1} y1={yDes} y2={yDes} stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.2} />
              {/* average stock (4.6.5): thin solid muted line, not dashed (V5), not blurred (V3) */}
              {p.average !== null && (
                <>
                  {/* average of the recorded days: only over the recorded part */}
                  <line x1={0} x2={cut ? cut[0] : x1} y1={y(p.average)} y2={y(p.average)} stroke="var(--avg)" strokeWidth={1} />
                </>
              )}
              {/* Compare overlay: earlier stock as a solid purple line (dashes are kept for "desired", V5),
                  under the white gap so it breaks there like the rest [user, 2026-12-07] */}
              {cmpSeries.length > 0 && (() => {
                const cx = (c: CmpPt) => {
                  const span = c.s < cutAt ? recSpan(c.s) : fcSpan(c.s);
                  return (span[0] + span[1]) / 2;
                };
                const gen = line<CmpPt>().defined((c) => c.v !== null).x(cx).y((c) => y(c.v ?? 0));
                // oldest first, so the most recent year is drawn on top
                return [...cmpSeries].reverse().map(({ k, pts }) => (
                  <path key={k} d={gen(pts) ?? ""} fill="none" stroke="var(--compare)" strokeWidth={1.8}
                    strokeOpacity={cmp === "years" ? yearsBackOpacity(k) : 0.95} />
                ));
              })()}
              {/* white gap between the two panels: plain card over the gridlines and lines running through it */}
              {pSplit && <rect x={pSplit[0]} width={pSplit[1] - pSplit[0]} y={SPLIT.p1Top - 1} height={h + 28 - SPLIT.p1Top} fill="var(--surface)" />}
              {/* forecast stock: only the grey range where it will probably be, no middle line (sketch D) */}
              {fcPts.length > 0 && (
                <path d={band(fcDraw) ?? ""} fill="var(--fc-band)" stroke="var(--fc)" strokeWidth={0.8} />
              )}
              {/* stock line on top, with a surface halo so it stays readable over bars */}
              <path d={recLine(rec) ?? ""} fill="none" stroke="var(--surface)" strokeWidth={5} />
              <path d={recLine(rec) ?? ""} fill="none" stroke="var(--stock)" strokeWidth={2} />
              {/* average label last, with a surface halo, so the stock line never runs through it */}
              {p.average !== null && (
                <text x={4} y={ly.avg} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">average {Math.round(p.average)}</text>
              )}
              <text x={4} y={ly.des} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">desired {p.desired}</text>
            </>
          );
        }}
      </TimePanel>
    </div>
  );
}
