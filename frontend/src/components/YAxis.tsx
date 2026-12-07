import { axisLeft, axisRight, select, type ScaleLinear } from "d3";
import { useEffect, useRef } from "react";

interface Props {
  y: ScaleLinear<number, number>;
  ticks?: number;
  /** plot width: gridlines span it on the left axis; the right axis sits at this x */
  width: number;
  side?: "left" | "right";
  grid?: boolean;
  /** axis title, written vertically beside the axis (4.6.17) */
  label?: string;
}

/** Count axis; counts start at 0 (SPEC V1). Gridlines kept recessive. */
export function YAxis({ y, ticks = 4, width, side = "left", grid = true, label }: Props) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ax = side === "left"
      ? axisLeft(y).ticks(ticks).tickSizeOuter(0).tickSizeInner(grid ? -width : 4)
      // right axis: no tick marks (they read as minus signs, TEAM 2026-11-16); optional gridlines leftwards
      : axisRight(y).ticks(ticks).tickSizeOuter(0).tickSizeInner(grid ? -width : 0);
    select(ref.current)
      .call(ax)
      .call((g) => g.select(".domain").remove())
      .call((g) => g.selectAll("text").attr("x", side === "left" ? -6 : 6));
  });
  const [y0, y1] = y.range() as [number, number];
  return (
    <>
      <g ref={ref} transform={side === "right" ? `translate(${width},0)` : undefined} />
      {label && side === "left" && (
        // baseline 24 px from the chart's left edge (MARGIN.left 82 - 58), ~10 px clear of the grey
        // panel edge [user, 2026-12-07; was 14 px, touching it]
        <text transform={`translate(-58,${(y0 + y1) / 2}) rotate(-90)`} textAnchor="middle"
          style={{ fill: "var(--ink-2)" }}>{label}</text>
      )}
    </>
  );
}
