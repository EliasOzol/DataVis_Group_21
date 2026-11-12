/**
 * Shared time-axis panel. Every time chart uses it, so all panels share the same
 * x-scale (SPEC V2) and the same interaction: hover a period -> highlighted in
 * every panel, the radar and the table; drag -> select a range in THIS panel
 * (reported on release; the parent zooms the panel and fills the table).
 * A click without dragging clears it.
 */
import { axisBottom, scaleUtc, select, utcFormat, utcMonday, utcMonth, type ScaleTime } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { periodEnd, periodStart } from "../data";
import type { Granularity, TimeRange } from "../types";

const WEEK_TICK = utcFormat("%d %b");
const MONTH_TICK = utcFormat("%b %Y");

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
  showAxis?: boolean;
  label: string;
  children: (x: ScaleTime<number, number>, innerH: number) => ReactNode;
}

export function TimePanel(p: Props) {
  const innerW = Math.max(10, p.width - MARGIN.left - MARGIN.right);
  const innerH = p.height - MARGIN.top - MARGIN.bottom;
  const x = scaleUtc().domain(p.window).range([0, innerW]);
  const axisRef = useRef<SVGGElement>(null);
  const [dragFrom, setDragFrom] = useState<Date | null>(null);
  /** range while dragging; handed to onBrush only on release (the chart may zoom then) */
  const [dragRange, setDragRange] = useState<TimeRange | null>(null);
  const shownBrush = dragRange ?? p.brush;

  useEffect(() => {
    if (!axisRef.current) return;
    // Week / month: ticks on period starts only (a zoomed week chart should not show days).
    const maxTicks = Math.max(2, Math.floor(innerW / 90));
    const iv = p.granularity === "week" ? utcMonday : p.granularity === "month" ? utcMonth : null;
    const axis = axisBottom(x).tickSizeOuter(0);
    if (iv) {
      const [a, b] = x.domain() as [Date, Date];
      const step = Math.max(1, Math.ceil(iv.count(a, b) / maxTicks));
      axis.ticks(iv.every(step) ?? iv).tickFormat((d) => (p.granularity === "week" ? WEEK_TICK : MONTH_TICK)(d as Date));
    } else {
      axis.ticks(maxTicks);
    }
    select(axisRef.current)
      .call(axis)
      .call((g) => g.selectAll(".tick line").attr("y2", 4));
  });

  const toPeriod = (clientX: number, el: SVGRectElement): Date => {
    const box = el.getBoundingClientRect();
    return periodStart(x.invert(clientX - box.left), p.granularity);
  };

  const hx0 = p.hovered ? x(p.hovered) : null;
  const hx1 = p.hovered ? x(periodEnd(p.hovered, p.granularity)) : null;
  const nowX = x(periodEnd(periodStart(p.asOf, "day"), "day"));

  return (
    <svg width={p.width} height={p.height} role="img" aria-label={p.label} style={{ display: "block" }}>
      <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
        {shownBrush && (
          <rect x={x(shownBrush[0])} width={Math.max(0, x(shownBrush[1]) - x(shownBrush[0]))} y={0} height={innerH}
            fill="var(--brush)" />
        )}
        {hx0 !== null && hx1 !== null && (
          <rect x={hx0} width={Math.max(1, hx1 - hx0)} y={0} height={innerH} fill="var(--hover)" />
        )}
        {/* recorded | forecast divider */}
        {nowX >= 0 && nowX <= innerW && <line x1={nowX} x2={nowX} y1={0} y2={innerH} stroke="var(--axis)" />}
        {p.children(x, innerH)}
        {p.showAxis !== false && <g ref={axisRef} transform={`translate(0,${innerH})`} />}
        <rect
          x={0} y={0} width={innerW} height={innerH} fill="transparent" style={{ cursor: "crosshair" }}
          onPointerMove={(e) => {
            const d = toPeriod(e.clientX, e.currentTarget);
            p.onHover(d);
            if (dragFrom && dragFrom.getTime() !== d.getTime()) {
              const [a, b] = dragFrom <= d ? [dragFrom, d] : [d, dragFrom];
              setDragRange([a, periodEnd(b, p.granularity)]);
            }
          }}
          onPointerLeave={() => p.onHover(null)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragFrom(toPeriod(e.clientX, e.currentTarget));
          }}
          onPointerUp={() => {
            // drag = select this range; click without dragging = clear
            p.onBrush(dragRange);
            setDragFrom(null);
            setDragRange(null);
          }}
        />
      </g>
    </svg>
  );
}
