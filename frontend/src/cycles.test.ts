import { describe, expect, it } from "vitest";
import { cancelSeries, cycleYear, dailySeries, MIN_DAYS, positionOf, typicalProfile, weekLines, yearProfiles, type DailyValue } from "./cycles";
import type { BloodType, RecordedDay, TypeData } from "./types";
import { BLOOD_TYPES } from "./types";

// Synthetic numbers only (SPEC rule 4).
const D = (s: string) => new Date(`${s}T00:00:00Z`);
function days(from: string, n: number, value: (d: Date, i: number) => number | null): DailyValue[] {
  const start = D(from).getTime();
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(start + i * 86_400_000);
    return { date, value: value(date, i), est: false };
  });
}

describe("cycle positions", () => {
  it("weekday starts on Monday", () => {
    expect(positionOf(D("2024-01-01"), "week")).toBe(0); // Monday
    expect(positionOf(D("2024-01-07"), "week")).toBe(6); // Sunday
  });
  it("meteorological seasons", () => {
    expect(positionOf(D("2024-12-05"), "season")).toBe(0);
    expect(positionOf(D("2024-02-29"), "season")).toBe(0);
    expect(positionOf(D("2024-03-01"), "season")).toBe(1);
    expect(positionOf(D("2024-08-31"), "season")).toBe(2);
    expect(positionOf(D("2024-11-30"), "season")).toBe(3);
  });
  it("weeks of the year: 7-day blocks from 1 Jan, last days join week 52", () => {
    expect(positionOf(D("2024-01-01"), "weeks")).toBe(0);
    expect(positionOf(D("2024-01-08"), "weeks")).toBe(1);
    expect(positionOf(D("2024-12-30"), "weeks")).toBe(51);
    expect(positionOf(D("2024-12-31"), "weeks")).toBe(51);
  });
  it("December belongs to the next season year", () => {
    expect(cycleYear(D("2023-12-15"), "season")).toBe(2024);
    expect(cycleYear(D("2023-12-15"), "year")).toBe(2023);
  });
});

describe("yearProfiles", () => {
  it("one line per year with the mean per day per month", () => {
    const lines = yearProfiles(days("2024-01-01", 366, (d) => d.getUTCMonth()), "year");
    expect(lines).toHaveLength(1);
    expect(lines[0]!.points).toHaveLength(12);
    expect(lines[0]!.points[3]).toMatchObject({ pos: 3, mean: 3, n: 30 });
  });
  it("drops a month with too few days", () => {
    const lines = yearProfiles(days("2024-01-01", MIN_DAYS.year - 1, () => 1), "year");
    expect(lines).toHaveLength(0);
  });
  it("winter joins December with the following Jan-Feb", () => {
    const lines = yearProfiles(days("2023-12-01", 91, () => 2), "season");
    expect(lines).toEqual([{ id: 2024, label: "2024", joinsPrev: false, points: [{ pos: 0, mean: 2, n: 91, est: false }] }]);
  });
  it("a year continues the previous one when Dec is followed by Jan", () => {
    const lines = yearProfiles(days("2024-01-01", 731, () => 1), "year");
    expect(lines.map((l) => [l.id, l.joinsPrev])).toEqual([[2024, false], [2025, true]]);
  });
  it("ignores missing values", () => {
    const lines = yearProfiles(days("2024-01-01", 31, (_, i) => (i % 2 ? null : 4)), "year");
    expect(lines).toEqual([]); // 16 days < MIN_DAYS.year
  });
});

describe("typicalProfile", () => {
  it("median and quartiles per weekday", () => {
    // Mondays 2024-01-01 .. : values 1..5
    const vals = days("2024-01-01", 35, (d, i) => (d.getUTCDay() === 1 ? i / 7 + 1 : null));
    const p = typicalProfile(vals, "week");
    expect(p).toEqual([{ pos: 0, median: 3, q1: 2, q3: 4, n: 5, est: false }]);
  });
});

describe("weekLines", () => {
  it("one line per Mon-Sun week with the raw values, joined into a spiral", () => {
    // Wed 2024-01-03 .. Sun 2024-01-14: a partial week, then a full week
    const lines = weekLines(days("2024-01-03", 12, (_, i) => i));
    expect(lines).toHaveLength(2);
    expect(lines[0]!.points.map((p) => [p.pos, p.mean])).toEqual([[2, 0], [3, 1], [4, 2], [5, 3], [6, 4]]);
    expect(lines[1]!.points).toHaveLength(7);
    expect(lines[1]!.joinsPrev).toBe(true);
    expect(lines[1]!.label).toBe("week of 08 Jan 2024");
  });
  it("does not join across a missing week", () => {
    const a = days("2024-01-01", 7, () => 1);
    const b = days("2024-01-15", 7, () => 1);
    expect(weekLines([...a, ...b]).map((l) => l.joinsPrev)).toEqual([false, false]);
  });
});

describe("series", () => {
  const rec = (date: string, stock: number | null): RecordedDay => ({
    date, stock, stockEst: false, quarantine: 0, quarantineEst: false,
    usage: 1, usageEst: false, donations: 1, donationsEst: true,
  });
  const types = Object.fromEntries(BLOOD_TYPES.map((bt): [BloodType, TypeData] => [bt, {
    desired: 10, forecast: [], forecastWithQuarantine: [],
    recorded: [rec("2024-01-01", 5), rec("2024-01-02", bt === "AB-" ? null : 5)],
  }])) as Record<BloodType, TypeData>;

  it("sums all types and skips days where a type is missing", () => {
    const s = dailySeries(types, BLOOD_TYPES, "stock");
    expect(s.map((d) => d.value)).toEqual([40, null]);
  });
  it("leaves out stock on days where every type reports 0", () => {
    const zero = Object.fromEntries(BLOOD_TYPES.map((bt): [BloodType, TypeData] => [bt, {
      ...types[bt], recorded: [rec("2024-01-01", 0), rec("2024-01-02", bt === "O+" ? 3 : 0)],
    }])) as Record<BloodType, TypeData>;
    expect(dailySeries(zero, ["O+"], "stock").map((d) => d.value)).toEqual([null, 3]);
    expect(dailySeries(zero, ["O+"], "usage").map((d) => d.value)).toEqual([1, 1]);
  });
  it("keeps the estimated flag", () => {
    expect(dailySeries(types, ["O+"], "donations")[0]!.est).toBe(true);
  });
  it("cancellations as count or % of all bookings (booked + cancelled)", () => {
    const h = [{ date: "2024-01-01", booked: 180, bookedEst: false, cancelled: 20, cancelledEst: false, byStatus: {} },
      { date: "2024-01-02", booked: 0, bookedEst: false, cancelled: 0, cancelledEst: false, byStatus: {} },
      // more cancelled than booked (happens on 12 real days): still at most 100 %
      { date: "2024-01-03", booked: 10, bookedEst: false, cancelled: 30, cancelledEst: false, byStatus: {} }];
    expect(cancelSeries(h, "count").map((d) => d.value)).toEqual([20, 0, 30]);
    expect(cancelSeries(h, "share").map((d) => d.value)).toEqual([10, null, 75]);
  });
});
