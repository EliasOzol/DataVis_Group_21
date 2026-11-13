/**
 * Cycle exploration (SPEC 4.6.3 / 4.6.4): group daily values by their place in a
 * repeating cycle (weekday, month of year, season) to compare periods.
 * Pure functions, no state.
 *
 * Seasons are meteorological [TEAM, 2026-11-13]: Dec-Feb winter, Mar-May spring,
 * Jun-Aug summer, Sep-Nov autumn. A "season year" runs Dec-Nov, so December 2023
 * belongs to winter 2024 together with Jan-Feb 2024.
 */
import { quantile } from "d3";
import { cancelShare } from "./data";
import type { BloodType, BookingHistoryDay, RecordedDay, TypeData } from "./types";
import { BLOOD_TYPES } from "./types";

/**
 * week = Mon..Sun (Period: Day); weeks = the 52 weeks of the year (Period: Week);
 * year = Jan..Dec (Period: Month); season = Winter..Autumn (Season button).
 */
export type Cycle = "week" | "weeks" | "year" | "season";

export const POSITIONS: Record<Cycle, readonly string[]> = {
  week: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  weeks: Array.from({ length: 52 }, (_, i) => `week ${i + 1}`),
  year: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  season: ["Winter", "Spring", "Summer", "Autumn"],
};

/** A week / month / season counts for a year only when enough of its days have data
 *  (so a year that starts or ends mid-period does not draw a misleading point). */
export const MIN_DAYS: Record<Exclude<Cycle, "week">, number> = { weeks: 5, year: 20, season: 80 };
/** bookings only exist on booking days (mostly Mon-Thu, ~15 a month) */
export const MIN_BOOKING_DAYS: Record<Exclude<Cycle, "week">, number> = { weeks: 2, year: 8, season: 25 };

export interface DailyValue {
  date: Date;
  value: number | null;
  /** includes an estimated "<5" value */
  est: boolean;
}

/** Index of `d` in POSITIONS[cycle]. */
export function positionOf(d: Date, cycle: Cycle): number {
  if (cycle === "week") return (d.getUTCDay() + 6) % 7;
  if (cycle === "weeks") {
    // week of the year counted from 1 January in blocks of 7 days; the last 1-2 days join week 52
    const dayOfYear = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000);
    return Math.min(51, Math.floor(dayOfYear / 7));
  }
  const m = d.getUTCMonth();
  if (cycle === "year") return m;
  return Math.floor(((m + 1) % 12) / 3);
}

/** Which year's line `d` belongs to. Season years run Dec-Nov (named after Jan-Nov). */
export function cycleYear(d: Date, cycle: Exclude<Cycle, "week">): number {
  const y = d.getUTCFullYear();
  return cycle === "season" && d.getUTCMonth() === 11 ? y + 1 : y;
}

export interface YearPoint {
  pos: number;
  /** mean per day over the days with data */
  mean: number;
  /** days with data */
  n: number;
  est: boolean;
}

/** One line in a cycle chart: one year (month / season) or one week (weekday). */
export interface CycleLine {
  /** year, or start of the week in ms */
  id: number;
  label: string;
  points: YearPoint[];
  /** this line continues the previous one (Dec -> Jan, autumn -> winter, Sun -> Mon),
   *  so the lines form one spiral */
  joinsPrev: boolean;
}

function markJoins(lines: CycleLine[], n: number, consecutive: (a: CycleLine, b: CycleLine) => boolean): CycleLine[] {
  return lines.map((l, i) => {
    const prev = lines[i - 1];
    const joins = !!prev && consecutive(prev, l) && prev.points.at(-1)?.pos === n - 1 && l.points[0]?.pos === 0;
    return { ...l, joinsPrev: joins };
  });
}

/** One line per year: the mean per day at each cycle position (month or season). */
export function yearProfiles(days: readonly DailyValue[], cycle: Exclude<Cycle, "week">,
  minDays: Record<Exclude<Cycle, "week">, number> = MIN_DAYS): CycleLine[] {
  const acc = new Map<number, Map<number, { sum: number; n: number; est: boolean }>>();
  for (const d of days) {
    if (d.value === null) continue;
    const y = cycleYear(d.date, cycle);
    const p = positionOf(d.date, cycle);
    const byPos = acc.get(y) ?? new Map();
    acc.set(y, byPos);
    const cell = byPos.get(p) ?? { sum: 0, n: 0, est: false };
    cell.sum += d.value;
    cell.n += 1;
    cell.est ||= d.est;
    byPos.set(p, cell);
  }
  const lines = [...acc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, byPos]) => ({
      id: year,
      label: String(year),
      joinsPrev: false,
      points: [...byPos.entries()]
        .filter(([, c]) => c.n >= minDays[cycle])
        .sort((a, b) => a[0] - b[0])
        .map(([pos, c]) => ({ pos, mean: c.sum / c.n, n: c.n, est: c.est })),
    }))
    .filter((l) => l.points.length > 0);
  return markJoins(lines, POSITIONS[cycle].length, (a, b) => b.id === a.id + 1);
}

const WEEK_MS = 7 * 86_400_000;
const fmtWeek = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/** One line per calendar week (Mon-Sun): the raw daily values, no averaging. */
export function weekLines(days: readonly DailyValue[]): CycleLine[] {
  const acc = new Map<number, YearPoint[]>();
  for (const d of days) {
    if (d.value === null) continue;
    const pos = positionOf(d.date, "week");
    const start = d.date.getTime() - pos * 86_400_000;
    const pts = acc.get(start) ?? [];
    pts.push({ pos, mean: d.value, n: 1, est: d.est });
    acc.set(start, pts);
  }
  const lines = [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([start, pts]) => ({
    id: start,
    label: `week of ${fmtWeek.format(new Date(start))}`,
    joinsPrev: false,
    points: pts.sort((a, b) => a.pos - b.pos),
  }));
  return markJoins(lines, 7, (a, b) => b.id - a.id === WEEK_MS);
}

export interface TypicalPoint {
  pos: number;
  median: number;
  q1: number;
  q3: number;
  n: number;
  est: boolean;
}

/** Typical day per cycle position: median and middle 50 % (q1-q3) of all days with data. */
export function typicalProfile(days: readonly DailyValue[], cycle: Cycle): TypicalPoint[] {
  const by: { v: number[]; est: boolean }[] = POSITIONS[cycle].map(() => ({ v: [], est: false }));
  for (const d of days) {
    if (d.value === null) continue;
    const cell = by[positionOf(d.date, cycle)]!;
    cell.v.push(d.value);
    cell.est ||= d.est;
  }
  return by.flatMap((c, pos) => {
    if (c.v.length === 0) return [];
    const s = [...c.v].sort((a, b) => a - b);
    return [{ pos, median: quantile(s, 0.5)!, q1: quantile(s, 0.25)!, q3: quantile(s, 0.75)!, n: s.length, est: c.est }];
  });
}

export type TypeVar = "stock" | "usage" | "donations";

/**
 * Daily series of one variable for one blood type, or summed over all types
 * summed over the selected types. A day counts only when every selected type
 * has a value (a partial sum would look like a drop).
 */
export function dailySeries(types: Record<BloodType, TypeData>, sel: readonly BloodType[], v: TypeVar): DailyValue[] {
  // Stock: a day where EVERY type reports 0 is not a real empty stock (SPEC 3, "some days
  // are all 0's"), so it is left out here; it would pull the averages down. View choice only.
  const noReport = v === "stock" ? allZeroStockDays(types) : new Set<string>();
  const get = (r: RecordedDay) => (noReport.has(r.date) ? null : r[v]);
  const est = (r: RecordedDay) => r[`${v}Est`];
  const parse = (s: string) => new Date(`${s}T00:00:00Z`);
  const acc = new Map<string, { sum: number; n: number; est: boolean; missing: boolean }>();
  for (const t of sel) {
    for (const r of types[t].recorded) {
      const c = acc.get(r.date) ?? { sum: 0, n: 0, est: false, missing: false };
      const x = get(r);
      if (x === null) c.missing = true;
      else { c.sum += x; c.n += 1; }
      c.est ||= est(r);
      acc.set(r.date, c);
    }
  }
  return [...acc.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, c]) => ({
    date: parse(d),
    value: c.missing || c.n < sel.length ? null : c.sum,
    est: c.est,
  }));
}

/** Dates where every blood type reports 0 stock (left out of Explore). */
export function allZeroStockDays(types: Record<BloodType, TypeData>): Set<string> {
  const nonZero = new Set<string>();
  const seen = new Map<string, number>();
  for (const t of BLOOD_TYPES) {
    for (const r of types[t].recorded) {
      seen.set(r.date, (seen.get(r.date) ?? 0) + 1);
      if (r.stock !== 0) nonZero.add(r.date);
    }
  }
  return new Set([...seen.entries()].filter(([d, n]) => n === BLOOD_TYPES.length && !nonZero.has(d)).map(([d]) => d));
}

/** Cancellations per booking day (all blood types together), as a count or as % of all
 *  bookings made (booked + cancelled, never over 100 %; see cancelShare in data.ts). */
export function cancelSeries(history: readonly BookingHistoryDay[], as: "count" | "share"): DailyValue[] {
  return history.map((h) => ({
    date: new Date(`${h.date}T00:00:00Z`),
    value: as === "count" ? h.cancelled : cancelShare(h.cancelled, h.booked),
    est: h.cancelledEst || (as === "share" && h.bookedEst),
  }));
}
