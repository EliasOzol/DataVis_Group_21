/** Pure data helpers: parsing, period aggregation, time windows. */
import { utcDay, utcMonday, utcMonth, utcParse, type CountableTimeInterval } from "d3";
import type {
  BloodType,
  BookingDemo,
  BookingHistoryDay,
  BookingHistoryPeriod,
  BookingPeriod,
  DemoData,
  FlowForecastPeriod,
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

/** Used / donated ahead, summed per period (sums of lo / hi: a wide, conservative band). */
export function aggregateFlowForecast(td: TypeData, g: Granularity): FlowForecastPeriod[] {
  const groups = groupBy(td.flowForecast ?? [], (p) => periodStart(parseDate(p.date), g).getTime());
  const keys = ["usage", "usageLo", "usageHi", "donations", "donationsLo", "donationsHi"] as const;
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([t, pts]) => ({
    start: new Date(t),
    ...Object.fromEntries(keys.map((k) => [k, pts.reduce((s, p) => s + p[k], 0)])) as Omit<FlowForecastPeriod, "start">,
  }));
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

/**
 * Booking history for the selected blood types (TEAM, 2026-11-17: bookings per blood type).
 * All types selected -> Booking.csv itself (exact totals, incl. bookings with unknown type);
 * otherwise the per-type rows of the selected types, summed per day ("<5" cells are estimates).
 */
export function bookingHistoryFor(data: DemoData, selected: ReadonlySet<BloodType>): BookingHistoryDay[] {
  if (!data.bookingsByType || BLOOD_TYPES.every((bt) => selected.has(bt))) return data.bookingsHistory;
  const acc = new Map<string, BookingHistoryDay>();
  for (const bt of BLOOD_TYPES) {
    if (!selected.has(bt)) continue;
    for (const d of data.bookingsByType[bt] ?? []) {
      const c = acc.get(d.date) ?? { date: d.date, booked: 0, bookedEst: false, cancelled: 0, cancelledEst: false, byStatus: {}, byStatusEst: {} };
      c.booked += d.booked;
      c.bookedEst ||= d.bookedEst;
      c.cancelled += d.cancelled;
      c.cancelledEst ||= d.cancelledEst;
      for (const [st, v] of Object.entries(d.byStatus)) c.byStatus[st] = (c.byStatus[st] ?? 0) + v;
      for (const [st, e] of Object.entries(d.byStatusEst ?? {})) c.byStatusEst![st] = (c.byStatusEst![st] ?? false) || e;
      acc.set(d.date, c);
    }
  }
  return [...acc.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The selected types' share of all booked donors over the last 8 weeks of history. The demo
 * future bookings have no blood type, so they are scaled by this share when not all types are selected.
 */
export function bookedShare(data: DemoData, selected: ReadonlySet<BloodType>): number {
  if (!data.bookingsByType || BLOOD_TYPES.every((bt) => selected.has(bt))) return 1;
  const last = data.bookingsHistory.at(-1)?.date;
  if (!last) return 1;
  const from = utcDay.offset(parseDate(last), -56).toISOString().slice(0, 10);
  const sum = (list: readonly BookingHistoryDay[]) => list.filter((d) => d.date > from).reduce((s, d) => s + d.booked, 0);
  const all = BLOOD_TYPES.reduce((s, bt) => s + sum(data.bookingsByType![bt] ?? []), 0);
  const sel = BLOOD_TYPES.filter((bt) => selected.has(bt)).reduce((s, bt) => s + sum(data.bookingsByType![bt] ?? []), 0);
  return all > 0 ? sel / all : 1;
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

/**
 * % of desired for each type at the period starting `at` (recorded or forecast).
 * `preferRecorded`: a period with recorded days shows its latest recorded stock, not the
 * forecast end value. Used when nothing is hovered, so the overview shows the latest data
 * the same way for Day / Week / Month (a week that runs past the data date was blurred,
 * while Day and Month were not).
 */
export function radarValues(
  agg: Record<BloodType, { recorded: TypePeriod[]; forecast: ForecastPeriod[] }>,
  data: DemoData,
  at: Date,
  preferRecorded = false,
): RadarValue[] {
  return BLOOD_TYPES.map((bt) => {
    const desired = data.types[bt].desired;
    const rec = agg[bt].recorded.find((p) => p.start.getTime() === at.getTime());
    const fc = agg[bt].forecast.find((p) => p.start.getTime() === at.getTime());
    // A period after as-of that also has recorded days: prefer the forecast end value
    // (unless preferRecorded and the period has a recorded stock).
    const hasRecorded = rec !== undefined && rec.stock !== null;
    const useForecast = fc !== undefined && (rec === undefined || fc.through > rec.start)
      && !(preferRecorded && hasRecorded);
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
