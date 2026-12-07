/**
 * Shared time-axis panel. Every time chart uses it, so all panels share the same
 * x-scale (SPEC V2) and the same interaction: hover a period -> highlighted in
 * every panel, the radar and the table, and its numbers at the pointer (4.6.11);
 * drag -> mark a range (reported on release; shown on every chart with its start and end
 * date, no zoom until "Zoom in", TEAM 2026-11-16); click one period -> marks that period too.
 * While zoomed, a "go back" arrow sits on the chart (4.6.10); a click no longer zooms out.
 */
import { axisBottom, scaleUtc, select, utcDay, utcFormat, utcMonday, utcMonth, type ScaleTime } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { intervalFor, periodEnd, periodStart } from "../data";
import type { Granularity, TimeRange } from "../types";

const WEEK_TICK = utcFormat("%d %b");
const MONTH_TICK = utcFormat("%b %Y");
/** zoomed axis: one label per period, thinned only when they would overlap (4.6.1) */
const ZOOM_TICK = { day: utcFormat("%a %d %b"), week: utcFormat("wk %d %b"), month: utcFormat("%b %Y") };
const ZOOM_LABEL_W = { day: 76, week: 64, month: 60 };
const EDGE_FMT = utcFormat("%d %b %Y");
const TIP_FMT = { day: utcFormat("%a %d %b %Y"), week: utcFormat("week of %d %b %Y"), month: utcFormat("%B %Y") };

// left: room for 3-digit ticks AND the vertical axis title beside them, with a clear gap
// (was 44: they overlapped; 60 was still tight for "% of bookings") [user, 2026-12-07]
export const MARGIN ={ top: 8, right: 48, bottom: 20, left: 82 }; // left 82: room between the axis title and the panel edge [user, 2026-12-07; was 70]; right 48: the space after the forecast = the space before the "1,000" tick label [user, 2026-12-07; was 64]

interface Props {
  width: number;
  height: number;
  window: TimeRange;
  granularity: Granularity;
  asOf: Date;
  hovered: Date | null;
  brush: TimeRange | null;
  onHover: (d: Date | null) => void;
  onBrush: (r: TimeRange | null) => void;
  /** click on one period (no drag) */
  onClickPeriod?: (d: Date) => void;
  /** set while this chart is zoomed (axis then labels every period); the arrow itself is in ZoomBar */
  onBack?: () => void;
  /** values of the whole marked range, shown in a box floating right of the marked area */
  rangeTip?: (r: TimeRange) => ReactNode;
  /** buttons on the range box: zoom in on the marked range / clear it (TEAM, 2026-11-16) */
  onZoomMarked?: () => void;
  onClearMarked?: () => void;
  /** numbers shown at the pointer for the hovered period; null = no pop-up */
  tooltip?: (d: Date) => ReactNode;
  showAxis?: boolean;
  /** extra room under the date labels (a split chart's lower panel ends below them) */
  padBottom?: number;
  /** y pieces of the recorded | forecast divider (a split chart breaks it in the gap); default: full height */
  nowSegments?: [number, number][];
  /** top and bottom (plot coordinates) of the hover highlight; default = the whole inner height */
  hoverSpan?: [number, number];
  /** px of empty space between the recorded part and the forecast part (at the end of the data date),
   *  so they read as two parts [user, 2026-11-30]; the divider line is then left out */
  gap?: number;
  label: string;
  /** `cut`: x of the gap's left / right edge when there is a gap in view */
  children: (x: ScaleTime<number, number>, innerH: number, cut: [number, number] | null) => ReactNode;
}

export function TimePanel(p: Props) {
  const innerW = Math.max(10, p.width - MARGIN.left - MARGIN.right);
  const innerH = p.height - MARGIN.top - MARGIN.bottom - (p.padBottom ?? 0);
  // with a gap: a two-piece time scale, [start, cut] and [cut, end], with `gap` px between them
  // the gap sits at the end of the data date itself, also at week / month: a period that is partly
  // recorded is split, its recorded days left of the gap and its forecast rest right of it [user, 2026-11-30]
  const cutAt = periodEnd(periodStart(p.asOf, "day"), "day");
  const [w0, w1] = p.window;
  const withGap = !!p.gap && cutAt > w0 && cutAt < w1;
  const x = (() => {
    if (!withGap) return scaleUtc().domain(p.window).range([0, innerW]);
    const g = p.gap!;
    const xc = ((cutAt.getTime() - w0.getTime()) / (w1.getTime() - w0.getTime())) * (innerW - g);
    return scaleUtc().domain([w0, cutAt, new Date(cutAt.getTime() + 1), w1]).range([0, xc, xc + g, innerW]);
  })();
  const cut: [number, number] | null = withGap ? [x(cutAt), x(cutAt) + p.gap!] : null;
  /** x of something that STARTS at d: the cut moment itself is the end of the recorded part (left of
   *  the gap), so a period starting there begins at the right edge of the gap */
  const xStart = (d: Date) => (cut && d >= cutAt ? Math.max(x(d), cut[1]) : x(d));
  const axisRef = useRef<SVGGElement>(null);
  const [dragFrom, setDragFrom] = useState<Date | null>(null);
  /** range while dragging; handed to onBrush only on release (the chart may zoom then) */
  const [dragRange, setDragRange] = useState<TimeRange | null>(null);
  /** pointer position inside the plot, for the pop-up */
  /** low = too little room under the pointer in the window: the pop-up opens upwards [user, 2026-12-07] */
  const [pointer, setPointer] = useState<{ x: number; y: number; d: Date; low: boolean } | null>(null);
  const shownBrush = dragRange ?? p.brush;
  const zoomed = p.onBack !== undefined;

  useEffect(() => {
    if (!axisRef.current) return;
    const g = p.granularity;
    const axis = axisBottom(x).tickSizeOuter(0);
    const [a, b] = x.domain() as [Date, Date];
    if (zoomed) {
      // Every period gets a label, centred on it; thinned (every 2nd, 3rd…) only if they would overlap.
      const iv = intervalFor(g);
      const n = Math.max(1, iv.count(a, b));
      const step = Math.max(1, Math.ceil((n * ZOOM_LABEL_W[g]) / innerW));
      // every step-th period counted from the window start (d3's every() counts by calendar date
      // and can put two labels side by side at a month end); only periods starting inside the window
      axis.tickValues(iv.range(a, b).filter((_, i) => i % step === 0)).tickFormat((d) => ZOOM_TICK[g](d as Date));
    } else {
      // Week / month: ticks on period starts only (a week chart should not show days).
      const maxTicks = Math.max(2, Math.floor(innerW / 90));
      const iv = g === "week" ? utcMonday : g === "month" ? utcMonth : null;
      if (iv) {
        const step = Math.max(1, Math.ceil(iv.count(a, b) / maxTicks));
        axis.ticks(iv.every(step) ?? iv).tickFormat((d) => (g === "week" ? WEEK_TICK : MONTH_TICK)(d as Date));
      } else {
        axis.ticks(maxTicks);
      }
    }
    const sel = select(axisRef.current).call(axis);
    sel.selectAll(".tick line").attr("y2", 4);
    // with a gap: forecast dates muted and in italics, like the forecast part (sketch D) [user, 2026-11-30]
    sel.selectAll<SVGGElement, Date>(".tick").select("text")
      .style("fill", (d) => (withGap && d >= cutAt ? "var(--muted)" : null))
      .style("font-style", (d) => (withGap && d >= cutAt ? "italic" : null));
    if (zoomed) {
      // tick line = period boundary; label moved to the middle of its period
      sel.selectAll<SVGTextElement, Date>(".tick text")
        .attr("x", (d) => (x(periodEnd(d, g)) - x(d)) / 2);
    }
  });

  const toPeriod = (clientX: number, el: SVGRectElement): Date => {
    const box = el.getBoundingClientRect();
    return periodStart(x.invert(clientX - box.left), p.granularity);
  };

  const hx0 = p.hovered ? xStart(p.hovered) : null;
  const hx1 = p.hovered ? x(periodEnd(p.hovered, p.granularity)) : null;
  const nowX = x(periodEnd(periodStart(p.asOf, "day"), "day"));

  // values at the pointer also while marking a range (TEAM, 2026-11-16)
  const tipBody = pointer && p.tooltip ? p.tooltip(pointer.d) : null;
  // keep the pop-up inside the chart: flip to the left of the pointer near the right edge
  const tipLeft = pointer ? MARGIN.left + pointer.x : 0;
  const flip = pointer ? tipLeft > p.width - 200 : false;

  return (
    <div className="timepanel" style={{ width: p.width, height: p.height }}>
      <svg width={p.width} height={p.height} role="img" aria-label={p.label} style={{ display: "block" }}>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          {shownBrush && (
            <rect x={xStart(shownBrush[0])} width={Math.max(0, x(shownBrush[1]) - xStart(shownBrush[0]))} y={0} height={innerH}
              fill="var(--brush)" stroke="var(--donations)" strokeOpacity={0.5} />
          )}
          {/* hovered period; `hoverSpan` keeps it to the plot area (not up into the panel titles) [user, 2026-12-07] */}
          {hx0 !== null && hx1 !== null && (() => {
            const [a, b] = p.hoverSpan ?? [0, innerH];
            return <rect x={hx0} width={Math.max(1, hx1 - hx0)} y={a} height={Math.max(0, b - a)} fill="var(--hover)" />;
          })()}
          {/* recorded | forecast divider */}
          {!p.gap && nowX >= 0 && nowX <= innerW && (p.nowSegments ?? [[0, innerH]]).map(([a, b]) => (
            <line key={a} x1={nowX} x2={nowX} y1={a} y2={b} stroke="var(--axis)" />
          ))}
          {p.children(x, innerH, cut)}
          {p.showAxis !== false && <g ref={axisRef} transform={`translate(0,${innerH})`} />}
          {/* the marked range's dates are only in its box, not above the area (TEAM, 2026-11-16) */}
          <rect
            x={0} y={0} width={innerW} height={innerH} fill="transparent" style={{ cursor: "crosshair" }}
            onPointerMove={(e) => {
              const d = toPeriod(e.clientX, e.currentTarget);
              const box = e.currentTarget.getBoundingClientRect();
              setPointer({ x: e.clientX - box.left, y: e.clientY - box.top, d, low: e.clientY + 220 > globalThis.innerHeight });
              p.onHover(d);
              if (dragFrom && dragFrom.getTime() !== d.getTime()) {
                const [a, b] = dragFrom <= d ? [dragFrom, d] : [d, dragFrom];
                setDragRange([a, periodEnd(b, p.granularity)]);
              }
            }}
            onPointerLeave={() => { setPointer(null); p.onHover(null); }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragFrom(toPeriod(e.clientX, e.currentTarget));
            }}
            onPointerUp={() => {
              // drag = mark this range; click without dragging = mark that one period
              if (dragRange) p.onBrush(dragRange);
              else if (dragFrom) p.onClickPeriod?.(dragFrom);
              setDragFrom(null);
              setDragRange(null);
            }}
          />
        </g>
      </svg>
      {/* marked range: its values in a box floating to the right of the area (left if no room) */}
      {shownBrush && p.rangeTip && (() => {
        const body = p.rangeTip(shownBrush);
        if (!body) return null;
        const right = MARGIN.left + Math.min(innerW, x(shownBrush[1]));
        const left = MARGIN.left + Math.max(0, x(shownBrush[0]));
        const room = p.width - right;
        const style = room >= 170
          ? { left: right + 8, top: MARGIN.top }
          : left >= 170
            ? { left: left - 8, top: MARGIN.top, transform: "translateX(-100%)" }
            : { left: right - 8, top: MARGIN.top + 16, transform: "translateX(-100%)" };
        return (
          <div className="tip range-tip" style={style}>
            <div className="tip-h range-tip-h">
              {/* arrow between the dates [user, 2026-12-07; was a dash] */}
              <span>{EDGE_FMT(shownBrush[0])} → {EDGE_FMT(utcDay.offset(shownBrush[1], -1))}</span>
              {!dragRange && p.onClearMarked && (
                <button className="tip-close" onClick={p.onClearMarked} title="Clear the marked range" aria-label="Clear the marked range">×</button>
              )}
            </div>
            {body}
            {!dragRange && p.onZoomMarked && (
              <button className="backbtn tip-zoom" onClick={p.onZoomMarked}>Zoom in</button>
            )}
          </div>
        );
      })()}
      {pointer && tipBody && (
        // near the bottom of the window the pop-up opens upwards, so it never makes the page longer
        // [user, 2026-12-07: at the bottom of Bookings it added scroll space]
        <div className="tip" style={{
          left: flip ? tipLeft - 14 : tipLeft + 14,
          top: pointer.low ? MARGIN.top + pointer.y + 12 : Math.max(0, MARGIN.top + pointer.y - 12),
          transform: [flip ? "translateX(-100%)" : "", pointer.low ? "translateY(-100%)" : ""].join(" ").trim() || undefined,
        }}>
          <div className="tip-h">{TIP_FMT[p.granularity](pointer.d)}</div>
          {tipBody}
        </div>
      )}
    </div>
  );
}
