/** Pure data helpers: parsing, period aggregation, time windows. */
import { utcDay, utcMonday, utcMonth, utcParse, type CountableTimeInterval } from "d3";
import type {
  BloodType,
  BookingDemo,
  BookingPeriod,
  DemoData,
  DonationTotalPeriod,
  ForecastPeriod,
  Granularity,
  TimeRange,
  TypeData,
  TypePeriod,
} from "./types";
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

/** Recorded donations summed over all blood types (bookings have no type). */
export function totalDonations(data: DemoData, g: Granularity): DonationTotalPeriod[] {
  const m = new Map<number, DonationTotalPeriod>();
  for (const bt of BLOOD_TYPES) {
    for (const p of aggregateType(data.types[bt], g)) {
      const k = p.start.getTime();
      const cur = m.get(k) ?? { start: p.start, donations: 0, estimated: false };
      cur.donations += p.donations;
      cur.estimated ||= p.donationsEst;
      m.set(k, cur);
    }
  }
  return [...m.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function inRange(d: Date, r: TimeRange): boolean {
  return d >= r[0] && d < r[1];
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
