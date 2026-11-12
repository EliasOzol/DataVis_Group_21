import { describe, expect, it } from "vitest";
import { canGive, donorsFor, fairLevel, fullCoverage, recipientsOf, sharedSplit, spikiness, stabilityOrder } from "./compatibility";
import type { BloodType, RecordedDay } from "./types";
import { BLOOD_TYPES } from "./types";

// Synthetic numbers only (SPEC rule 4).
const all = (v: number) => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, v])) as Record<BloodType, number>;
const sum = (o: Partial<Record<BloodType, number>>) => Object.values(o).reduce((s, v) => s + (v ?? 0), 0);

describe("compatibility rules (SPEC 4.5 table)", () => {
  it("matches the table", () => {
    expect(recipientsOf("O-").sort()).toEqual([...BLOOD_TYPES].sort());
    expect(recipientsOf("O+").sort()).toEqual(["A+", "AB+", "B+", "O+"]);
    expect(recipientsOf("A-").sort()).toEqual(["A+", "A-", "AB+", "AB-"]);
    expect(recipientsOf("A+").sort()).toEqual(["A+", "AB+"]);
    expect(recipientsOf("B-").sort()).toEqual(["AB+", "AB-", "B+", "B-"]);
    expect(recipientsOf("B+").sort()).toEqual(["AB+", "B+"]);
    expect(recipientsOf("AB-").sort()).toEqual(["AB+", "AB-"]);
    expect(recipientsOf("AB+")).toEqual(["AB+"]);
  });
  it("O- receives from 1 type, AB+ from all 8", () => {
    expect(donorsFor("O-")).toEqual(["O-"]);
    expect(donorsFor("AB+")).toHaveLength(8);
    expect(canGive("A+", "A-")).toBe(false);
  });
});

describe("stability order", () => {
  const series = (vals: number[]): RecordedDay[] => vals.map((stock, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, "0")}`, stock, stockEst: false, quarantine: 0, quarantineEst: false,
    usage: 0, usageEst: false, donations: 0, donationsEst: false,
  }));
  it("puts the calmest series first", () => {
    const calm = series([100, 101, 100, 101, 100]);
    const spiky = series([100, 150, 60, 140, 70]);
    expect(spikiness(calm)).toBeLessThan(spikiness(spiky));
    const s = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, bt === "O-" ? calm : spiky])) as Record<BloodType, RecordedDay[]>;
    expect(stabilityOrder(s)[0]).toBe("O-");
  });
});

describe("fullCoverage (double counted)", () => {
  it("shows every compatible donor's full stock", () => {
    const a = fullCoverage(all(10));
    expect(sum(a["AB+"])).toBe(80);
    expect(sum(a["O-"])).toBe(10);
  });
});

describe("sharedSplit", () => {
  const desired = all(10);

  it("counts every unit once and respects compatibility", () => {
    const stock = { ...all(10), "O-": 30, "AB+": 2, "B-": 0 };
    const a = sharedSplit(stock, desired);
    const total = sum(stock);
    expect(BLOOD_TYPES.reduce((s, r) => s + sum(a[r]), 0)).toBeCloseTo(total, 6);
    for (const d of BLOOD_TYPES) {
      expect(BLOOD_TYPES.reduce((s, r) => s + (a[r][d] ?? 0), 0)).toBeCloseTo(stock[d], 6);
    }
    for (const r of BLOOD_TYPES) {
      for (const d of Object.keys(a[r]) as BloodType[]) {
        if ((a[r][d] ?? 0) > 1e-9) expect(canGive(d, r)).toBe(true);
      }
    }
  });

  it("lifts the worst-off group: a short type is covered from O- surplus", () => {
    const stock = { ...all(10), "O-": 30, "B-": 0 };
    // B- can only get B- and O-. Total supply 100 over need 80 -> but O- must also
    // cover O-; the fair level is limited by the whole set, not by B- alone.
    const L = fairLevel(stock, desired);
    const a = sharedSplit(stock, desired);
    for (const r of BLOOD_TYPES) expect(sum(a[r]) / desired[r]).toBeGreaterThanOrEqual(L - 1e-6);
    expect(sum(a["B-"])).toBeGreaterThan(0);
    expect(a["B-"]["O-"]).toBeGreaterThan(0);
  });

  it("uses the own type first", () => {
    const a = sharedSplit(all(10), desired);
    for (const r of BLOOD_TYPES) expect(a[r][r]).toBeCloseTo(10, 6);
  });

  it("fair level is limited by O-, which only O- can use", () => {
    // O- recipients can only get O-: level <= 5/10
    expect(fairLevel({ ...all(50), "O-": 5 }, desired)).toBeCloseTo(0.5, 6);
  });
});
