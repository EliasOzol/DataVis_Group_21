/**
 * Compatibility view, one recipient group (SPEC 4.5): stacked areas of the stock
 * that could cover this group, one layer per compatible donor type.
 * Layer order is fixed for all charts: most stable type at the bottom, spikiest
 * on top, so spikes only move the top edge [TEAM, 2026-11-12].
 * Identity: colour + direct label at the right end of each layer (V6).
 * Desired stock of the recipient's own type: dashed line (V5). Recorded stock as layers.
 * Forecast [user, 2026-11-30; sketch C of docs/sketches/compat-forecast-sketches.html; was blurred]:
 * its own panel after a white gap (as in the Per blood type charts), the same stacked layers but pale
 * in the donor colours with a dotted top edge, not joined to the recorded part, no blur.
 */
import { area, line, max, scaleLinear } from "d3";
import { inRange, periodEnd, periodStart } from "../data";
import { btColor, donorsFor, TEXTURED, type AllocatedPeriod, type CompatForecast, type CompatMode } from "../compatibility";
import type { BloodType, Granularity, TimeRange } from "../types";
import { MARGIN, TimePanel } from "./TimePanel";
import { refLabelY, Swatch } from "./TypeRow";
import { YAxis } from "./YAxis";
import { ZoomBar, type ZoomProps } from "./ZoomBar";

interface Props extends ZoomProps {
  id?: string;
  flash?: boolean;
  recipient: BloodType;
  /** all types, most stable first */
  order: readonly BloodType[];
  /** blood types switched on in the menu; the others are not drawn as layers (TEAM, 2026-11-13) */
  included: ReadonlySet<BloodType>;
  periods: readonly AllocatedPeriod[];
  /** demo forecast of this group's total (same split rule) */
  forecast: readonly CompatForecast[];
  mode: CompatMode;
  desired: number;
  width: number;
  window: TimeRange;
  granularity: Granularity;
  asOf: Date;
  hovered: Date | null;
  brush: TimeRange | null;
  onHover: (d: Date | null) => void;
  onBrush: (r: TimeRange | null) => void;
}

const LABEL_GAP = 12; // min px between direct labels
const GAP = 22; // white gap between the recorded and the forecast part (as in TypeRow)
const CHART_H = 248;
const PAD_BOTTOM = 10; // room under the date labels for the panels
const PLOT_TOP = 26; // room for the panel titles
const PANEL_INSET = 4;

interface Row { start: Date; est: boolean; v: number[]; cum: number[] }

export function CompatibilityRow(p: Props) {
  const allowed = new Set(donorsFor(p.recipient));
  const layers = p.order.filter((bt) => allowed.has(bt) && p.included.has(bt));
  /** compatible donors that are switched off in the menu */
  const leftOut = p.order.filter((bt) => allowed.has(bt) && !p.included.has(bt));
  const rows: Row[] = p.periods.filter((per) => inRange(per.start, p.window)).map((per) => {
    const v = layers.map((d) => per.alloc[p.recipient][d] ?? 0);
    const cum: number[] = [];
    v.reduce((s, x, i) => (cum[i] = s + x), 0);
    return { start: per.start, est: per.estimated, v, cum };
  });
  const total = (r: Row) => r.cum.at(-1) ?? 0;
  /** average of the total over the shown periods (4.6.22, like the average line per blood type) */
  const withData = rows.filter((r) => r.cum.length > 0);
  const average = withData.length ? withData.reduce((s, r) => s + total(r), 0) / withData.length : null;
  /** end of the data date: the gap sits here (same as TimePanel); a week / month around it is split */
  const cutAt = periodEnd(periodStart(p.asOf, "day"), "day");
  // every period with forecast days, incl. the rest of a split week / month (drawn right of the gap)
  const fc = p.forecast.filter((f) => inRange(f.start, p.window) && periodEnd(f.start, p.granularity) > cutAt);
  const yMax = max([p.desired, ...rows.map(total), ...fc.map((f) => f.hi)]) ?? 1;
  const hov = p.hovered ? rows.find((r) => r.start.getTime() === p.hovered!.getTime()) : undefined;
  const lastRow = rows.at(-1);
  const shown = hov ?? lastRow;
  const pct = (n: number) => `${Math.round((100 * n) / p.desired)} %`;

  /** each layer (top → bottom, like the stack) and the total, at the pointer (4.6.6) */
  const tooltip = (d: Date) => {
    const r = rows.find((x) => x.start.getTime() === d.getTime());
    const f = fc.find((x) => x.start.getTime() === d.getTime());
    if (!r && f) return (
      <dl>
        <dt><i>Forecast</i></dt><dd><i>{Math.round(f.lo)}–{Math.round(f.hi)}</i></dd>
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
    if (!r) return null;
    return (
      <dl>
        {layers.map((bt, i) => ({ bt, v: r.v[i] ?? 0 })).filter((l) => l.v >= 0.5).map((l) => (
          <span key={l.bt} style={{ display: "contents" }}>
            <dt><Swatch c={btColor(l.bt)} hatch={TEXTURED.has(l.bt) ? "texture" : undefined} />{l.bt}</dt><dd>{Math.round(l.v)}</dd>
          </span>
        ))}
        <dt><b>Total</b></dt><dd><b>{Math.round(total(r))}</b> · {pct(total(r))}</dd>
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
  };

  /** values of a marked range (TEAM, 2026-11-16) */
  const rangeTip = (r: TimeRange) => {
    const inR = rows.filter((x) => inRange(x.start, r));
    const fR = fc.filter((x) => inRange(x.start, r));
    if (!inR.length && !fR.length) return null;
    const t = inR.map(total);
    const avg = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;
    const fEnd = fR.at(-1);
    const fLow = fR.reduce<(typeof fR)[number] | undefined>((m, x) => (!m || x.mid < m.mid ? x : m), undefined);
    const fBelow = fR.filter((x) => x.mid < p.desired).length;
    return (
      <dl>
        {t.length > 0 && <>
          <dt>Total</dt><dd>{Math.round(t[0]!)} → {Math.round(t.at(-1)!)}</dd>
          <dt>Low · High</dt><dd>{Math.round(Math.min(...t))} · {Math.round(Math.max(...t))}</dd>
          {/* same as Per blood type [user, 2026-12-07] */}
          <dt>Average (%)</dt><dd>{Math.round(avg)} ({pct(avg)})</dd>
        </>}
        {/* forecast only as ranges, in italics like the pop-up (V4) */}
        {fEnd && <><dt><i>Forecast at end</i></dt><dd><i>{Math.round(fEnd.lo)}–{Math.round(fEnd.hi)}</i></dd></>}
        {fLow && fR.length > 1 && <><dt><i>Forecast lowest</i></dt><dd><i>{Math.round(fLow.lo)}–{Math.round(fLow.hi)}</i></dd></>}
        {fR.length > 0 && <><dt><i>Below desired</i></dt><dd><i>{fBelow} of {fR.length}</i></dd></>}
        <dt>Desired</dt><dd>{p.desired}</dd>
      </dl>
    );
  };
  const readout = shown
    ? `Total ${Math.round(total(shown))} · ${pct(total(shown))}`
    : "no data";

  return (
    <div className={`card report${p.flash ? " flash" : ""}`} id={p.id}>
      <div className="rowhead">
        <span>
          <span className="bt">{p.recipient}</span>{" "}
          <span className="readout">from {layers.length === 8 ? "all" : layers.join(", ")}
            {leftOut.length > 0 && ` · hidden: ${leftOut.join(", ")}`}</span>
        </span>
        <span className="readout">{readout}</span>
      </div>
      <ZoomBar zoomLabel={p.zoomLabel} onZoomOut={p.onZoomOut} />

      <TimePanel width={p.width} window={p.window} granularity={p.granularity} asOf={p.asOf}
        hovered={p.hovered} brush={p.brush} onHover={p.onHover} onBrush={p.onBrush}
        onClickPeriod={p.onClickPeriod} onBack={p.onBack} tooltip={tooltip} rangeTip={rangeTip}
        onZoomMarked={p.onZoomMarked} onClearMarked={p.onClearMarked}
        height={CHART_H} padBottom={PAD_BOTTOM} gap={GAP}
        label={`${p.recipient}: stock that could cover this group, stacked by donor type`}>
        {(x, h, cut) => {
          // right edge of the plot (the last range value: with a gap the scale has four)
          const x1 = x.range().at(-1) ?? 0;
          const y = scaleLinear().domain([0, yMax * 1.08]).range([h, PLOT_TOP]).nice();
          /** x span of a period's recorded part (ends at the gap) and of its forecast part (starts after it) */
          const recSpan = (st: Date): [number, number] => {
            const b = x(periodEnd(st, p.granularity));
            return [x(st), cut ? Math.min(b, cut[0]) : b];
          };
          // clamped to the plot: a month that runs past the window end stops at the edge [user, 2026-11-30]
          const fcSpan = (st: Date): [number, number] => [cut ? Math.max(x(st), cut[1]) : x(st), Math.min(x1, x(periodEnd(st, p.granularity)))];
          const px = (r: Row) => { const [a, b] = recSpan(r.start); return (a + b) / 2; };
          const fpx = (r: Row & { xx?: number }) => r.xx ?? (() => { const [a, b] = fcSpan(r.start); return (a + b) / 2; })();
          const fRows: Row[] = fc.map((f) => {
            const v = layers.map((d) => f.byDonor[d] ?? 0);
            const cum: number[] = [];
            v.reduce((s0, x0, i) => (cum[i] = s0 + x0), 0);
            return { start: f.start, est: true, v, cum };
          });
          /** forecast rows to draw; ONE period (e.g. Month) is drawn across its span, not as a line */
          const fDraw: (Row & { xx?: number })[] = fRows.length === 1
            ? fcSpan(fRows[0]!.start).map((xx) => ({ ...fRows[0]!, xx }))
            : fRows;
          // panels, as in the Per blood type charts: one per part, white gap between
          const pL = -MARGIN.left + PANEL_INSET;
          const pR = x1 + MARGIN.right - PANEL_INSET;
          const pSplit = cut ? [cut[0] + PANEL_INSET, cut[1] - PANEL_INSET] as const : null;
          const pTop = -6;
          const pBot = h + 26;
          const titleStyle = { fill: "var(--ink)", fontSize: 11.5, fontWeight: 600 } as const;
          const yDes = y(p.desired);
          const ly = refLabelY(yDes, average === null ? null : y(average));

          // direct labels at the last period shown (the last forecast one, else the last recorded one):
          // centre of each layer, pushed apart
          const lastShown = fRows.at(-1) ?? lastRow;
          const labels = lastShown
            ? layers.map((bt, i) => {
                const top = lastShown.cum[i] ?? 0;
                const bottom = top - (lastShown.v[i] ?? 0);
                return { bt, i, y: y((top + bottom) / 2), size: lastShown.v[i] ?? 0 };
              }).filter((l) => l.size > 0)
            : [];
          labels.sort((a, b) => b.y - a.y); // bottom first
          for (let k = 1; k < labels.length; k++) {
            const prev = labels[k - 1]!;
            const cur = labels[k]!;
            if (prev.y - cur.y < LABEL_GAP) cur.y = prev.y - LABEL_GAP;
          }
          const lastX = lastShown ? (fRows.length ? fpx(lastShown) : px(lastShown)) : 0;

          return (
            <>
              {pSplit ? (
                <>
                  <rect x={pL} y={pTop} width={pSplit[0] - pL} height={pBot - pTop} rx={8} fill="var(--panel)" />
                  <rect x={pSplit[1]} y={pTop} width={pR - pSplit[1]} height={pBot - pTop} rx={8} fill="var(--panel)" />
                </>
              ) : <rect x={pL} y={pTop} width={pR - pL} height={pBot - pTop} rx={8} fill="var(--panel)" />}
              <text x={pL + 12} y={12} style={titleStyle}>
                {/* just "Stock" on every chart [user, 2026-12-07; was "Stock that could cover X"] */}
                Stock
              </text>{/* no "· recorded" [user, 2026-12-07] */}
              {cut && x1 - cut[1] > 50 && <text x={cut[1] + 8} y={12} style={{ ...titleStyle, fill: "var(--muted)" }}>Forecast</text>}
              <YAxis y={y} width={x1} label="Stock" />
              {layers.map((bt, i) => {
                const a = area<Row>().x(px).y0((r) => y((r.cum[i] ?? 0) - (r.v[i] ?? 0))).y1((r) => y(r.cum[i] ?? 0));
                const d = a(rows) ?? "";
                return (
                  <g key={bt}>
                    <path d={d} fill={btColor(bt)} opacity={0.85} />
                    {TEXTURED.has(bt) && <path d={d} fill="url(#texture)" />}
                  </g>
                );
              })}
              {/* 2px surface gap between stacked layers */}
              {layers.map((bt, i) => (
                <path key={`gap-${bt}`} fill="none" stroke="var(--surface)" strokeWidth={1.5}
                  d={line<Row>().x(px).y((r) => y(r.cum[i] ?? 0))(rows) ?? ""} />
              ))}
              {/* desired stock of the recipient's own type: dashed, only use of dashes (V5) */}
              <line x1={0} x2={x1} y1={yDes} y2={yDes} stroke="var(--surface)" strokeWidth={4} />
              <line x1={0} x2={x1} y1={yDes} y2={yDes} stroke="var(--ink-2)" strokeDasharray="5 4" strokeWidth={1.4} />
              {/* average of the total (4.6.22): thin solid muted line, like the per-type charts (V5) */}
              {average !== null && (
                <>
                  {/* average of the recorded periods: only over the recorded part */}
                  <line x1={0} x2={cut ? cut[0] : x1} y1={y(average)} y2={y(average)} stroke="var(--surface)" strokeWidth={3} />
                  <line x1={0} x2={cut ? cut[0] : x1} y1={y(average)} y2={y(average)} stroke="var(--avg)" strokeWidth={1} />
                  <text x={4} y={ly.avg} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">average {Math.round(average)}</text>
                </>
              )}
              <text x={4} y={ly.des} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round" style={{ fill: "var(--ink-2)" }}>desired {p.desired}</text>{/* no type name, as on Per blood type [user, 2026-12-07] */}
              {/* white gap between the two panels: plain card over the gridlines and lines running through it */}
              {pSplit && <rect x={pSplit[0]} width={pSplit[1] - pSplit[0]} y={pTop - 1} height={pBot - pTop + 2} fill="var(--surface)" />}
              {/* forecast (sketch C): the same stacked layers, pale in the donor colours, each with a dotted
                  top edge in its colour; not joined to the recorded part, no blur [user, 2026-11-30] */}
              {fRows.length > 0 && (
                <>
                  {layers.map((bt, i) => (
                    <path key={`fc-${bt}`} fill={btColor(bt)} fillOpacity={0.28}
                      d={area<Row & { xx?: number }>().x(fpx).y0((r) => y((r.cum[i] ?? 0) - (r.v[i] ?? 0))).y1((r) => y(r.cum[i] ?? 0))(fDraw) ?? ""} />
                  ))}
                  {layers.map((bt, i) => (
                    <path key={`fct-${bt}`} fill="none" stroke={btColor(bt)} strokeWidth={1.6} strokeDasharray="1.5 3" strokeLinecap="round"
                      d={line<Row & { xx?: number }>().x(fpx).y((r) => y(r.cum[i] ?? 0))(fDraw) ?? ""} />
                  ))}
                </>
              )}
              {hov && (
                <line x1={px(hov)} x2={px(hov)} y1={0} y2={h} stroke="var(--ink-2)" strokeWidth={1} />
              )}
              {labels.map((l) => (
                <g key={`lab-${l.bt}`}>
                  {/* 4 px tighter, so "AB+" still fits the narrower right margin (48) [user, 2026-12-07] */}
                  <line x1={lastX} x2={x1 + 2} y1={y(((lastRow?.cum[l.i] ?? 0) * 2 - (lastRow?.v[l.i] ?? 0)) / 2)} y2={l.y}
                    stroke="var(--axis)" />
                  <rect x={x1 + 3} y={l.y - 4} width={8} height={8} rx={2} fill={btColor(l.bt)} />
                  {TEXTURED.has(l.bt) && <rect x={x1 + 3} y={l.y - 4} width={8} height={8} rx={2} fill="url(#texture)" />}
                  <text x={x1 + 13} y={l.y + 4} style={{ fill: "var(--ink)" }}>{l.bt}</text>
                </g>
              ))}
            </>
          );
        }}
      </TimePanel>
    </div>
  );
}
