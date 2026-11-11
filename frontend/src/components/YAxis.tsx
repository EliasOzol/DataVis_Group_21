import { axisLeft, select, type ScaleLinear } from "d3";
import { useEffect, useRef } from "react";

/** Left count axis; counts start at 0 (SPEC V1). Gridlines kept recessive. */
export function YAxis({ y, ticks = 4, width }: { y: ScaleLinear<number, number>; ticks?: number; width: number }) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    select(ref.current)
      .call(axisLeft(y).ticks(ticks).tickSizeOuter(0).tickSizeInner(-width))
      .call((g) => g.select(".domain").remove())
      .call((g) => g.selectAll("text").attr("x", -6));
  });
  return <g ref={ref} />;
}
