import { describe, expect, it } from "vitest";
import { aggregateBookings, aggregateForecast, aggregateType, parseDate, windowFor } from "./data";
import type { TypeData } from "./types";

const day = (date: string, stock: number | null, usage: number, donations: number, est = false) => ({
  date, stock, stockEst: est, usage, usageEst: false, donations, donationsEst: false,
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
};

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
