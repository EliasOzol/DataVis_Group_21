import { axisLeft, axisRight, select, type ScaleLinear } from "d3";
import { useEffect, useRef } from "react";

interface Props {
  y: ScaleLinear<number, number>;
  ticks?: number;
  /** plot width: gridlines span it on the left axis; the right axis sits at this x */
  width: number;
  side?: "left" | "right";
  grid?: boolean;
}

/** Count axis; counts start at 0 (SPEC V1). Gridlines kept recessive. */
export function YAxis({ y, ticks = 4, width, side = "left", grid = true }: Props) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ax = side === "left"
      ? axisLeft(y).ticks(ticks).tickSizeOuter(0).tickSizeInner(grid ? -width : 4)
      : axisRight(y).ticks(ticks).tickSizeOuter(0).tickSizeInner(4);
    select(ref.current)
      .call(ax)
      .call((g) => g.select(".domain").remove())
      .call((g) => g.selectAll("text").attr("x", side === "left" ? -6 : 6));
  });
  return <g ref={ref} transform={side === "right" ? `translate(${width},0)` : undefined} />;
}
