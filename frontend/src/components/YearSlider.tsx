/**
 * Two-knob range slider for the visible time window.
 * - Drag either knob; dragging one past the other swaps them.
 * - Click anywhere on the track: the closest knob jumps there (and keeps dragging).
 * - Keyboard: arrows = 1 day, Shift+arrows = 30 days.
 * - Year labels show that whole year.
 */
import { utcDay, utcFormat, utcYear } from "d3";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { TimeRange } from "../types";

interface Props {
  /** first day with data */
  start: Date;
  /** end of data incl. forecast (exclusive) */
  end: Date;
  value: TimeRange;
  onChange: (r: TimeRange) => void;
  onReset: () => void;
  /** text of the reset button, e.g. "Last 6 weeks + forecast", and its hover title [user, 2026-11-30] */
  resetLabel?: string;
  resetTitle?: string;
}

const fmt = utcFormat("%d %b %Y");

/** Range in day offsets from a knob value and the fixed other knob; order-free, never empty. */
export function rangeFrom(moving: number, fixed: number, total: number): [number, number] {
  const v = Math.max(0, Math.min(total, moving));
  if (v === fixed) return fixed < total ? [fixed, fixed + 1] : [fixed - 1, fixed];
  return v < fixed ? [v, fixed] : [fixed, v];
}

export function YearSlider({ start, end, value, onChange, onReset, resetLabel = "Latest weeks", resetTitle }: Props) {
  const total = Math.max(1, utcDay.count(start, end));
  const a = utcDay.count(start, value[0]);
  const b = utcDay.count(start, value[1]);
  const pct = (n: number) => `${(100 * n) / total}%`;
  /** label centred over its knob, but anchored inward near the track ends so it never overflows */
  const labelStyle = (n: number) => {
    const f = n / total;
    const shift = f < 0.08 ? "0%" : f > 0.92 ? "-100%" : "-50%";
    return { left: pct(n), transform: `translateX(${shift})` };
  };
  const trackRef = useRef<HTMLDivElement>(null);
  /** while dragging: the day offset of the knob that is NOT moving */
  const [fixed, setFixed] = useState<number | null>(null);

  const years = [start.getUTCFullYear(), ...utcYear.range(utcYear.ceil(start), end).map((d) => d.getUTCFullYear())]
    .filter((y, i, arr) => arr.indexOf(y) === i);
  const clamp = (d: Date) => (d < start ? start : d > end ? end : d);
  const emit = ([x, y]: [number, number]) => onChange([utcDay.offset(start, x), utcDay.offset(start, y)]);

  const dayAt = (clientX: number): number => {
    const box = trackRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return 0;
    return Math.round(((clientX - box.left) / box.width) * total);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>, knob?: "a" | "b") => {
    const v = dayAt(e.clientX);
    // A knob grabbed directly keeps its identity; a track click takes the closest knob.
    const moveA = knob ? knob === "a" : Math.abs(v - a) <= Math.abs(v - b);
    const other = moveA ? b : a;
    setFixed(other);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!knob) emit(rangeFrom(v, other, total));
    e.stopPropagation();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (fixed === null) return;
    emit(rangeFrom(dayAt(e.clientX), fixed, total));
  };
  const onUp = () => setFixed(null);

  const onKey = (e: KeyboardEvent<HTMLDivElement>, knob: "a" | "b") => {
    const step = e.shiftKey ? 30 : 1;
    const d = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : e.key === "ArrowRight" || e.key === "ArrowUp" ? step : 0;
    if (!d) return;
    e.preventDefault();
    emit(knob === "a" ? rangeFrom(a + d, b, total) : rangeFrom(b + d, a, total));
  };

  const knob = (k: "a" | "b") => {
    const pos = k === "a" ? a : b;
    return (
      <div className="knob" style={{ left: pct(pos) }} role="slider" tabIndex={0}
        aria-label={k === "a" ? "Start of time window" : "End of time window"}
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={pos}
        aria-valuetext={fmt(utcDay.offset(start, k === "a" ? pos : pos - 1))}
        onPointerDown={(e) => onDown(e, k)} onPointerMove={onMove} onPointerUp={onUp}
        onKeyDown={(e) => onKey(e, k)} />
    );
  };

  return (
    // compact: no title row; the two quick buttons sit in a column on the right [TEAM, 2026-11-16: too tall]
    <div className="card slider" role="group" aria-label="Time window">
      <div className="slider-main">
      {/* date labels exactly above each knob; merged into one label when the knobs are close */}
      <div className="knob-labels">
        {(b - a) / total < 0.16 ? (
          <span className="knob-label" style={labelStyle((a + b) / 2)}>
            {fmt(value[0])} – {fmt(utcDay.offset(value[1], -1))}
          </span>
        ) : (
          <>
            <span className="knob-label" style={labelStyle(a)}>{fmt(value[0])}</span>
            <span className="knob-label" style={labelStyle(b)}>{fmt(utcDay.offset(value[1], -1))}</span>
          </>
        )}
      </div>
      <div className="range" ref={trackRef} onPointerDown={(e) => onDown(e)} onPointerMove={onMove} onPointerUp={onUp}>
        <div className="track" />
        <div className="track sel" style={{ left: pct(a), width: pct(b - a) }} />
        {knob("a")}
        {knob("b")}
      </div>
      <div className="years">
        {years.map((y) => {
          const y0 = clamp(new Date(Date.UTC(y, 0, 1)));
          const y1 = clamp(new Date(Date.UTC(y + 1, 0, 1)));
          const on = value[0].getTime() === y0.getTime() && value[1].getTime() === y1.getTime();
          return (
            <button key={y} className={`year${on ? " on" : ""}`} style={{ left: pct(utcDay.count(start, y0)) }}
              aria-pressed={on} onClick={() => onChange([y0, y1])} title={`Show ${y}`}>
              {y}
            </button>
          );
        })}
      </div>
      </div>
      <div className="slider-quick">
        <button className="linkbtn" onClick={() => onChange([start, end])}>All years</button>
        <button className="linkbtn" onClick={onReset} title={resetTitle}>{resetLabel}</button>
      </div>
    </div>
  );
}
