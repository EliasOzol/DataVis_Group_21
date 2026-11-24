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

export const MARGIN ={ top: 8, right: 64, bottom: 20, left: 44 };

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
  label: string;
  children: (x: ScaleTime<number, number>, innerH: number) => ReactNode;
}

export function TimePanel(p: Props) {
  const innerW = Math.max(10, p.width - MARGIN.left - MARGIN.right);
  const innerH = p.height - MARGIN.top - MARGIN.bottom - (p.padBottom ?? 0);
  const x = scaleUtc().domain(p.window).range([0, innerW]);
  const axisRef = useRef<SVGGElement>(null);
  const [dragFrom, setDragFrom] = useState<Date | null>(null);
  /** range while dragging; handed to onBrush only on release (the chart may zoom then) */
  const [dragRange, setDragRange] = useState<TimeRange | null>(null);
  /** pointer position inside the plot, for the pop-up */
  const [pointer, setPointer] = useState<{ x: number; y: number; d: Date } | null>(null);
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

  const hx0 = p.hovered ? x(p.hovered) : null;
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
            <rect x={x(shownBrush[0])} width={Math.max(0, x(shownBrush[1]) - x(shownBrush[0]))} y={0} height={innerH}
              fill="var(--brush)" stroke="var(--donations)" strokeOpacity={0.5} />
          )}
          {hx0 !== null && hx1 !== null && (
            <rect x={hx0} width={Math.max(1, hx1 - hx0)} y={0} height={innerH} fill="var(--hover)" />
          )}
          {/* recorded | forecast divider */}
          {nowX >= 0 && nowX <= innerW && (p.nowSegments ?? [[0, innerH]]).map(([a, b]) => (
            <line key={a} x1={nowX} x2={nowX} y1={a} y2={b} stroke="var(--axis)" />
          ))}
          {p.children(x, innerH)}
          {p.showAxis !== false && <g ref={axisRef} transform={`translate(0,${innerH})`} />}
          {/* the marked range's dates are only in its box, not above the area (TEAM, 2026-11-16) */}
          <rect
            x={0} y={0} width={innerW} height={innerH} fill="transparent" style={{ cursor: "crosshair" }}
            onPointerMove={(e) => {
              const d = toPeriod(e.clientX, e.currentTarget);
              const box = e.currentTarget.getBoundingClientRect();
              setPointer({ x: e.clientX - box.left, y: e.clientY - box.top, d });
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
              <span>{EDGE_FMT(shownBrush[0])} – {EDGE_FMT(utcDay.offset(shownBrush[1], -1))}</span>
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
        <div className="tip" style={{
          left: flip ? tipLeft - 14 : tipLeft + 14,
          top: Math.max(0, MARGIN.top + pointer.y - 12),
          transform: flip ? "translateX(-100%)" : undefined,
        }}>
          <div className="tip-h">{TIP_FMT[p.granularity](pointer.d)}</div>
          {tipBody}
        </div>
      )}
    </div>
  );
}
