/**
 * Shared time-axis panel. Every time chart uses it, so all panels share the same
 * x-scale (SPEC V2) and the same interaction: hover a period -> highlighted in
 * every panel, the radar and the table; drag -> select a range for the table.
 */
import { axisBottom, scaleUtc, select, type ScaleTime } from "d3";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { periodEnd, periodStart } from "../data";
import type { Granularity, TimeRange } from "../types";

export const MARGIN = { top: 8, right: 64, bottom: 20, left: 44 };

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

  useEffect(() => {
    if (!axisRef.current) return;
    select(axisRef.current)
      .call(axisBottom(x).ticks(Math.max(2, Math.floor(innerW / 90))).tickSizeOuter(0))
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
        {p.brush && (
          <rect x={x(p.brush[0])} width={Math.max(0, x(p.brush[1]) - x(p.brush[0]))} y={0} height={innerH}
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
            if (dragFrom) {
              const [a, b] = dragFrom <= d ? [dragFrom, d] : [d, dragFrom];
              p.onBrush([a, periodEnd(b, p.granularity)]);
            }
          }}
          onPointerLeave={() => p.onHover(null)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragFrom(toPeriod(e.clientX, e.currentTarget));
          }}
          onPointerUp={(e) => {
            const d = toPeriod(e.clientX, e.currentTarget);
            if (dragFrom && dragFrom.getTime() === d.getTime()) p.onBrush(null); // click = clear
            setDragFrom(null);
          }}
        />
      </g>
    </svg>
  );
}
