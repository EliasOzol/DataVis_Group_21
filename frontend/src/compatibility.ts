/**
 * Red-cell compatibility (SPEC 4.5) and the two ways of dividing stock over
 * recipient groups. Pure functions, no state.
 *
 * Rule: a donor can give to a recipient when the recipient has every antigen
 * (A, B, RhD) the donor has. O- has none (gives to all), AB+ has all (gets from all).
 */
import type { RadarValue } from "./data";
import type { BloodType, ForecastPeriod, RecordedDay, TypePeriod } from "./types";
import { BLOOD_TYPES } from "./types";

function antigens(bt: BloodType): { a: boolean; b: boolean; d: boolean } {
  const abo = bt.slice(0, -1);
  return { a: abo.includes("A"), b: abo.includes("B"), d: bt.endsWith("+") };
}

/** CSS colour token of a blood type in the compatibility view (theme.css). */
export function btColor(bt: BloodType): string {
  return `var(--bt-${bt.slice(0, -1)}${bt.endsWith("+") ? "pos" : "neg"})`;
}

/**
 * Types whose layer also gets a diagonal texture (4.6.8). Was O- with the placeholder
 * colours (best touching pair CVD ΔE 6.9 < 8). With the team palette (SPEC 5.1) every
 * touching pair stays apart (closest O- / B-, protanopia, ΔE 18), so none is needed.
 */
export const TEXTURED: ReadonlySet<BloodType> = new Set<BloodType>();

export function canGive(donor: BloodType, recipient: BloodType): boolean {
  const g = antigens(donor);
  const r = antigens(recipient);
  return (!g.a || r.a) && (!g.b || r.b) && (!g.d || r.d);
}

/** Donor types that can give to `recipient` (always includes the recipient itself). */
export function donorsFor(recipient: BloodType): BloodType[] {
  return BLOOD_TYPES.filter((d) => canGive(d, recipient));
}

/** Recipient types that `donor` can give to. */
export function recipientsOf(donor: BloodType): BloodType[] {
  return BLOOD_TYPES.filter((r) => canGive(donor, r));
}

/**
 * Spikiness of a stock series: standard deviation of the day-to-day change
 * divided by the mean stock (coefficient of variation of the daily change).
 * Lower = more stable. Working definition, SPEC 4.5 / open question 10.
 */
export function spikiness(days: readonly RecordedDay[]): number {
  const vals = days.map((d) => d.stock);
  const changes: number[] = [];
  for (let i = 1; i < vals.length; i++) {
    const a = vals[i - 1];
    const b = vals[i];
    if (a != null && b != null) changes.push(b - a);
  }
  const stocks = vals.filter((v): v is number => v != null);
  if (changes.length < 2 || stocks.length === 0) return Infinity;
  const mean = stocks.reduce((s, v) => s + v, 0) / stocks.length;
  if (mean <= 0) return Infinity;
  const m = changes.reduce((s, v) => s + v, 0) / changes.length;
  const sd = Math.sqrt(changes.reduce((s, v) => s + (v - m) ** 2, 0) / (changes.length - 1));
  return sd / mean;
}

/** All blood types, most stable first (= bottom of every stack). Ties keep BLOOD_TYPES order. */
export function stabilityOrder(series: Record<BloodType, readonly RecordedDay[]>): BloodType[] {
  const score = new Map(BLOOD_TYPES.map((bt) => [bt, spikiness(series[bt])]));
  return [...BLOOD_TYPES].sort((a, b) => (score.get(a) ?? 0) - (score.get(b) ?? 0));
}

/** units[recipient][donor]: the part of the donor's stock shown under that recipient. */
export type Allocation = Record<BloodType, Partial<Record<BloodType, number>>>;

function emptyAllocation(): Allocation {
  return Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, {}])) as Allocation;
}

/** Mode "everything that could cover it": every compatible donor's full stock (double counted). */
export function fullCoverage(stock: Record<BloodType, number>): Allocation {
  const out = emptyAllocation();
  for (const r of BLOOD_TYPES) for (const d of donorsFor(r)) out[r][d] = stock[d];
  return out;
}

/**
 * Highest level L (as a fraction of desired stock) that EVERY recipient group can
 * reach at the same time, each unit going to one compatible group only.
 * By the supply-demand theorem (Gale/Hall) this is the minimum over all groups S
 * of recipients of: stock of donors that can give to someone in S / desired of S.
 * 8 types -> 255 groups, cheap.
 */
export function fairLevel(stock: Record<BloodType, number>, desired: Record<BloodType, number>): number {
  const lv = evenLevels(stock, desired);
  // the first round of the even spread is exactly this level: the lowest group
  const vals = BLOOD_TYPES.filter((bt) => desired[bt] > 0).map((bt) => lv[bt]);
  return vals.length ? Math.min(...vals) : 0;
}

/**
 * Even levels (fraction of desired) per recipient group: "water filling".
 * Lift all groups together until some group cannot go higher (its compatible
 * donors are used up), freeze it, keep lifting the rest with what is left, and so
 * on. The result is as even as the compatibility rules allow, and the lowest
 * group is as high as possible (lexicographic max-min).
 *
 * Each round is exact (Gale/Hall): for every set M of groups, the stock of donors
 * that can give to M must cover the frozen groups' fixed need in M plus
 * L x desired of the unfrozen groups in M.
 */
export function evenLevels(stock: Record<BloodType, number>, desired: Record<BloodType, number>): Record<BloodType, number> {
  const n = BLOOD_TYPES.length;
  const st = BLOOD_TYPES.map((bt) => Math.max(0, stock[bt]));
  const de = BLOOD_TYPES.map((bt) => desired[bt]);
  const supply = maskSum(st, DONOR_MASK);
  const lv = new Array<number>(n).fill(0);
  let frozen = 0;
  de.forEach((d, i) => { if (d <= 0) frozen |= 1 << i; });
  const all = (1 << n) - 1;
  while (frozen !== all) {
    let best = Infinity;
    let tight = 0;
    for (let mask = 1; mask <= all; mask++) {
      let free = 0;
      let fixed = 0;
      for (let i = 0; i < n; i++) {
        if (!(mask & (1 << i))) continue;
        if (frozen & (1 << i)) fixed += lv[i]! * de[i]!;
        else free += de[i]!;
      }
      if (free <= 0) continue;
      const L = Math.max(0, (supply[mask]! - fixed) / free);
      if (L < best - 1e-9) { best = L; tight = mask & ~frozen; }
      else if (Math.abs(L - best) <= 1e-9) tight |= mask & ~frozen;
    }
    if (!tight) break; // safety, should not happen
    for (let i = 0; i < n; i++) if (tight & (1 << i)) lv[i] = best;
    frozen |= tight;
  }
  return Object.fromEntries(BLOOD_TYPES.map((bt, i) => [bt, lv[i]!])) as Record<BloodType, number>;
}

/**
 * DONOR_MASK[m]: bit set of donor types that can give to at least one recipient
 * in the bit set m. Fixed by the rules, so computed once.
 */
const DONOR_MASK: readonly number[] = (() => {
  const n = BLOOD_TYPES.length;
  const out = [0];
  for (let mask = 1; mask < 1 << n; mask++) {
    let d = 0;
    BLOOD_TYPES.forEach((donor, i) => {
      if (BLOOD_TYPES.some((r, j) => mask & (1 << j) && canGive(donor, r))) d |= 1 << i;
    });
    out.push(d);
  }
  return out;
})();

/** For every recipient set m: total stock of the donors in DONOR_MASK[m]. */
function maskSum(stock: readonly number[], donorMask: readonly number[]): number[] {
  return donorMask.map((d) => {
    let s = 0;
    for (let i = 0; i < stock.length; i++) if (d & (1 << i)) s += stock[i]!;
    return s;
  });
}

/**
 * Mode "shared split" ("spread evenly"): every unit counted once (the 8 groups
 * add up to the real total), spread as evenly as the rules allow (evenLevels)
 * [TEAM idea 2026-11-12, method PROPOSAL, SPEC 4.5, OPEN q.11].
 *
 * Steps:
 * 1. Target per recipient = its even level x desired.
 * 2. Own type first. This never makes the target unreachable: anyone who can use
 *    a unit of type X can also use every unit that X itself can receive.
 * 3. The rest of each target from other compatible donors, by max flow. Donors
 *    that can serve the fewest groups are tried first, so O- is used last.
 * 4. Leftover stock (rounding only) stays with its own type.
 */
export function sharedSplit(stock: Record<BloodType, number>, desired: Record<BloodType, number>): Allocation {
  const lv = evenLevels(stock, desired);
  const out = emptyAllocation();
  const left = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, Math.max(0, stock[bt])])) as Record<BloodType, number>;
  const need = {} as Record<BloodType, number>;
  for (const r of BLOOD_TYPES) {
    const target = (lv[r] ?? 0) * desired[r];
    const own = Math.min(left[r], target);
    out[r][r] = own;
    left[r] -= own;
    need[r] = target - own;
  }
  const flow = maxFlow(left, need);
  for (const [d, r, f] of flow) {
    out[r][d] = (out[r][d] ?? 0) + f;
    left[d] -= f;
  }
  for (const d of BLOOD_TYPES) out[d][d] = (out[d][d] ?? 0) + Math.max(0, left[d]);
  return out;
}

/** "own": no compatibility at all, each group only its own stock (a test view: the same values as
 *  Per blood type) [user, 2026-12-07] */
export type CompatMode = "split" | "full" | "own";

/** Mode "own": every group keeps its own type's stock, nothing is shared. */
function ownOnly(stock: Record<BloodType, number>): Allocation {
  const out = emptyAllocation();
  for (const bt of BLOOD_TYPES) out[bt][bt] = Math.max(0, stock[bt]);
  return out;
}

export interface AllocatedPeriod {
  start: Date;
  alloc: Allocation;
  /** any of the 8 stock values in this period came from a hidden "<5" */
  estimated: boolean;
}

/**
 * Allocation per period, for periods starting in `window` where all 8 types have
 * a stock value (otherwise the period is left out and the chart shows a gap).
 *
 * `included`: the blood types switched on in the menu [TEAM, 2026-11-13]. Types left
 * out give no stock as donors (they disappear as layers in every chart, both modes),
 * and in "spread evenly" they also get no share as recipients, so the shared stock is
 * spread over the included groups only.
 */
export function allocatePeriods(
  recorded: Record<BloodType, readonly TypePeriod[]>,
  desired: Record<BloodType, number>,
  mode: CompatMode,
  window: readonly [Date, Date],
  included: ReadonlySet<BloodType> = new Set(BLOOD_TYPES),
): AllocatedPeriod[] {
  const inc = (bt: BloodType) => included.has(bt);
  const desiredIn = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, inc(bt) ? desired[bt] : 0])) as Record<BloodType, number>;
  const byStart = new Map<number, { stock: Partial<Record<BloodType, number>>; est: boolean }>();
  for (const bt of BLOOD_TYPES) {
    for (const p of recorded[bt]) {
      if (p.start < window[0] || p.start >= window[1] || p.stock === null) continue;
      const k = p.start.getTime();
      const e = byStart.get(k) ?? { stock: {}, est: false };
      e.stock[bt] = p.stock;
      e.est = e.est || p.stockEst;
      byStart.set(k, e);
    }
  }
  const out: AllocatedPeriod[] = [];
  for (const [k, { stock, est }] of [...byStart.entries()].sort((a, b) => a[0] - b[0])) {
    if (!BLOOD_TYPES.every((bt) => stock[bt] !== undefined)) continue;
    // left-out types give no stock
    const s = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, inc(bt) ? stock[bt]! : 0])) as Record<BloodType, number>;
    const alloc = mode === "split" ? sharedSplit(s, desiredIn) : mode === "own" ? ownOnly(s) : fullCoverage(s);
    // and do not appear as layers at all (not even as a zero layer)
    for (const r of BLOOD_TYPES) for (const d of BLOOD_TYPES) if (!inc(d)) delete alloc[r][d];
    out.push({ start: new Date(k), alloc, estimated: est });
  }
  return out;
}

/**
 * Radar values in the compatibility view: per recipient group, the stock that
 * covers it (shared split or everything compatible) as % of its desired stock,
 * for the period starting `at`. Recorded only: a period without complete stock
 * gives "no data".
 */
/** Forecast of the compatible stock for one recipient group: demo, a range (V4). */
export interface CompatForecast {
  start: Date; mid: number; lo: number; hi: number;
  /** the mid forecast split by donor type (same rule), for the blurred stacked layers [TEAM, 2026-11-17] */
  byDonor: Partial<Record<BloodType, number>>;
}

/**
 * Forecast in the compatibility view [TEAM, 2026-11-16]: the per-type demo forecast
 * (mid, lo, hi) is divided over the groups with the same rule as the recorded stock,
 * once for each of the three values, and summed per recipient. Taking every type at
 * its lo (or hi) at once makes the range wider than a true range of the sum would be:
 * conservative, fine for the demo baseline.
 */
export function forecastPeriods(
  forecast: Record<BloodType, readonly ForecastPeriod[]>,
  desired: Record<BloodType, number>,
  mode: CompatMode,
  window: readonly [Date, Date],
  included: ReadonlySet<BloodType> = new Set(BLOOD_TYPES),
): Record<BloodType, CompatForecast[]> {
  const asPeriods = (k: "mid" | "lo" | "hi") => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt,
    forecast[bt].map((f): TypePeriod => ({ start: f.start, stock: f[k], usage: 0, donations: 0,
      estimated: false, stockEst: false, usageEst: false, donationsEst: false }))])) as Record<BloodType, TypePeriod[]>;
  const midAlloc = new Map<number, AllocatedPeriod>();
  const totals = (k: "mid" | "lo" | "hi") => {
    const m = new Map<number, Record<BloodType, number>>();
    for (const per of allocatePeriods(asPeriods(k), desired, mode, window, included)) {
      if (k === "mid") midAlloc.set(per.start.getTime(), per);
      m.set(per.start.getTime(), Object.fromEntries(BLOOD_TYPES.map((r) =>
        [r, Object.values(per.alloc[r]).reduce((s, v) => s + (v ?? 0), 0)])) as Record<BloodType, number>);
    }
    return m;
  };
  const [mid, lo, hi] = [totals("mid"), totals("lo"), totals("hi")];
  const out = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, [] as CompatForecast[]])) as Record<BloodType, CompatForecast[]>;
  for (const [t, m] of [...mid.entries()].sort((a, b) => a[0] - b[0])) {
    const l = lo.get(t);
    const h = hi.get(t);
    if (!l || !h) continue;
    for (const bt of BLOOD_TYPES) {
      const v = [l[bt], m[bt], h[bt]];
      out[bt].push({ start: new Date(t), mid: m[bt], lo: Math.min(...v), hi: Math.max(...v), byDonor: { ...midAlloc.get(t)?.alloc[bt] } });
    }
  }
  return out;
}

export function compatRadarValues(
  recorded: Record<BloodType, readonly TypePeriod[]>,
  desired: Record<BloodType, number>,
  mode: CompatMode,
  at: Date,
  included: ReadonlySet<BloodType> = new Set(BLOOD_TYPES),
): RadarValue[] {
  const [per] = allocatePeriods(recorded, desired, mode, [at, new Date(at.getTime() + 1)], included);
  return BLOOD_TYPES.map((bt) => {
    // a left-out group gets no share in "spread evenly": no value rather than a misleading 0 %
    const value = per && (mode === "full" || included.has(bt))
      ? Object.values(per.alloc[bt]).reduce((s, v) => s + (v ?? 0), 0) : null;
    return {
      bloodType: bt,
      value,
      desired: desired[bt],
      pct: value === null ? null : (100 * value) / desired[bt],
      isForecast: false,
      estimated: per?.estimated ?? false,
    };
  });
}

const EPS = 1e-9;

/**
 * Fixed donor order [user, 2026-11-30; was Edmonds-Karp max flow, which took whichever path it found
 * first, so the donor that filled a group could swap from one day to the next, e.g. AB+ from A+ one
 * day and from O+ the next, with the same total]. Now a min-cost max flow on
 * source -> donor -> recipient -> sink (8 + 8 nodes): every donor -> recipient link costs the number
 * of groups that donor can give to, so the most specific donors are used first and O- (gives to all 8)
 * last; ties are broken by the fixed blood-type order. The amount each group gets is the same as
 * before (the even levels decide it); only WHICH donor fills it is now fixed, so the stacked layers
 * only change when the stock really changes. Returns positive flows as [donor, recipient, units].
 */
function maxFlow(supply: Record<BloodType, number>, demand: Record<BloodType, number>):
  [BloodType, BloodType, number][] {
  const n = BLOOD_TYPES.length;
  const S = 2 * n;
  const T = 2 * n + 1;
  const size = 2 * n + 2;
  const cap = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const cost = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const adj = Array.from({ length: size }, () => [] as number[]);
  const link = (a: number, b: number, c: number, w = 0) => {
    cap[a]![b] = c;
    cost[a]![b] = w;
    cost[b]![a] = -w;
    adj[a]!.push(b);
    adj[b]!.push(a);
  };
  BLOOD_TYPES.forEach((d, i) => link(S, i, Math.max(0, supply[d])));
  BLOOD_TYPES.forEach((r, j) => link(n + j, T, Math.max(0, demand[r])));
  BLOOD_TYPES.forEach((d, i) => {
    // preference: specific donors cheap, universal ones expensive; tiny fixed tie-break by type order
    const rank = recipientsOf(d).length;
    BLOOD_TYPES.forEach((r, j) => {
      if (i !== j && canGive(d, r)) link(i, n + j, Infinity, rank + 0.01 * i + 0.0001 * j);
    });
  });
  const orig = cap.map((row) => [...row]);
  // successive shortest paths (Bellman-Ford: the residual graph has negative costs)
  for (;;) {
    const dist = new Array<number>(size).fill(Infinity);
    const prev = new Array<number>(size).fill(-1);
    dist[S] = 0;
    for (let k = 0; k < size; k++) {
      let changed = false;
      for (let u = 0; u < size; u++) {
        if (dist[u] === Infinity) continue;
        for (const v of adj[u]!) {
          if (cap[u]![v]! > EPS && dist[u]! + cost[u]![v]! < dist[v]! - 1e-12) {
            dist[v] = dist[u]! + cost[u]![v]!;
            prev[v] = u;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    if (prev[T] === -1) break;
    let push = Infinity;
    for (let v = T; v !== S; v = prev[v]!) push = Math.min(push, cap[prev[v]!]![v]!);
    if (!(push > EPS) || push === Infinity) break;
    for (let v = T; v !== S; v = prev[v]!) {
      cap[prev[v]!]![v]! -= push;
      cap[v]![prev[v]!]! += push;
    }
  }
  const out: [BloodType, BloodType, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const o = orig[i]![n + j]!;
      if (o === 0) continue;
      const used = o === Infinity ? cap[n + j]![i]! : o - cap[i]![n + j]!;
      if (used > EPS) out.push([BLOOD_TYPES[i]!, BLOOD_TYPES[j]!, used]);
    }
  }
  return out;
}
