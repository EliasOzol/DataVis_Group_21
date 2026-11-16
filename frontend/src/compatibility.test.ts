import { describe, expect, it } from "vitest";
import { allocatePeriods, canGive, forecastPeriods, compatRadarValues, donorsFor, fairLevel, fullCoverage, recipientsOf, sharedSplit, spikiness, stabilityOrder } from "./compatibility";
import type { BloodType, RecordedDay } from "./types";
import { BLOOD_TYPES } from "./types";

// Synthetic numbers only (SPEC rule 4).
const all = (v: number) => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, v])) as Record<BloodType, number>;
const sum = (o: Partial<Record<BloodType, number>>) => Object.values(o).reduce((s, v) => s + (v ?? 0), 0);

describe("unchecked types are left out (TEAM 2026-11-13)", () => {
  const per = (stock: number) => ({ start: new Date(0), stock, usage: 0, donations: 0, estimated: false, stockEst: false, usageEst: false, donationsEst: false });
  const rec = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, [per(100)]])) as unknown as Parameters<typeof allocatePeriods>[0];
  const win = [new Date(0), new Date(1)] as const;
  const inc = new Set<BloodType>(BLOOD_TYPES.filter((bt) => bt !== "O-"));
  it("all compatible added: O- is no layer anywhere, the rest stays", () => {
    const [p] = allocatePeriods(rec, all(100), "full", win, inc);
    expect(p!.alloc["AB+"]["O-"]).toBeUndefined();
    expect(sum(p!.alloc["AB+"])).toBe(700); // 7 included donors x 100
  });
  it("spread evenly: only included stock is shared, left-out group gets nothing", () => {
    const [p] = allocatePeriods(rec, all(100), "split", win, inc);
    expect(sum(p!.alloc["O-"])).toBe(0);
    const totalShared = BLOOD_TYPES.reduce((s, r) => s + sum(p!.alloc[r]), 0);
    expect(totalShared).toBeCloseTo(700);
  });
});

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

describe("compatRadarValues", () => {
  const at = new Date(Date.UTC(2026, 8, 30));
  const rec = (stock: number | null) => [{
    start: at, stock, usage: 0, donations: 0, estimated: false, stockEst: false, usageEst: false, donationsEst: false,
  }];
  const recorded = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, rec(10)])) as Record<BloodType, ReturnType<typeof rec>>;

  it("split mode: % of desired per group; full mode: all compatible stock", () => {
    const split = compatRadarValues(recorded, all(10), "split", at);
    expect(split.every((v) => Math.abs((v.pct ?? 0) - 100) < 1e-6)).toBe(true);
    const full = compatRadarValues(recorded, all(10), "full", at);
    expect(full.find((v) => v.bloodType === "AB+")?.pct).toBeCloseTo(800, 6);
    expect(full.find((v) => v.bloodType === "O-")?.pct).toBeCloseTo(100, 6);
  });

  it("gives no data when a type has no stock that period", () => {
    const gap = { ...recorded, "B-": rec(null) };
    expect(compatRadarValues(gap, all(10), "split", at).every((v) => v.pct === null)).toBe(true);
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

  it("spreads surplus on evenly: extra O+ lifts all + groups, not only O+", () => {
    // O+ can give to O+, A+, B+, AB+: own 10 each + 40 surplus -> 20 each (200 %)
    const a = sharedSplit({ ...all(10), "O+": 50 }, desired);
    for (const r of ["O+", "A+", "B+", "AB+"] as const) expect(sum(a[r])).toBeCloseTo(20, 6);
    for (const r of ["O-", "A-", "B-", "AB-"] as const) expect(sum(a[r])).toBeCloseTo(10, 6);
  });

  it("is as even as the rules allow: only O- stays low when O- is short", () => {
    const stock = { ...all(20), "O-": 5 };
    const a = sharedSplit(stock, desired);
    expect(sum(a["O-"])).toBeCloseTo(5, 6); // O- can only get O-
    const rest = BLOOD_TYPES.filter((bt) => bt !== "O-").map((r) => sum(a[r]));
    for (const v of rest) expect(v).toBeCloseTo(rest[0]!, 6); // 140 / 7 = 20 each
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

describe("forecastPeriods (TEAM 2026-11-16: forecast in the compatibility view)", () => {
  const fc = (mid: number) => [{ start: new Date(0), through: new Date(0), mid, lo: mid - 10, hi: mid + 10 }];
  const f = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, fc(100)])) as unknown as Parameters<typeof forecastPeriods>[0];
  const win = [new Date(-1), new Date(1)] as const;
  it("all compatible added: AB+ gets every type, O- only its own", () => {
    const out = forecastPeriods(f, all(100), "full", win);
    expect(out["AB+"][0]).toMatchObject({ mid: 800, lo: 720, hi: 880 });
    expect(out["O-"][0]).toMatchObject({ mid: 100, lo: 90, hi: 110 });
  });
  it("spread evenly: the groups add up to the total forecast, lo <= mid <= hi", () => {
    const out = forecastPeriods(f, all(100), "split", win);
    const mids = BLOOD_TYPES.map((bt) => out[bt][0]!.mid);
    expect(mids.reduce((a, b) => a + b, 0)).toBeCloseTo(800);
    for (const bt of BLOOD_TYPES) {
      const p = out[bt][0]!;
      expect(p.lo).toBeLessThanOrEqual(p.mid);
      expect(p.mid).toBeLessThanOrEqual(p.hi);
    }
  });
});

describe("own type only (test mode, TEAM 2026-11-16)", () => {
  it("each group gets only its own stock", () => {
    const per = (bt: BloodType) => ({ start: new Date(0), stock: 10 + BLOOD_TYPES.indexOf(bt), usage: 0, donations: 0, estimated: false, stockEst: false, usageEst: false, donationsEst: false });
    const rec = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, [per(bt)]])) as unknown as Parameters<typeof allocatePeriods>[0];
    const [p] = allocatePeriods(rec, all(100), "own", [new Date(-1), new Date(1)]);
    for (const bt of BLOOD_TYPES) expect(p!.alloc[bt]).toEqual({ [bt]: 10 + BLOOD_TYPES.indexOf(bt) });
  });
});
