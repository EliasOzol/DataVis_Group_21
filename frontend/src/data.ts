/** Pure data helpers: parsing, period aggregation, time windows. */
import { utcDay, utcMonday, utcMonth, utcParse, type CountableTimeInterval } from "d3";
import type {
  BloodType,
  BookingDemo,
  BookingHistoryDay,
  BookingHistoryPeriod,
  BookingPeriod,
  DemoData,
  ForecastPeriod,
  Granularity,
  TimeRange,
  TypeData,
  ShownStatus,
  TypePeriod,
} from "./types";
import { SHOWN_STATUSES } from "./types";
import { BLOOD_TYPES } from "./types";

const parse = utcParse("%Y-%m-%d");

export function parseDate(s: string): Date {
  const d = parse(s);
  if (d === null) throw new Error(`Bad date: ${s}`);
  return d;
}

export function intervalFor(g: Granularity): CountableTimeInterval {
  return g === "day" ? utcDay : g === "week" ? utcMonday : utcMonth;
}

/** Start of the period containing `d`. */
export function periodStart(d: Date, g: Granularity): Date {
  return intervalFor(g).floor(d);
}

export function periodEnd(start: Date, g: Granularity): Date {
  return intervalFor(g).offset(start, 1);
}

/** Visible window per granularity: recorded history + forecast horizon. */
export function windowFor(g: Granularity, asOf: Date): TimeRange {
  const iv = intervalFor(g);
  const cur = iv.floor(asOf);
  const [back, ahead] = g === "day" ? [41, 15] : g === "week" ? [25, 3] : [23, 2];
  return [iv.offset(cur, -back), iv.offset(cur, ahead)];
}

function groupBy<T>(items: readonly T[], key: (t: T) => number): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const it of items) {
    const k = key(it);
    const list = m.get(k);
    if (list) list.push(it);
    else m.set(k, [it]);
  }
  return m;
}

/**
 * Stock counted as free + quarantined (header checkbox, SPEC 4.2 / 4.4).
 * A day without free stock stays missing; missing quarantine counts as 0.
 */
export function withQuarantine(td: TypeData): TypeData {
  return {
    ...td,
    recorded: td.recorded.map((r) => ({
      ...r,
      stock: r.stock === null ? null : r.stock + (r.quarantine ?? 0),
      stockEst: r.stock !== null && (r.stockEst || r.quarantineEst),
    })),
    forecast: td.forecastWithQuarantine,
  };
}

/** Flows (usage, donations) are summed; stock is the last reported value. */
export function aggregateType(td: TypeData, g: Granularity): TypePeriod[] {
  const groups = groupBy(td.recorded, (r) => periodStart(parseDate(r.date), g).getTime());
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, days]) => {
      const withStock = days.filter((d) => d.stock !== null);
      const last = withStock[withStock.length - 1];
      return {
        start: new Date(t),
        stock: last ? last.stock : null,
        usage: days.reduce((s, d) => s + (d.usage ?? 0), 0),
        donations: days.reduce((s, d) => s + (d.donations ?? 0), 0),
        estimated: days.some((d) => d.stockEst || d.usageEst || d.donationsEst),
        stockEst: last ? last.stockEst : false,
        usageEst: days.some((d) => d.usageEst),
        donationsEst: days.some((d) => d.donationsEst),
      };
    });
}

/** Forecast stock: the last forecast day inside each period. */
export function aggregateForecast(td: TypeData, g: Granularity): ForecastPeriod[] {
  const groups = groupBy(td.forecast, (p) => periodStart(parseDate(p.date), g).getTime());
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .flatMap(([t, pts]) => {
      const last = pts[pts.length - 1];
      return last
        ? [{ start: new Date(t), through: parseDate(last.date), mid: last.mid, lo: last.lo, hi: last.hi }]
        : [];
    });
}

/**
 * Demo bookings summed per period. Summing per-day lo/hi gives a wider band
 * than a true interval of the sum would: conservative, fine for a layout demo.
 */
export function aggregateBookings(list: readonly BookingDemo[], g: Granularity): BookingPeriod[] {
  const groups = groupBy(list, (b) => periodStart(parseDate(b.date), g).getTime());
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, days]) => ({
      start: new Date(t),
      booked: days.reduce((s, d) => s + d.booked, 0),
      expected: days.reduce((s, d) => s + d.expected, 0),
      lo: days.reduce((s, d) => s + d.lo, 0),
      hi: days.reduce((s, d) => s + d.hi, 0),
    }));
}

/** Real booking history summed per period (booked and cancelled). */
export function aggregateBookingHistory(list: readonly BookingHistoryDay[], g: Granularity): BookingHistoryPeriod[] {
  const groups = groupBy(list, (b) => periodStart(parseDate(b.date), g).getTime());
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, days]) => ({
      start: new Date(t),
      booked: days.reduce((s, d) => s + d.booked, 0),
      cancelled: days.reduce((s, d) => s + d.cancelled, 0),
      byStatus: Object.fromEntries(SHOWN_STATUSES.map((st) =>
        [st, days.reduce((s, d) => s + (d.byStatus[st] ?? 0), 0)])) as Record<ShownStatus, number>,
      estimated: days.some((d) => d.bookedEst || d.cancelledEst
        || SHOWN_STATUSES.some((st) => d.byStatusEst?.[st])),
    }));
}

/** First recorded day across all blood types. */
export function dataStart(data: DemoData): Date {
  let min = Infinity;
  for (const bt of BLOOD_TYPES) {
    const first = data.types[bt].recorded[0];
    if (first) min = Math.min(min, parseDate(first.date).getTime());
  }
  return new Date(min);
}

/** Bar geometry inside one period: a group with a gap on both sides, n bars side by side. */
export function groupedBars(x0: number, x1: number, n: number): { x: number; w: number }[] {
  const full = Math.max(1, x1 - x0);
  const pad = full * 0.18; // gap between periods so each day/week reads as one group
  const inner = Math.max(1, full - 2 * pad);
  const gap = n > 1 ? Math.min(2, inner * 0.1) : 0;
  const w = Math.max(1, (inner - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: x0 + pad + i * (w + gap), w }));
}

export function inRange(d: Date, r: TimeRange): boolean {
  return d >= r[0] && d < r[1];
}

/**
 * Cancelled as % of all bookings made (booked + cancelled), so it never passes 100 %.
 * "booket" seems to exclude cancellations already: 12 recorded days have more cancelled
 * than booked, which made cancelled / booked go over 100 % (SPEC 3.1, open question 3).
 * null when there were no bookings.
 */
export function cancelShare(cancelled: number, booked: number): number | null {
  const all = booked + cancelled;
  return all > 0 ? (100 * cancelled) / all : null;
}

/** Summary of one series of (period, value) points over a selected range. */
export interface RangeSummary {
  periods: number;
  first: { start: Date; value: number } | null;
  last: { start: Date; value: number } | null;
  low: { start: Date; value: number } | null;
  high: { start: Date; value: number } | null;
  mean: number | null;
  /** periods where the value is below `desired` */
  below: number;
}

/** Start/end, lowest/highest, mean and periods below desired. Null values are skipped. */
export function summarize(points: readonly { start: Date; value: number | null }[], desired: number): RangeSummary {
  const pts = points.filter((p): p is { start: Date; value: number } => p.value !== null);
  let low = pts[0] ?? null;
  let high = pts[0] ?? null;
  for (const p of pts) {
    if (low && p.value < low.value) low = p;
    if (high && p.value > high.value) high = p;
  }
  return {
    periods: pts.length,
    first: pts[0] ?? null,
    last: pts.at(-1) ?? null,
    low,
    high,
    mean: pts.length ? pts.reduce((s, p) => s + p.value, 0) / pts.length : null,
    below: pts.filter((p) => p.value < desired).length,
  };
}

export interface RadarValue {
  bloodType: BloodType;
  value: number | null;
  desired: number;
  pct: number | null;
  isForecast: boolean;
  estimated: boolean;
}

/** % of desired for each type at the period starting `at` (recorded or forecast). */
export function radarValues(
  agg: Record<BloodType, { recorded: TypePeriod[]; forecast: ForecastPeriod[] }>,
  data: DemoData,
  at: Date,
): RadarValue[] {
  return BLOOD_TYPES.map((bt) => {
    const desired = data.types[bt].desired;
    const rec = agg[bt].recorded.find((p) => p.start.getTime() === at.getTime());
    const fc = agg[bt].forecast.find((p) => p.start.getTime() === at.getTime());
    // A period after as-of that also has recorded days: prefer the forecast end value.
    const useForecast = fc !== undefined && (rec === undefined || fc.through > rec.start);
    const value = useForecast ? fc.mid : (rec?.stock ?? null);
    return {
      bloodType: bt,
      value,
      desired,
      pct: value === null ? null : (100 * value) / desired,
      isForecast: useForecast,
      estimated: !useForecast && (rec?.stockEst ?? false),
    };
  });
}
