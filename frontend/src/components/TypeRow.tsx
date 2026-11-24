/**
 * One blood type's "weather report": TWO charts in one box (SPEC 4.7.3, sketch A3 in
 * docs/sketches/split-chart-sketches.html) [TEAM, 2026-11-23, after the TA feedback; replaces the
 * overlaid DMI-style window of 4.6.32]. Stock on top, used / donated below, each on its own faint
 * panel with a title and its own left y-axis and gridlines, so every mark has one axis to be read
 * against. One time axis (the dates once, at the bottom) and one TimePanel, so hover, marking a
 * range, zoom and the pop-ups work across both parts.
 */
import { area, line, max, scaleLinear, type ScaleTime } from "d3";
import { groupedBars, inRange, periodEnd } from "../data";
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
}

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

const mid = (x: ScaleTime<number, number>, start: Date, g: Granularity) =>
  (x(start) + x(periodEnd(start, g))) / 2;

export function TypeRow(p: Props) {
  const rec = p.recorded.filter((r) => inRange(r.start, p.window));
  const fc = p.forecast.filter((r) => inRange(r.start, p.window));
  const ff = (p.flowForecast ?? []).filter((r) => inRange(r.start, p.window));
  const lastAll = p.recorded.filter((r) => r.stock !== null).at(-1);
  const last = rec.filter((r) => r.stock !== null).at(-1);
  const hoverRec = p.hovered ? rec.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const hoverFc = p.hovered ? fc.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const below = lastAll?.stock != null && lastAll.stock < p.desired;

  const stockMax = max([p.desired, p.average ?? 0, ...rec.map((r) => r.stock ?? 0), ...fc.map((f) => f.hi)]) ?? 1;
  const pct = (v: number) => `${Math.round((100 * v) / p.desired)} %`;

  /** numbers at the pointer (4.6.6 / 4.6.11); forecast only as a range (V4) */
  /** measured accuracy for a forecast period: by the days between the last recorded day and
   *  the period's last forecast day (TEAM, 2026-11-16: show how accurate the forecast is) */
  const accFor = (f: ForecastPeriod): ForecastAccuracy | undefined => {
    if (!p.accuracy?.length) return undefined;
    const h = Math.max(1, Math.round((f.through.getTime() - p.asOf.getTime()) / 86_400_000));
    return p.accuracy.find((a) => a.h === h) ?? p.accuracy.at(-1);
  };
  const tooltip = (d: Date) => {
    const t = d.getTime();
    const r = rec.find((x) => x.start.getTime() === t);
    const f = fc.find((x) => x.start.getTime() === t);
    const fl = ff.find((x) => x.start.getTime() === t);
    if (!r && !f && !fl) return null;
    return (
      <dl>
        {r && r.stock !== null && <><dt>Stock</dt><dd>{r.stock}{r.stockEst ? " ~" : ""} · {pct(r.stock)}</dd></>}
        {r && <><dt><Swatch c="var(--usage)" />Used</dt><dd>{r.usage}{r.usageEst ? " ~" : ""}</dd></>}
        {r && <><dt><Swatch c="var(--donations)" />Donated</dt><dd>{r.donations}{r.donationsEst ? " ~" : ""}</dd></>}
        {f && <><dt><i>Forecast</i></dt><dd><i>{Math.round(f.lo)}–{Math.round(f.hi)}</i></dd></>}
        {fl && <><dt><i><Swatch c="var(--usage)" />Used{r ? " (rest, ahead)" : " (ahead)"}</i></dt><dd><i>{Math.round(fl.usageLo)}–{Math.round(fl.usageHi)}</i></dd></>}
        {fl && <><dt><i><Swatch c="var(--donations)" />Donated{r ? " (rest, ahead)" : " (ahead)"}</i></dt><dd><i>{Math.round(fl.donationsLo)}–{Math.round(fl.donationsHi)}</i></dd></>}
        {f && accFor(f) && (() => {
          const a = accFor(f)!;
          return (
            <>
              <dt className="muted">Typical error ({a.h} d ahead)</dt><dd className="muted">±{Math.round(a.mae)} · {pct(a.mae)}</dd>
              <dt className="muted">Real value in range</dt><dd className="muted">{Math.round(a.coverage)} % of past tests</dd>
              <dt className="muted">vs "no change"</dt><dd className="muted">{a.skill >= 0 ? "better" : "worse"} by {Math.abs(Math.round(a.skill * 100))} %</dd>
            </>
          );
        })()}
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
    const est = inR.some((x) => x.estimated) ? " ~" : "";
    const fEnd = fR.at(-1);
    const fLow = fR.reduce<ForecastPeriod | undefined>((m, x) => (!m || x.mid < m.mid ? x : m), undefined);
    const fBelow = fR.filter((x) => x.mid < p.desired).length;
    return (
      <dl>
        {st.length > 0 && <><dt>Stock</dt><dd>{st[0]} → {st.at(-1)}</dd></>}
        {st.length > 0 && <><dt>Low · high</dt><dd>{Math.min(...st)} · {Math.max(...st)}</dd></>}
        {st.length > 0 && <><dt>Average</dt><dd>{Math.round(st.reduce((a, b) => a + b, 0) / st.length)} · {pct(st.reduce((a, b) => a + b, 0) / st.length)}</dd></>}
        {inR.length > 0 && <>
          <dt><Swatch c="var(--usage)" />Used</dt><dd>{sum("usage")}{est}</dd>
          <dt><Swatch c="var(--donations)" />Donated</dt><dd>{sum("donations")}{est}</dd>
          <dt>Net</dt><dd>{sum("donations") - sum("usage") > 0 ? "+" : ""}{sum("donations") - sum("usage")}</dd>
        </>}
        {/* forecast only as ranges, in italics like the pop-up (V4) */}
        {fEnd && <><dt><i>Forecast at end</i></dt><dd><i>{Math.round(fEnd.lo)}–{Math.round(fEnd.hi)}</i></dd></>}
        {fLow && fR.length > 1 && <><dt><i>Forecast lowest</i></dt><dd><i>{Math.round(fLow.lo)}–{Math.round(fLow.hi)}</i></dd></>}
        {flR.length > 0 && <><dt><i><Swatch c="var(--usage)" />Used ahead</i></dt><dd><i>{fsum("usageLo")}–{fsum("usageHi")}</i></dd></>}
        {flR.length > 0 && <><dt><i><Swatch c="var(--donations)" />Donated ahead</i></dt><dd><i>{fsum("donationsLo")}–{fsum("donationsHi")}</i></dd></>}
        {fR.length > 0 && <><dt><i>Below desired</i></dt><dd><i>{fBelow} of {fR.length} {unit}{fR.length === 1 ? "" : "s"}</i></dd></>}
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
  };
  const flowMax = max([...rec.flatMap((r) => [r.usage, r.donations]), ...ff.map((f) => {
    const r = rec.find((x) => x.start.getTime() === f.start.getTime());
    return Math.max((r?.usage ?? 0) + f.usage, (r?.donations ?? 0) + f.donations);
  })]) ?? 1;
  const unit = p.granularity === "day" ? "day" : p.granularity === "week" ? "week" : "month";

  let readout = `Stock ${lastAll?.stock ?? "–"} · desired ${p.desired}`;
  if (hoverFc && !hoverRec) readout = `Forecast ${Math.round(hoverFc.mid)} (${Math.round(hoverFc.lo)}–${Math.round(hoverFc.hi)}) · desired ${p.desired}`;
  else if (hoverRec)
    readout = `Stock ${hoverRec.stock ?? "–"}${hoverRec.stockEst ? "~" : ""} · used ${hoverRec.usage}${hoverRec.usageEst ? "~" : ""} · donated ${hoverRec.donations}${hoverRec.donationsEst ? "~" : ""}`;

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
        height={CHART_H} padBottom={PAD_BOTTOM}
        nowSegments={[[SPLIT.sTop - 8, SPLIT.sBase], [SPLIT.bTop - 8, CHART_H - MARGIN.top - MARGIN.bottom - PAD_BOTTOM]]}
        label={`${p.bloodType}: stock, and used / donated`}>
        {(x, h) => {
          const x1 = x.range()[1] ?? 0;
          const y = scaleLinear().domain([0, stockMax * 1.08]).range([SPLIT.sBase, SPLIT.sTop]).nice();
          const yBar = scaleLinear().domain([0, flowMax]).range([h, SPLIT.bTop]).nice();
          // panels run (almost) the full width of the svg, into the margins
          const px = -MARGIN.left + PANEL_INSET;
          const pw = x1 + MARGIN.left + MARGIN.right - 2 * PANEL_INSET;
          const titleX = px + 12;
          const titleStyle = { fill: "var(--ink)", fontSize: 11.5, fontWeight: 600 } as const;
          const recLine = line<TypePeriod>()
            .defined((d) => d.stock !== null)
            .x((d) => mid(x, d.start, p.granularity))
            .y((d) => y(d.stock ?? 0));
          // Forecast starts from the last recorded point so the two connect.
          const fcPts = last && fc.length
            ? [{ start: last.start, mid: last.stock ?? 0, lo: last.stock ?? 0, hi: last.stock ?? 0 }, ...fc]
            : fc;
          const fx = (d: { start: Date }) => mid(x, d.start, p.granularity);
          const band = area<(typeof fcPts)[number]>().x(fx).y0((d) => y(d.lo)).y1((d) => y(d.hi));
          const fcLine = line<(typeof fcPts)[number]>().x(fx).y((d) => y(d.mid));
          const yDes = y(p.desired);
          const ly = refLabelY(yDes, p.average === null ? null : y(p.average));

          // usage + donations always as bars (Bars / Lines switch removed, TEAM 2026-11-16)
          const bars = rec.map((r) => {
                const [u, d] = groupedBars(x(r.start), x(periodEnd(r.start, p.granularity)), 2);
                if (!u || !d) return null;
                // square tops, no rounded corners: the top edge is the value [user, 2026-11-23]
                return (
                  <g key={r.start.getTime()}>
                    <rect x={u.x} width={u.w} y={yBar(r.usage)} height={h - yBar(r.usage)} fill="var(--usage)" />
                    <rect x={d.x} width={d.w} y={yBar(r.donations)} height={h - yBar(r.donations)} fill="var(--donations)" />
                  </g>
                );
              });

          // used / donated ahead: the same grouped bars, blurred as ONE group like the future booking
          // bars (TEAM, 2026-11-17). A period that is partly recorded (the week / month of the data
          // date) gets the rest of the period stacked on top of its recorded bar.
          const fBars = ff.map((f) => {
            const [u, d] = groupedBars(x(f.start), x(periodEnd(f.start, p.granularity)), 2);
            if (!u || !d) return null;
            const r = rec.find((x0) => x0.start.getTime() === f.start.getTime());
            const u0 = r?.usage ?? 0;
            const d0 = r?.donations ?? 0;
            return (
              <g key={`f-${f.start.getTime()}`}>
                <rect x={u.x} width={u.w} y={yBar(u0 + f.usage)} height={yBar(u0) - yBar(u0 + f.usage)} fill="var(--usage)" />
                <rect x={d.x} width={d.w} y={yBar(d0 + f.donations)} height={yBar(d0) - yBar(d0 + f.donations)} fill="var(--donations)" />
              </g>
            );
          });

          return (
            <>
              {/* two faint panels with plain card between them (sketch A3) */}
              <rect x={px} y={SPLIT.p1Top} width={pw} height={SPLIT.sBase + 14 - SPLIT.p1Top} rx={8} fill="var(--panel)" />
              <rect x={px} y={SPLIT.p2Top} width={pw} height={h + 26 - SPLIT.p2Top} rx={8} fill="var(--panel)" />
              <text x={titleX} y={SPLIT.sTitle} style={titleStyle}>Stock (units)</text>
              <text x={titleX} y={SPLIT.bTitle} style={titleStyle}>Used · donated (units per {unit})</text>
              <YAxis y={y} width={x1} />
              <line x1={0} x2={x1} y1={SPLIT.sBase} y2={SPLIT.sBase} stroke="var(--axis)" />
              <YAxis y={yBar} width={x1} ticks={3} />
              {bars}
              {fBars.length > 0 && <g filter="url(#blur-soft)" opacity={0.55}>{fBars}</g>}
              {/* desired stock: crisp dashed line, only use of dashes (V5) */}
              <line x1={0} x2={x1} y1={yDes} y2={yDes} stroke="var(--desired)" strokeDasharray="5 4" strokeWidth={1.2} />
              {/* average stock (4.6.5): thin solid muted line, not dashed (V5), not blurred (V3) */}
              {p.average !== null && (
                <>
                  <line x1={0} x2={x1} y1={y(p.average)} y2={y(p.average)} stroke="var(--avg)" strokeWidth={1} />
                </>
              )}
              {/* forecast: blurred band + blurred line, never solid (V3) */}
              {fc.length > 0 && (
                <>
                  <path d={band(fcPts) ?? ""} fill="var(--stock)" opacity={0.18} filter="url(#blur-soft)" />
                  <path d={fcLine(fcPts) ?? ""} fill="none" stroke="var(--stock)" strokeWidth={2} opacity={0.75} filter="url(#blur-line)" />
                </>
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
