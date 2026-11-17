import { describe, expect, it } from "vitest";
import { aggregateBookingHistory, aggregateBookings, aggregateFlowForecast, aggregateForecast, aggregateType, bookingHistoryFor, groupedBars, parseDate, summarize, windowFor, withQuarantine } from "./data";
import type { BloodType, DemoData, TypeData } from "./types";
import { BLOOD_TYPES } from "./types";

const day = (date: string, stock: number | null, usage: number, donations: number, est = false,
  quarantine: number | null = null, quarantineEst = false) => ({
  date, stock, stockEst: est, quarantine, quarantineEst, usage, usageEst: false, donations, donationsEst: false,
});

// Synthetic sample (SPEC rule 4). 2026-09-28 is a Monday.
const td: TypeData = {
  desired: 100,
  recorded: [
    day("2026-09-28", 50, 5, 10),
    day("2026-09-29", 55, 6, 11, true),
    day("2026-09-30", null, 7, 12),
  ],
  forecast: [
    { date: "2026-10-01", mid: 60, lo: 55, hi: 65 },
    { date: "2026-10-05", mid: 70, lo: 60, hi: 80 },
  ],
  forecastWithQuarantine: [{ date: "2026-10-01", mid: 75, lo: 70, hi: 80 }],
};

describe("summarize", () => {
  it("gives start/end, low/high, mean and periods below desired, skipping gaps", () => {
    const d = (s: string, value: number | null) => ({ start: parseDate(s), value });
    const s = summarize([d("2026-09-01", 80), d("2026-09-02", null), d("2026-09-03", 120), d("2026-09-04", 60)], 100);
    expect(s.periods).toBe(3);
    expect(s.first?.value).toBe(80);
    expect(s.last?.value).toBe(60);
    expect(s.low?.value).toBe(60);
    expect(s.high?.start.toISOString().slice(0, 10)).toBe("2026-09-03");
    expect(s.mean).toBeCloseTo(86.667, 2);
    expect(s.below).toBe(2);
    expect(summarize([], 100).mean).toBeNull();
  });
});

describe("withQuarantine", () => {
  it("adds quarantine to free stock, keeps missing stock missing, swaps the forecast", () => {
    const q: TypeData = {
      ...td,
      recorded: [day("2026-09-28", 50, 5, 10, false, 8), day("2026-09-29", 55, 6, 11, false, null),
        day("2026-09-30", null, 7, 12, false, 4), day("2026-10-01", 40, 1, 1, false, 3, true)],
    };
    const out = withQuarantine(q);
    expect(out.recorded.map((r) => r.stock)).toEqual([58, 55, null, 43]);
    expect(out.recorded.map((r) => r.stockEst)).toEqual([false, false, false, true]);
    expect(out.forecast).toBe(q.forecastWithQuarantine);
    expect(out.recorded[0]?.usage).toBe(5); // flows unchanged
  });
});

describe("aggregateType", () => {
  it("keeps daily values at day granularity", () => {
    const out = aggregateType(td, "day");
    expect(out.map((p) => p.stock)).toEqual([50, 55, null]);
  });

  it("sums flows and keeps the last reported stock per week", () => {
    const [w] = aggregateType(td, "week");
    expect(w?.start.toISOString().slice(0, 10)).toBe("2026-09-28");
    expect(w?.usage).toBe(18);
    expect(w?.donations).toBe(33);
    expect(w?.stock).toBe(55);
    expect(w?.estimated).toBe(true);
    expect(w?.stockEst).toBe(true); // stock comes from 09-29, the estimated day
    expect(w?.usageEst).toBe(false);
  });
});

describe("aggregateForecast", () => {
  it("uses the last forecast day inside each week", () => {
    const out = aggregateForecast(td, "week");
    expect(out.map((p) => p.mid)).toEqual([60, 70]);
    expect(out[0]?.through.toISOString().slice(0, 10)).toBe("2026-10-01");
  });
});

describe("aggregateBookings", () => {
  it("sums demo bookings per month", () => {
    const out = aggregateBookings(
      [
        { date: "2026-10-01", booked: 10, expected: 8, lo: 7, hi: 9 },
        { date: "2026-10-02", booked: 20, expected: 16, lo: 14, hi: 18 },
      ],
      "month",
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.expected).toBe(24);
    expect(out[0]?.lo).toBe(21);
  });
});

describe("windowFor", () => {
  it("covers history and the forecast horizon at day level", () => {
    const [a, b] = windowFor("day", parseDate("2026-09-30"));
    expect(a.toISOString().slice(0, 10)).toBe("2026-08-20");
    expect(b.toISOString().slice(0, 10)).toBe("2026-10-15");
  });
});

describe("groupedBars", () => {
  it("leaves a gap between periods and keeps the pair together", () => {
    const [a, b] = groupedBars(0, 100, 2);
    expect(a!.x).toBeGreaterThan(0); // gap before the group
    expect(b!.x + b!.w).toBeLessThan(100); // gap after the group
    expect(b!.x - (a!.x + a!.w)).toBeLessThanOrEqual(2); // bars in a group touch closely
  });
});

describe("aggregateBookingHistory", () => {
  it("sums booked and cancelled per week and keeps the estimated flag", () => {
    const day = (date: string, booked: number, cancelled: number, est = false) =>
      ({ date, booked, bookedEst: false, cancelled, cancelledEst: est, byStatus: {} });
    const out = aggregateBookingHistory([day("2026-09-28", 100, 10), day("2026-09-29", 50, 5, true)], "week");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ booked: 150, cancelled: 15, estimated: true });
  });
});

describe("aggregateBookingHistory per status (TEAM 2026-11-16)", () => {
  it("sums each shown status per week, missing statuses count as 0, and flags estimated statuses", () => {
    const d = (date: string, byStatus: Record<string, number>, byStatusEst: Record<string, boolean> = {}) =>
      ({ date, booked: 100, bookedEst: false, cancelled: 0, cancelledEst: false, byStatus, byStatusEst });
    const out = aggregateBookingHistory([
      d("2026-09-28", { Ombooket: 4, Aflyst: 3, "Sent aflyst": 2, Udeblevet: 1 }),
      d("2026-09-29", { Ombooket: 6 }, { Udeblevet: true }),
    ], "week");
    expect(out[0]!.byStatus).toEqual({ Ombooket: 10, Aflyst: 3, "Sent aflyst": 2, Udeblevet: 1 });
    expect(out[0]!.estimated).toBe(true);
  });
});

describe("bookingHistoryFor (bookings per blood type)", () => {
  const day = (date: string, booked: number, cancelled = 0) =>
    ({ date, booked, bookedEst: false, cancelled, cancelledEst: false, byStatus: { Aflyst: cancelled }, byStatusEst: {} });
  const byType = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, [] as ReturnType<typeof day>[]])) as Record<BloodType, ReturnType<typeof day>[]>;
  byType["O-"] = [day("2026-01-05", 10, 2), day("2026-01-06", 4)];
  byType["A+"] = [day("2026-01-05", 7, 1)];
  const data = { bookingsHistory: [day("2026-01-05", 99)], bookingsByType: byType } as unknown as DemoData;
  it("all types selected: the Booking.csv totals", () => {
    expect(bookingHistoryFor(data, new Set(BLOOD_TYPES))).toBe(data.bookingsHistory);
  });
  it("some types: their rows summed per day", () => {
    const r = bookingHistoryFor(data, new Set<BloodType>(["O-", "A+"]));
    expect(r.map((d) => [d.date, d.booked, d.cancelled, d.byStatus.Aflyst])).toEqual([["2026-01-05", 17, 3, 3], ["2026-01-06", 4, 0, 0]]);
  });
});

describe("aggregateFlowForecast", () => {
  it("sums used / donated ahead (and their bands) per week", () => {
    const p = (date: string, u: number, d: number) =>
      ({ date, usage: u, usageLo: u - 1, usageHi: u + 1, donations: d, donationsLo: d - 2, donationsHi: d + 2 });
    const t = { desired: 1, recorded: [], forecast: [], forecastWithQuarantine: [],
      flowForecast: [p("2026-10-01", 10, 20), p("2026-10-02", 5, 0), p("2026-10-05", 7, 9)] } as TypeData;
    const w = aggregateFlowForecast(t, "week");
    expect(w.map((x) => [x.start.toISOString().slice(0, 10), x.usage, x.usageHi, x.donations, x.donationsLo]))
      .toEqual([["2026-09-28", 15, 17, 20, 16], ["2026-10-05", 7, 8, 9, 7]]);
  });
});
