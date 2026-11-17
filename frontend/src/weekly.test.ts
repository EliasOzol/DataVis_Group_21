import { describe, expect, it } from "vitest";
import { calendarDays, relScale, weekdayTypical, weekRows } from "./weekly";
import type { DailyValue } from "./cycles";

// Synthetic numbers only (SPEC rule 4). 2024-01-01 is a Monday.
const D = (s: string) => new Date(`${s}T00:00:00Z`);
function days(from: string, n: number, value: (i: number) => number | null): DailyValue[] {
  const t = D(from).getTime();
  return Array.from({ length: n }, (_, i) => ({ date: new Date(t + i * 86_400_000), value: value(i), est: false }));
}

describe("weekRows", () => {
  it("compares each day with its own week's average", () => {
    // week 1 around 100, week 2 around 200: the same shape in % for both
    const shape = [-10, -5, 0, 5, 10, 0, 0];
    const d = days("2024-01-01", 14, (i) => (i < 7 ? 100 : 200) * (1 + shape[i % 7]! / 100));
    const w = weekRows(d, D("2024-01-01"), D("2024-01-15"));
    expect(w).toHaveLength(2);
    for (const row of w) row.rel.forEach((v, i) => expect(v).toBeCloseTo(shape[i]!, 6));
    expect(w[1]!.mean).toBeCloseTo(200, 6);
  });
  it("keeps only whole Monday-Sunday weeks inside the window with enough days", () => {
    const d = days("2024-01-01", 21, (i) => (i >= 7 && i < 10 ? null : 50)); // week 2 has only 4 days
    const w = weekRows(d, D("2024-01-03"), D("2024-01-22"));
    expect(w.map((r) => r.start.toISOString().slice(0, 10))).toEqual(["2024-01-15"]); // week 1 starts before the window
  });
  it("leaves out a week whose average is 0", () => {
    expect(weekRows(days("2024-01-01", 7, () => 0), D("2024-01-01"), D("2024-01-08"))).toEqual([]);
  });
});

describe("weekdayTypical", () => {
  it("gives the median and middle 50 % per weekday", () => {
    const d = days("2024-01-01", 28, (i) => 100 + (i % 7 === 4 ? 10 + Math.floor(i / 7) : 0));
    const t = weekdayTypical(weekRows(d, D("2024-01-01"), D("2024-01-29")));
    expect(t[4]!.n).toBe(4);
    expect(t[4]!.median).toBeGreaterThan(t[0]!.median); // Friday above Monday
    expect(t[4]!.q1).toBeLessThanOrEqual(t[4]!.median);
  });
});

describe("calendarDays", () => {
  it("compares a day with the average of the 91 days around it", () => {
    const d = days("2024-01-01", 200, (i) => (i === 100 ? 150 : 100));
    const c = calendarDays(d, D("2024-01-01"), D("2024-08-01"));
    const day100 = c.find((x) => x.date.getTime() === d[100]!.date.getTime())!;
    expect(day100.rel).toBeGreaterThan(45);
    expect(c[0]!.rel).toBeNull(); // not enough days around the first day
  });
});

describe("relScale", () => {
  it("rounds the 90th percentile up to 5, at least 5", () => {
    expect(relScale([1, -2, 3])).toBe(5);
    expect(relScale([...Array(8).fill(1), 23, 23])).toBe(25);
    expect(relScale([null])).toBe(10);
  });
});
