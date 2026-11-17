/**
 * Explore, week rhythm and calendar [TEAM, 2026-11-17; from docs/sketches/explore-cycles.html,
 * A3 + A4 + D1]. Pure functions, no state.
 *
 * Every value is compared with its own surroundings, so the shape is not hidden by the level
 * moving up and down:
 * - week rhythm: each day vs the average of its own Monday-Sunday week (%)
 * - calendar: each day vs the average of the 91 days around it (its 3-month trend, %)
 */
import { quantile } from "d3";
import { allZeroStockDays, cancelSeries, dailySeries, type DailyValue } from "./cycles";
import type { BloodType, BookingHistoryDay, TypeData } from "./types";

export type ExploreVar = "stock" | "usage" | "donations" | "cancelled";

const DAY_MS = 86_400_000;
const parse = (s: string) => new Date(`${s}T00:00:00Z`);

/**
 * Daily values of one variable, summed over the selected blood types.
 * Stock: as on the other Explore charts (a day counts only when every type reports; days where
 * all types report 0 stock are reporting gaps and left out).
 * Used / donated: a type without a row that day counts as 0 (no donations at the weekend), but
 * the reporting-gap days are left out. Cancelled: per booking day, all types (bookings history
 * of the selection, see bookingHistoryFor).
 */
export function exploreSeries(types: Record<BloodType, TypeData>, sel: readonly BloodType[], v: ExploreVar,
  bookings: readonly BookingHistoryDay[]): DailyValue[] {
  if (v === "stock") return dailySeries(types, sel, "stock");
  if (v === "cancelled") return cancelSeries(bookings, "count");
  const gaps = allZeroStockDays(types);
  const acc = new Map<string, { sum: number; est: boolean }>();
  for (const t of sel) {
    for (const r of types[t].recorded) {
      const c = acc.get(r.date) ?? { sum: 0, est: false };
      c.sum += r[v] ?? 0;
      c.est ||= r[`${v}Est`];
      acc.set(r.date, c);
    }
  }
  return [...acc.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, c]) => ({
    date: parse(d), value: gaps.has(d) || sel.length === 0 ? null : c.sum, est: c.est,
  }));
}

export interface WeekRow {
  /** Monday of the week */
  start: Date;
  /** Mon..Sun, raw values (null = no data) */
  values: (number | null)[];
  /** Mon..Sun, % vs the week's own average (null = no data) */
  rel: (number | null)[];
  mean: number;
  est: boolean;
}

/**
 * Monday-Sunday weeks fully inside [from, to) with at least `minDays` days of data, each day
 * as % of that week's average. A week whose average is 0 is left out (nothing to compare with).
 */
export function weekRows(days: readonly DailyValue[], from: Date, to: Date, minDays = 5): WeekRow[] {
  const byWeek = new Map<number, { values: (number | null)[]; est: boolean }>();
  for (const d of days) {
    if (d.date < from || d.date >= to) continue;
    const dow = (d.date.getUTCDay() + 6) % 7;
    const start = d.date.getTime() - dow * DAY_MS;
    const w = byWeek.get(start) ?? { values: Array(7).fill(null), est: false };
    w.values[dow] = d.value;
    w.est ||= d.est && d.value !== null;
    byWeek.set(start, w);
  }
  const out: WeekRow[] = [];
  for (const [start, w] of [...byWeek.entries()].sort((a, b) => a[0] - b[0])) {
    if (start < from.getTime() || start + 7 * DAY_MS > to.getTime()) continue; // whole weeks only
    const have = w.values.filter((v): v is number => v !== null);
    if (have.length < minDays) continue;
    const mean = have.reduce((s, v) => s + v, 0) / have.length;
    if (mean <= 0) continue;
    out.push({ start: new Date(start), values: w.values, rel: w.values.map((v) => (v === null ? null : 100 * (v / mean - 1))), mean, est: w.est });
  }
  return out;
}

export interface WeekdayTypical { median: number; q1: number; q3: number; n: number }

/** Per weekday (Mon..Sun): median and middle 50 % of the weeks' % values. */
export function weekdayTypical(weeks: readonly WeekRow[]): (WeekdayTypical | null)[] {
  return Array.from({ length: 7 }, (_, i) => {
    const v = weeks.map((w) => w.rel[i]).filter((x): x is number => x !== null).sort((a, b) => a - b);
    return v.length ? { median: quantile(v, 0.5)!, q1: quantile(v, 0.25)!, q3: quantile(v, 0.75)!, n: v.length } : null;
  });
}

export interface CalendarDay { date: Date; value: number | null; trend: number | null; rel: number | null }

/** Every day in [from, to) with its value vs the average of the 91 days around it (needs 60+ of them, so the
 *  first and last weeks of the data, with days on one side only, get no comparison). */
export function calendarDays(days: readonly DailyValue[], from: Date, to: Date, half = 45): CalendarDay[] {
  const all = [...days].sort((a, b) => a.date.getTime() - b.date.getTime());
  const out: CalendarDay[] = [];
  for (let i = 0; i < all.length; i++) {
    const d = all[i]!;
    if (d.date < from || d.date >= to) continue;
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0 && all[j]!.date.getTime() >= d.date.getTime() - half * DAY_MS; j--) { const v = all[j]!.value; if (v !== null) { sum += v; n++; } }
    for (let j = i + 1; j < all.length && all[j]!.date.getTime() <= d.date.getTime() + half * DAY_MS; j++) { const v = all[j]!.value; if (v !== null) { sum += v; n++; } }
    const trend = n >= 60 ? sum / n : null;
    out.push({ date: d.date, value: d.value, trend, rel: d.value === null || !trend ? null : 100 * (d.value / trend - 1) });
  }
  return out;
}

/** Colour range for the % values: the 90th percentile of their size, rounded up to 5 (at least 5). */
export function relScale(values: readonly (number | null)[]): number {
  const a = values.filter((v): v is number => v !== null).map(Math.abs).sort((x, y) => x - y);
  return a.length ? Math.max(5, Math.ceil((quantile(a, 0.9) ?? 5) / 5) * 5) : 10;
}
