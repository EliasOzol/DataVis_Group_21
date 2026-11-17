/**
 * Compatibility view, one recipient group (SPEC 4.5): stacked areas of the stock
 * that could cover this group, one layer per compatible donor type.
 * Layer order is fixed for all charts: most stable type at the bottom, spikiest
 * on top, so spikes only move the top edge [TEAM, 2026-11-12].
 * Identity: colour + direct label at the right end of each layer (V6).
 * Desired stock of the recipient's own type: dashed line (V5). Recorded stock as layers;
 * the forecast as the same stacked layers, blurred like the future booking bars (TEAM 2026-11-17),
 * with the range of the total as a soft band behind them (V3/V4).
 */
import { area, line, max, scaleLinear, type ScaleTime } from "d3";
import { inRange, periodEnd } from "../data";
import { btColor, donorsFor, TEXTURED, type AllocatedPeriod, type CompatForecast, type CompatMode } from "../compatibility";
import type { BloodType, Granularity, TimeRange } from "../types";
import { TimePanel } from "./TimePanel";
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

const mid = (x: ScaleTime<number, number>, start: Date, g: Granularity) =>
  (x(start) + x(periodEnd(start, g))) / 2;

const LABEL_GAP = 12; // min px between direct labels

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
  const fc = p.forecast.filter((f) => inRange(f.start, p.window) && (!rows.length || f.start > rows.at(-1)!.start));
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
        <dt>Desired {p.recipient}</dt><dd>{p.desired}</dd>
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
        <dt><b>Total</b></dt><dd><b>{Math.round(total(r))}{r.est ? " ~" : ""}</b> · {pct(total(r))}</dd>
        <dt>Desired {p.recipient}</dt><dd>{p.desired}</dd>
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
          <dt>Low · high</dt><dd>{Math.round(Math.min(...t))} · {Math.round(Math.max(...t))}</dd>
          <dt>Average</dt><dd>{Math.round(avg)} · {pct(avg)}</dd>
        </>}
        {/* forecast only as ranges, in italics like the pop-up (V4) */}
        {fEnd && <><dt><i>Forecast at end</i></dt><dd><i>{Math.round(fEnd.lo)}–{Math.round(fEnd.hi)}</i></dd></>}
        {fLow && fR.length > 1 && <><dt><i>Forecast lowest</i></dt><dd><i>{Math.round(fLow.lo)}–{Math.round(fLow.hi)}</i></dd></>}
        {fR.length > 0 && <><dt><i>Below desired</i></dt><dd><i>{fBelow} of {fR.length}</i></dd></>}
        <dt>Desired {p.recipient}</dt><dd>{p.desired}</dd>
      </dl>
    );
  };
  const readout = shown
    ? `Total ${Math.round(total(shown))}${shown.est ? "~" : ""} · ${pct(total(shown))}`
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
        height={230} label={`${p.recipient}: stock that could cover this group, stacked by donor type`}>
        {(x, h) => {
          const x1 = x.range()[1] ?? 0;
          const y = scaleLinear().domain([0, yMax * 1.08]).range([h, 0]).nice();
          const px = (r: Row) => mid(x, r.start, p.granularity);
          const yDes = y(p.desired);
          const ly = refLabelY(yDes, average === null ? null : y(average));

          // direct labels at the last period: centre of each layer, pushed apart
          const labels = lastRow
            ? layers.map((bt, i) => {
                const top = lastRow.cum[i] ?? 0;
                const bottom = top - (lastRow.v[i] ?? 0);
                return { bt, i, y: y((top + bottom) / 2), size: lastRow.v[i] ?? 0 };
              }).filter((l) => l.size > 0)
            : [];
          labels.sort((a, b) => b.y - a.y); // bottom first
          for (let k = 1; k < labels.length; k++) {
            const prev = labels[k - 1]!;
            const cur = labels[k]!;
            if (prev.y - cur.y < LABEL_GAP) cur.y = prev.y - LABEL_GAP;
          }
          const lastX = lastRow ? px(lastRow) : 0;

          return (
            <>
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
                  <line x1={0} x2={x1} y1={y(average)} y2={y(average)} stroke="var(--surface)" strokeWidth={3} />
                  <line x1={0} x2={x1} y1={y(average)} y2={y(average)} stroke="var(--avg)" strokeWidth={1} />
                  <text x={4} y={ly.avg} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">average {Math.round(average)}</text>
                </>
              )}
              <text x={4} y={ly.des} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke" strokeLinejoin="round" style={{ fill: "var(--ink-2)" }}>desired {p.recipient} {p.desired}</text>
              {/* forecast: the stacked layers continue from the last recorded period, blurred as ONE
                  group like the future booking bars (TEAM, 2026-11-17), never solid (V3); the range of
                  the total stays as a soft band behind them (V4) */}
              {fc.length > 0 && (() => {
                const fRows: Row[] = fc.map((f) => {
                  const v = layers.map((d) => f.byDonor[d] ?? 0);
                  const cum: number[] = [];
                  v.reduce((s, x, i) => (cum[i] = s + x), 0);
                  return { start: f.start, est: true, v, cum };
                });
                const pts = lastRow ? [lastRow, ...fRows] : fRows;
                const band = lastRow ? [{ start: lastRow.start, lo: total(lastRow), hi: total(lastRow) }, ...fc] : [...fc];
                const fx = (d: { start: Date }) => mid(x, d.start, p.granularity);
                return (
                  <>
                    <path d={area<(typeof band)[number]>().x(fx).y0((d) => y(d.lo)).y1((d) => y(d.hi))(band) ?? ""}
                      fill="var(--stock)" opacity={0.12} filter="url(#blur-soft)" />
                    <g filter="url(#blur-soft)" opacity={0.55}>
                      {layers.map((bt, i) => (
                        <path key={`fc-${bt}`} fill={btColor(bt)}
                          d={area<Row>().x(px).y0((r) => y((r.cum[i] ?? 0) - (r.v[i] ?? 0))).y1((r) => y(r.cum[i] ?? 0))(pts) ?? ""} />
                      ))}
                    </g>
                  </>
                );
              })()}
              {hov && (
                <line x1={px(hov)} x2={px(hov)} y1={0} y2={h} stroke="var(--ink-2)" strokeWidth={1} />
              )}
              {labels.map((l) => (
                <g key={`lab-${l.bt}`}>
                  <line x1={lastX} x2={x1 + 4} y1={y(((lastRow?.cum[l.i] ?? 0) * 2 - (lastRow?.v[l.i] ?? 0)) / 2)} y2={l.y}
                    stroke="var(--axis)" />
                  <rect x={x1 + 6} y={l.y - 4} width={8} height={8} rx={2} fill={btColor(l.bt)} />
                  {TEXTURED.has(l.bt) && <rect x={x1 + 6} y={l.y - 4} width={8} height={8} rx={2} fill="url(#texture)" />}
                  <text x={x1 + 17} y={l.y + 4} style={{ fill: "var(--ink)" }}>{l.bt}</text>
                </g>
              ))}
            </>
          );
        }}
      </TimePanel>
    </div>
  );
}
