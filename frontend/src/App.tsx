import { quantile, utcDay, utcFormat, utcMonth } from "d3";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  aggregateBookingHistory, aggregateBookings, aggregateFlowForecast, aggregateForecast, aggregateType, bookedShare, bookingHistoryFor, dataStart, parseDate,
  periodEnd, periodStart, radarValues, windowFor, withQuarantine,
} from "./data";
import { YearSlider } from "./components/YearSlider";
import { BookingsPanel } from "./components/BookingsPanel";
import { RadarOverview } from "./components/RadarOverview";
import { SlotHeatmap } from "./components/SlotHeatmap";
import { COMPARE_LABEL, MAX_YEARS_BACK, TypeRow, yearBackLabel, yearsBackOpacity, type CompareMode } from "./components/TypeRow";
import { CompatibilityRow } from "./components/CompatibilityRow";
import type { Selection } from "./components/SelectionNumbers";
import { ExploreView } from "./components/ExploreView";
import { FrontPage } from "./components/FrontPage";
import { allocatePeriods, btColor, compatRadarValues, forecastPeriods, TEXTURED, type CompatMode } from "./compatibility";
import type { BloodType, DemoData, ForecastPeriod, Granularity, TimeRange, TypePeriod } from "./types";
import { BLOOD_TYPES } from "./types";

/** width of an element, measured whenever it is mounted [user, 2026-12-07: a callback ref, since the page
 *  now opens on Front, where <main> is not rendered; the old mount-only effect never measured it, so
 *  the charts stayed at the 800 px fallback and looked squeezed] */
function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/** order everywhere, incl. the radar and the compatibility layers [TEAM, 2026-11-16] */
const MENU_ORDER: readonly BloodType[] = BLOOD_TYPES;

/** the question each view answers, shown in the middle of the header [user, 2026-11-24] */
const VIEW_QUESTION: Record<"type" | "compat" | "bookings" | "explore", (days: number) => string> = {
  type: (d) => `Do we have enough of each blood type, and where is the stock heading in the next ${d} days?`,
  compat: () => "If blood that can safely be given instead is counted too (e.g. O− for anyone), is each patient group covered?",
  bookings: () => "How many donors book, cancel or don't show up, and which time slots are full or left empty?",
  explore: () => "Do stock, usage and donations follow a pattern that repeats each week, month or season?",
};

const COMPAT_LABEL: Record<CompatMode, string> = { split: "Spread evenly", full: "All compatible added", own: "Own type only" };

const GRAN_RANK: Record<Granularity, number> = { day: 0, week: 1, month: 2 };
const PERIOD_FMT = { day: utcFormat("%a %d %b %Y"), week: utcFormat("week of %d %b %Y"), month: utcFormat("%B %Y") };

export function App({ data }: { data: DemoData }) {
  const asOf = useMemo(() => parseDate(data.asOf), [data]);
  const [granularity, setGranularity] = useState<Granularity>("day");
  /** hovered period and the granularity of the chart it was hovered in (a zoomed chart can show days) */
  const [hover, setHover] = useState<{ d: Date; g: Granularity } | null>(null);
  /** the hovered period as seen by a chart with granularity `g`: the period containing it, or null if `g` is finer */
  const hoveredFor = (g: Granularity): Date | null =>
    !hover ? null : GRAN_RANK[g] >= GRAN_RANK[hover.g] ? periodStart(hover.d, g) : null;
  /** range dragged on ONE chart: only that chart zooms, the table shows only that type [TEAM, 2026-11-12] */
  const [selection, setSelection] = useState<Selection | null>(null);
  const clearSelection = () => setSelection(null);
  /** range marked by dragging on any chart: highlighted on all charts with its start and end
   *  date, NOT zoomed; "Zoom in" zooms to it [TEAM, 2026-11-16: dragging must not zoom by itself] */
  const [marked, setMarked] = useState<Selection | null>(null);
  /** stock line = free (default) or free + quarantined [TEAM, 2026-11-12] */
  const [inclQuarantine, setInclQuarantine] = useState(false);
  /** per blood type (weather reports) or compatibility (SPEC 4.5, own branch) */
  /** "bookings": own view for bookings [TEAM, 2026-11-23]; Explore stays but is not shown to the client */
  /** "front": the front page, the view the report opens on [user, 2026-12-07; was "type"] */
  const [view, setView] = useState<"front" | "type" | "compat" | "bookings" | "explore">("front");
  /** Explore view (4.6.3 / 4.6.4): the Period buttons pick the circle (Day = weekdays,
   *  Week = 52 weeks, Month = 12 months); the Season button switches to the four seasons [TEAM, 2026-11-13] */
  /** Explore opens with the typical overlay on, for now [TEAM, 2026-11-16, 4.6.23] */
  const [showTypical, setShowTypical] = useState(true);
  /** Explore radar click: show only that type; clicking the only shown type again shows all types */
  const pickExplore = (bt: BloodType) =>
    setSelected((s) => (s.size === 1 && s.has(bt) ? new Set(BLOOD_TYPES) : new Set([bt])));
  /** starts on "All compatible added": less confusing as a first view [TEAM, 2026-11-13] */
  const [compatMode, setCompatMode] = useState<CompatMode>("full");
  /** Per blood type: Compare overlay, starts on None (the normal view) [user, 2026-12-07] */
  const [compare, setCompare] = useState<CompareMode>("none");
  /** Bookings: Numbers or Percentage for the bookings bars AND the slot heatmaps, starts on Percentage
   *  [user, 2026-12-07; was a switch on the slot heatmap card] */
  const [bookMode, setBookMode] = useState<"numbers" | "percent">("percent");
  /** Bookings, Percentage: a slot cell resting on fewer places than this is shown black with "n=X"
   *  instead of a % [user, 2026-12-07, from slot-heatmap-threshold.html] */
  const [slotThreshold, setSlotThreshold] = useState(0); // starts on 0 = every cell shown [user, 2026-12-07]

  const agg = useMemo(() => {
    const out = {} as Record<BloodType, ReturnType<typeof build>>;
    function build(bt: BloodType) {
      const td = inclQuarantine ? withQuarantine(data.types[bt]) : data.types[bt];
      return { desired: td.desired, recorded: aggregateType(td, granularity), forecast: aggregateForecast(td, granularity),
        flow: aggregateFlowForecast(td, granularity) };
    }
    for (const bt of BLOOD_TYPES) out[bt] = build(bt);
    return out;
  }, [data, granularity, inclQuarantine]);
  /** day data for a zoomed chart that drills down from week / month (4.6.7) */
  const aggDay = useMemo(() => {
    if (granularity === "day") return agg;
    const out = {} as typeof agg;
    for (const bt of BLOOD_TYPES) {
      const td = inclQuarantine ? withQuarantine(data.types[bt]) : data.types[bt];
      out[bt] = { desired: td.desired, recorded: aggregateType(td, "day"), forecast: aggregateForecast(td, "day"),
        flow: aggregateFlowForecast(td, "day") };
    }
    return out;
  }, [agg, data, granularity, inclQuarantine]);
  /** daily recorded stock per type (time in ms), for the average line */
  const dailyStock = useMemo(() => {
    const out = {} as Record<BloodType, { t: number; v: number }[]>;
    for (const bt of BLOOD_TYPES) {
      const td = inclQuarantine ? withQuarantine(data.types[bt]) : data.types[bt];
      out[bt] = td.recorded.flatMap((r) => (r.stock === null ? [] : [{ t: parseDate(r.date).getTime(), v: r.stock }]));
    }
    return out;
  }, [data, inclQuarantine]);
  /** front page [user, 2026-12-07]: the latest recorded stock per type (up to the data date) and that day */
  const front = useMemo(() => {
    const cap = asOf.getTime();
    let last = 0;
    const rows = BLOOD_TYPES.map((bt) => {
      let p: { t: number; v: number } | null = null;
      for (const d of dailyStock[bt]) if (d.t <= cap && (!p || d.t > p.t)) p = d;
      if (p && p.t > last) last = p.t;
      return { bloodType: bt, stock: p?.v ?? null, desired: data.types[bt].desired };
    });
    return { rows, date: new Date(last || cap) };
  }, [dailyStock, asOf, data]);
  /** average stock of the recorded days inside the shown time window (the chart's zoom if zoomed);
   *  forecast days are not included [TEAM, 2026-11-13: follows the window, replaces "all recorded data"] */
  const averageIn = (bt: BloodType, r: TimeRange): number | null => {
    const [a, b] = [r[0].getTime(), r[1].getTime()];
    let sum = 0;
    let n = 0;
    for (const d of dailyStock[bt]) if (d.t >= a && d.t < b) { sum += d.v; n += 1; }
    return n ? sum / n : null;
  };
  /** Option B "usually below" [TEAM, 2026-11-17]: types whose stock (free, or free + quarantine)
   *  was below desired on >= 90 % of the recorded days in the 12 months up to the data date */
  const usuallyBelow = useMemo(() => {
    const to = utcDay.offset(asOf, 1).getTime();
    const from = utcDay.offset(asOf, -364).getTime();
    return new Set(BLOOD_TYPES.filter((bt) => {
      const days = dailyStock[bt].filter((d) => d.t >= from && d.t < to && d.v > 0);
      return days.length > 0 && days.filter((d) => d.v < data.types[bt].desired).length / days.length >= 0.9;
    }));
  }, [dailyStock, asOf, data]);
  /** usual range per type for the overview band (Option A sketch, docs/sketches/overview-sketches.html):
   *  middle 50 % (p25–p75) of the recorded days in the 12 months up to the data date, as % of desired.
   *  Same days as "usually below" (stock > 0). */
  const usualRange = useMemo(() => {
    const to = utcDay.offset(asOf, 1).getTime();
    const from = utcDay.offset(asOf, -364).getTime();
    const out: Partial<Record<BloodType, [number, number]>> = {};
    for (const bt of BLOOD_TYPES) {
      const year = dailyStock[bt].filter((d) => d.t >= from && d.t < to && d.v > 0).map((d) => d.v).sort((a, b) => a - b);
      const lo = quantile(year, 0.25);
      const hi = quantile(year, 0.75);
      const desired = data.types[bt].desired;
      if (lo !== undefined && hi !== undefined && desired > 0) out[bt] = [(100 * lo) / desired, (100 * hi) / desired];
    }
    return out;
  }, [dailyStock, asOf, data]);
  // Layer order bottom → top = the one blood-type order O-, O+, A-, A+, B-, B+, AB-, AB+
  // [TEAM, 2026-11-16; replaces the stability order of SPEC 4.5]. Colour check passes for it (5.1).
  const order = BLOOD_TYPES;
  const desiredMap = useMemo(
    () => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, data.types[bt].desired])) as Record<BloodType, number>, [data]);
  const start = useMemo(() => dataStart(data), [data]);
  const forecastDays = data.types[BLOOD_TYPES[0]].forecast.length;
  // End of the slider: day after the last forecast / demo-booking day.
  const end = useMemo(() => {
    const last = [...BLOOD_TYPES.flatMap((bt) => data.types[bt].forecast.map((f) => f.date)),
      ...data.bookingsDemo.map((b) => b.date), data.asOf].sort().at(-1) ?? data.asOf;
    return utcDay.offset(parseDate(last), 1);
  }, [data]);
  const defaultRange = useMemo<TimeRange>(() => {
    const [a, b] = windowFor("day", asOf);
    return [a < start ? start : a, b > end ? end : b];
  }, [asOf, start, end]);
  /** the reset button says what it shows: the recorded weeks up to the data date, plus the forecast
   *  (default: "Last 6 weeks") [user, 2026-11-30: "Latest weeks" did not say how many] */
  const resetProps = useMemo(() => {
    const weeks = Math.round(utcDay.count(defaultRange[0], utcDay.offset(asOf, 1)) / 7);
    const ahead = Math.max(0, utcDay.count(utcDay.offset(asOf, 1), defaultRange[1]));
    const f = utcFormat("%d %b");
    return {
      resetLabel: `Last ${weeks} weeks`,
      resetTitle: `${f(defaultRange[0])} – ${f(asOf)} recorded, plus the ${ahead}-day forecast`,
    };
  }, [defaultRange, asOf]);
  /** two-knob slider: the visible time window */
  /** one time window for all pages: it stays when switching between them [TEAM, 2026-11-13] */
  const [range, setRange] = useState<TimeRange>(defaultRange);
  /** set while Month has widened the window: the window before, and the widened one */
  const monthWiden = useRef<{ before: TimeRange; wide: TimeRange } | null>(null);
  /** blood type to scroll to after a radar click */
  const [jumpTo, setJumpTo] = useState<BloodType | null>(null);
  const [flash, setFlash] = useState<BloodType | null>(null);

  // Default selection: all types [TEAM, 2026-11-13]. (Was: only types below desired on the
  // latest day, an AI choice in the first view; types below desired stay marked in the overview.)
  const defaultSel = useMemo<ReadonlySet<BloodType>>(() => new Set(BLOOD_TYPES), []);
  const [selected, setSelected] = useState<ReadonlySet<BloodType>>(defaultSel);
  // Bookings follow the selected blood types (per-type booking data, TEAM 2026-11-17).
  // The demo future bookings have no type: scaled by the selected types' share of booked donors.
  const bookingHist = useMemo(() => bookingHistoryFor(data, selected), [data, selected]);
  const demoBookings = useMemo(() => {
    const k = bookedShare(data, selected);
    return k === 1 ? data.bookingsDemo : data.bookingsDemo.map((b) => ({
      ...b, booked: Math.round(b.booked * k), expected: b.expected * k, lo: b.lo * k, hi: b.hi * k,
    }));
  }, [data, selected]);
  const bookings = useMemo(() => aggregateBookings(demoBookings, granularity), [demoBookings, granularity]);
  const history = useMemo(() => aggregateBookingHistory(bookingHist, granularity), [bookingHist, granularity]);
  const bookingsDay = useMemo(() => aggregateBookings(demoBookings, "day"), [demoBookings]);
  const historyDay = useMemo(() => aggregateBookingHistory(bookingHist, "day"), [bookingHist]);

  const window = range;
  const recordedMap = useMemo(
    () => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, agg[bt].recorded])) as Record<BloodType, TypePeriod[]>, [agg]);
  // unchecked types are left out of the compatibility view as donors too (TEAM, 2026-11-13)
  const compatPeriods = useMemo(() => view !== "compat" ? [] : allocatePeriods(recordedMap, desiredMap, compatMode, range, selected),
    [view, recordedMap, desiredMap, compatMode, range, selected]);
  /** compatibility periods for a chart zoomed in at day level while the page shows weeks / months */
  /** demo forecast per recipient group (same split rule), page level and drilled to days */
  const compatForecast = useMemo(() => view !== "compat" ? null : forecastPeriods(
    Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, agg[bt].forecast])) as Record<BloodType, ForecastPeriod[]>,
    desiredMap, compatMode, range, selected), [view, agg, desiredMap, compatMode, range, selected]);
  const compatForecastZoom = useMemo(() => {
    if (view !== "compat" || !selection || selection.granularity === granularity) return null;
    return forecastPeriods(
      Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, aggDay[bt].forecast])) as Record<BloodType, ForecastPeriod[]>,
      desiredMap, compatMode, selection.range, selected);
  }, [view, selection, granularity, aggDay, desiredMap, compatMode, selected]);
  /** usual range in the compatibility overview [user, 2026-12-07]: like the per-type band (p25–p75 of
   *  the days in the 12 months up to the data date), but of the stock each group gets in the chosen
   *  mode, so the band matches the points. Day level, whatever the Period. */
  /** "usually below" there too, for consistency over the views [user, 2026-12-07]: same 90 % rule as
   *  Per blood type, on the same days and values as the compatibility usual range. */
  const compatYear = useMemo(() => {
    if (view !== "compat") return undefined;
    const dayMap = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, aggDay[bt].recorded])) as Record<BloodType, TypePeriod[]>;
    const year = allocatePeriods(dayMap, desiredMap, compatMode, [utcDay.offset(asOf, -364), utcDay.offset(asOf, 1)], selected);
    const range: Partial<Record<BloodType, [number, number]>> = {};
    const below = new Set<BloodType>();
    for (const bt of BLOOD_TYPES) {
      // a group left out of "spread evenly" / "own type only" gets nothing: no band, like its "no data" point
      if (compatMode !== "full" && !selected.has(bt)) continue;
      const vals = year.map((p) => Object.values(p.alloc[bt]).reduce((s, v) => s + (v ?? 0), 0))
        .filter((v) => v > 0).sort((a, b) => a - b);
      const lo = quantile(vals, 0.25);
      const hi = quantile(vals, 0.75);
      const desired = desiredMap[bt];
      if (lo !== undefined && hi !== undefined && desired > 0) range[bt] = [(100 * lo) / desired, (100 * hi) / desired];
      if (vals.length > 0 && vals.filter((v) => v < desired).length / vals.length >= 0.9) below.add(bt);
    }
    return { range, below };
  }, [view, aggDay, desiredMap, compatMode, asOf, selected]);
  const compatZoom = useMemo(() => {
    // linked zoom: also when the range was selected on the bookings chart
    if (view !== "compat" || !selection || selection.granularity === granularity) return null;
    const dayMap = Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, aggDay[bt].recorded])) as Record<BloodType, TypePeriod[]>;
    return allocatePeriods(dayMap, desiredMap, compatMode, selection.range, selected);
  }, [view, selection, granularity, aggDay, desiredMap, compatMode, selected]);
  const lastShown = utcDay.offset(range[1], -1);
  const focus = periodStart(lastShown > asOf ? asOf : lastShown, granularity);

  useEffect(() => {
    if (!jumpTo) return;
    document.getElementById(`report-${jumpTo}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setFlash(jumpTo);
    setJumpTo(null);
    const t = setTimeout(() => setFlash(null), 1400);
    return () => clearTimeout(t);
  }, [jumpTo]);
  const openReport = (bt: BloodType) => {
    setSelected((s) => (s.has(bt) ? s : new Set([...s, bt])));
    setJumpTo(bt);
  };
  const [mainRef, mainW] = useWidth<HTMLDivElement>();
  // Sticky time line height -> CSS var, so the Bookings threshold can stick right under it [user, 2026-12-07].
  // A state-held element (callback ref): the sticky stack mounts and unmounts with the views.
  const [stackEl, setStackEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!stackEl) return;
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--stack-h", `${stackEl.offsetHeight}px`));
    ro.observe(stackEl);
    return () => ro.disconnect();
  }, [stackEl]);
  // Header height -> CSS var, so the sticky legend sits right under the sticky header.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const chartW = Math.max(320, mainW - 26);
  useEffect(() => {
    // every header dropdown (blood types, compatible stock) closes on a click outside it or Escape
    const close = (e: Event) => {
      for (const el of document.querySelectorAll<HTMLDetailsElement>("details.dropdown[open]")) {
        if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);

  const hoveredAny = hoveredFor(granularity);
  /** the overview only follows a hovered RECORDED period; hovering the forecast shows the latest data
   *  [user, 2026-12-07: a forecast period gave "no data" boxes and a broken shape] */
  const hovered = hoveredAny && hoveredAny <= asOf ? hoveredAny : null;
  const radarAt = hovered ?? focus;
  // In the compatibility view the radar follows the chosen mode (shared split / everything compatible).
  const radar = view === "compat"
    ? compatRadarValues(recordedMap, desiredMap, compatMode, radarAt, selected)
    : radarValues(agg, data, radarAt, hovered === null);
  const radarProps = view === "compat"
    ? {
        // short title and subtitle [user, 2026-12-07: too much text]; the mode is in the dropdown
        title: "Overview: Compatible stock, % of desired", // capital after the colon [user, 2026-12-07]
        basis: "",
        // all compatible added reaches ~4000 %: above 300 % = more than enough, chevrons » past the edge
        // of the chart, actual % in the label (D2, docs/sketches/compat-radar-intervals.html) [user, 2026-11-30]
        trailFrom: compatMode === "full" ? 300 : undefined,
      }
    : {};
  /** Overview subtitle. Nothing hovered: the overview shows the stock on one day (the last
   *  recorded day in the window, at most the data date), whatever the Period, so the text
   *  names that day instead of the week / month around it. Hovered: the hovered period. */
  const radarLabel = useMemo(() => {
    const fmt = PERIOD_FMT[granularity];
    if (hovered) return fmt(hovered);
    const cap = Math.min(periodEnd(focus, granularity).getTime(), utcDay.offset(asOf, 1).getTime());
    let last = -Infinity;
    for (const bt of BLOOD_TYPES) for (const d of dailyStock[bt]) if (d.t < cap && d.t > last) last = d.t;
    if (last === -Infinity) return fmt(focus);
    const day = new Date(last);
    return `${PERIOD_FMT.day(day)}${day.getTime() === asOf.getTime() ? " (latest data)" : ""}`;
  }, [hovered, focus, granularity, asOf, dailyStock]);
  /** Reset view: the page you are on back to how it starts; it stays on that page [user, 2026-12-07; first
   *  blood types only (TEAM 2026-11-13), then it also jumped to Per blood type]. Resets what the page shows:
   *  Day, the default time window, all types, no zoom or marked range, quarantine off, scrolled to the top,
   *  and only THIS page's own dropdown (Compare / Compatible stock / Show / Show typical). */
  const reset = () => {
    setGranularity("day");
    setRange(defaultRange);
    monthWiden.current = null;
    setSelected(defaultSel);
    setSelection(null);
    setMarked(null);
    setHover(null);
    setInclQuarantine(false);
    if (view === "compat") setCompatMode("full");
    if (view === "type") setCompare("none");
    if (view === "bookings") { setBookMode("percent"); setSlotThreshold(0); }
    if (view === "explore") setShowTypical(true);
    setJumpTo(null);
    setFlash(null);
    globalThis.scrollTo({ top: 0, behavior: "smooth" }); // `window` is the time window in this component
  };

  // rows and table follow the menu order: Rh− first (TEAM, 2026-11-13)
  const shownTypes = MENU_ORDER.filter((bt) => selected.has(bt));
  const rangeText = (r: TimeRange, g: Granularity = granularity) => {
    const f = PERIOD_FMT[g];
    const a = f(r[0]);
    const b = f(new Date(r[1].getTime() - 1));
    return a === b ? a : `${a} → ${b}`;
  };
  /**
   * Props for one chart. A marked range (drag, or a click on one period) is highlighted on
   * all charts, but "Zoom in" zooms ONLY the chart it was pressed on [user, 2026-11-23;
   * replaces the linked zoom of TEAM 2026-11-13]. The Numbers card shows that chart. At
   * week / month one marked period opens its days (4.6.7). "← Back" on the zoomed chart
   * zooms it out again (4.6.10).
   */
  type ChartKey = { chart: "type" | "compat"; bt: BloodType } | { chart: "bookings" };
  const sameChart = (a: ChartKey, b: ChartKey) =>
    a.chart === b.chart && (a.chart === "bookings" || a.bt === (b as { bt: BloodType }).bt);
  // a marked range belongs to the view it was made in
  useEffect(() => setMarked(null), [range, granularity, view, selection]);
  // a click anywhere outside the marked range's box closes it, not only its × [user, 2026-12-01].
  // A press on a chart clears it too; that chart then marks the new period / range on release.
  useEffect(() => {
    if (!marked) return;
    const close = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(".range-tip")) return;
      setMarked(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [marked]);
  /** only the zoomed chart follows the selection; the others keep the page's time window */
  const zoomOf = (k: ChartKey) => (selection && sameChart(selection, k) ? selection : null);
  const panel = (k: ChartKey) => {
    const zoom = zoomOf(k);
    const g = zoom?.granularity ?? granularity;
    return {
      width: chartW, asOf, brush: marked?.range ?? null, granularity: g,
      hovered: hoveredFor(g),
      onHover: (d: Date | null) => setHover(d ? { d, g } : null),
      window: zoom?.range ?? window,
      onBrush: (r: TimeRange | null) => setMarked(r ? { ...k, range: r, granularity: g } : null),
      onZoomMarked: marked ? () => zoomToMarked(k) : undefined,
      onClearMarked: marked ? () => setMarked(null) : undefined,
      // a click marks that one period, like a drag; zoom only via "Zoom in" on its box (TEAM, 2026-11-16)
      onClickPeriod: (d: Date) => setMarked({ ...k, range: [d, periodEnd(d, g)], granularity: g }),
      onBack: zoom ? clearSelection : undefined,
      // the Back pop-up sits on the zoomed chart itself (only one chart is zoomed)
      zoomLabel: zoom ? rangeText(zoom.range, zoom.granularity) : undefined,
      onZoomOut: clearSelection,
    };
  };
  /** true when a chart is zoomed in at day level while the page shows weeks / months */
  const drilled = (k: ChartKey) => (zoomOf(k)?.granularity ?? granularity) !== granularity;
  // legend: the forecast's typical-error text was removed, the key is just "stock (forecast)" [user, 2026-11-30]
  /** zoom chart `k` to the marked range; one marked week / month opens its days (drill-down, 4.6.7) */
  const zoomToMarked = (k: ChartKey) => {
    if (!marked) return;
    const g = marked.granularity;
    const single = g !== "day" && periodEnd(marked.range[0], g).getTime() >= marked.range[1].getTime();
    setSelection({ ...k, range: marked.range, granularity: single ? "day" : g });
  };

  return (
    <div className="app">
      {/* shared SVG filters: blur = uncertainty / forecast (V5) */}
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <filter id="blur-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5" /></filter>
          <filter id="blur-line" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="1.1" /></filter>
          {/* cancelled part of a booking bar: hatched, "removed" (4.6.12) */}
          <pattern id="hatch-cancel" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
            <rect width="5" height="5" style={{ fill: "var(--surface)" }} />
            <line x1="0" y1="0" x2="0" y2="5" style={{ stroke: "var(--cancelled)" }} strokeWidth="2" />
          </pattern>
          {/* texture on top of a colour fill: a second cue besides colour (4.6.8, V6) */}
          <pattern id="texture" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" style={{ stroke: "var(--surface)" }} strokeWidth="2" opacity="0.6" />
          </pattern>
        </defs>
      </svg>

      <header className="bar" ref={headerRef}>
        {/* Title on top; under it ONE line of controls [user, 2026-12-07; was two columns of stacked rows,
            TEAM 2026-11-16]: left = View, Reset view (+ the page's own buttons); right = Quarantine, Period. The "Data up to" date was removed [user, 2026-12-07]. */}
        {/* the title goes to the front page [user, 2026-12-07] */}
        <h1><button onClick={() => { setView("front"); setSelection(null); }} title="Go to Today's numbers">Blood stock report</button></h1>
        <div className="hcol hleft">
          <div className="group">
            <span className="label">View:</span>{/* colon [user, 2026-12-07] */}
            {/* Front always first, as its own button with a gap like Compare's [user, 2026-12-07] */}
            <div className="seg">
              <button aria-pressed={view === "front"} onClick={() => { setView("front"); setSelection(null); }}>Today's numbers</button>{/* was "Front" [user, 2026-12-07] */}
            </div>
            <div className="seg">
              <button aria-pressed={view === "type"} onClick={() => { setView("type"); setSelection(null); }}>Per blood type</button>
              <button aria-pressed={view === "compat"} onClick={() => { setView("compat"); setSelection(null); }}>Compatibility</button>
              <button aria-pressed={view === "bookings"} onClick={() => { setView("bookings"); setSelection(null); }}>Bookings</button>
              {/* Explore button removed for now [user, 2026-11-30]; the Explore view code stays */}
            </div>
          </div>
          {/* Reset view right beside the View buttons (+ Show typical / Compatible stock) [user, 2026-12-07] */}
          <div className="hrow">
            {/* Explore only: own toggles beside the menu (TEAM, 2026-11-13) */}
            {view === "explore" && (
              <button className="togglebtn" aria-pressed={showTypical} onClick={() => setShowTypical((v) => !v)}
                title="Median per position, with a ring for the middle 50 % of days">
                <svg width="16" height="8" aria-hidden="true"><line x1="0" x2="16" y1="4" y2="4" stroke="var(--typical)" strokeWidth="3" /></svg>
                Show typical
              </button>
            )}
            <button className="linkbtn" onClick={reset} title="This page back to how it starts">Reset view</button>
            {/* Per blood type only: Compare dropdown, in the spot of Compatibility's dropdown [user, 2026-12-07] */}
            {view === "type" && (
              <details className="dropdown">
                <summary>Compare: {COMPARE_LABEL[compare]}</summary>
                <div className="menu options">
                  {([
                    ["none", "None", "The normal view."],
                    ["year", "Previous year", "The same dates a year back (52 weeks, so weekdays line up)."],
                    ["years", "Previous 3 years", "One line for each of the last 3 years; older = fainter."],                  ] as const).map(([m, label, help]) => (
                    <button key={m} className="option" aria-pressed={compare === m}
                      onClick={(e) => { setCompare(m); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }}>
                      <b>{label}</b>
                      <span>{help}</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
            {/* Bookings only: Numbers / Percentage for the bars and the slot heatmaps, same spot [user, 2026-12-07] */}
            {view === "bookings" && (
              <details className="dropdown">
                <summary>Show: {bookMode === "percent" ? "Percentage" : "Numbers"}</summary>
                <div className="menu options">
                  {([
                    ["percent", "Percentage", "Each bar is 100 % of that period's bookings; slots as % of their places."],
                    ["numbers", "Numbers", "Bookings and slots as counts."],
                  ] as const).map(([m, label, help]) => (
                    <button key={m} className="option" aria-pressed={bookMode === m}
                      onClick={(e) => { setBookMode(m); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }}>
                      <b>{label}</b>
                      <span>{help}</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
            {/* Compatibility only: how shared stock is counted, as a dropdown next to Reset view (TEAM, 2026-11-13) */}
            {view === "compat" && (
              <details className="dropdown">
                <summary>Compatible stock: {COMPAT_LABEL[compatMode]}</summary>
                <div className="menu options">
                  {([
                    // one short line each [user, 2026-12-07: the long explanations of 2026-11-24 were too much]
                    // "blood types", not "groups" [user, 2026-12-07]
                    ["split", "Spread evenly", "Each unit counted once, shared between the blood types."],
                    ["full", "All compatible added", "Every compatible unit counted for each blood type (O− for all 8)."],
                    // test view: no compatibility, the same values as Per blood type [user, 2026-12-07]
                    ["own", "Own type only", "No sharing, as in Per blood type."],
                  ] as const).map(([m, label, help]) => (
                    <button key={m} className="option" aria-pressed={compatMode === m}
                      onClick={(e) => { setCompatMode(m); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }}>
                      <b>{label}</b>
                      <span>{help}</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
        <div className="hcol hright">
          {/* right: Quarantine, Period [user, 2026-12-07: Period stays on the right, Quarantine on the right] */}
          <div className="hrow">
            <label className="chk" title="Count free + quarantined units">
              <input type="checkbox" checked={inclQuarantine} onChange={(e) => setInclQuarantine(e.target.checked)} />
              Quarantine
            </label>
            {/* Explore: Day = weekday circle, Week = 52 weeks, Month = 12 months, Season = 4 seasons
                (Season only on Explore; the other pages have no season period) */}
            {/* no Period on the front page: it shows one day [user, 2026-12-07] */}
            {view !== "front" && <div className="group">
              <span className="label">Period:</span>{/* colon [user, 2026-12-07] */}
              <div className="seg">
                {(["day", "week", "month"] as const).map((g) => (
                  <button key={g} aria-pressed={granularity === g}
                    onClick={() => {
                      if (g === granularity) return;
                      setGranularity(g); setSelection(null); setHover(null);
                      // Month with a short window shows 1-2 months only: widen it to the last 3 months
                      // (data month incl.) plus the forecast; a longer window stays [user, 2026-11-30]
                      if (g === "month") {
                        const from = utcMonth.offset(utcMonth.floor(asOf), -2);
                        if (range[0] > from) {
                          const wide: TimeRange = [from < start ? start : from, range[1]];
                          monthWiden.current = { before: range, wide };
                          setRange(wide);
                        }
                      } else if (monthWiden.current) {
                        // back from Month to Day / Week: the window it had before (normally the latest
                        // weeks), unless the window was moved while on Month [user, 2026-11-30]
                        const { before, wide } = monthWiden.current;
                        if (range[0].getTime() === wide[0].getTime() && range[1].getTime() === wide[1].getTime()) setRange(before);
                        monthWiden.current = null;
                      }
                    }}>
                    {g[0]!.toUpperCase() + g.slice(1)}
                  </button>
                ))}
              </div>
            </div>}
          </div>
        </div>
      </header>

      {view === "front" ? (
        <div className="layout front-layout">
          <FrontPage rows={front.rows} date={front.date} inclQuarantine={inclQuarantine} />
        </div>
      ) : (
      <div className="layout">
        <aside className="side">
          {/* what the current view answers, above the overview [user, 2026-11-30; was in the header centre] */}
          <div className="view-q" aria-live="polite">
            <span className="view-q-label">This view answers</span>
            <span className="view-q-text">{VIEW_QUESTION[view](forecastDays)}</span>
          </div>
          {view === "explore" ? (
            // Explore: the charts add up the selected types. Click = only that type (again = all types),
            // double-click = add / remove, like the other pages.
            <RadarOverview values={radar} periodLabel={radarLabel} selected={selected} onOpen={pickExplore} usuallyBelow={usuallyBelow}
              usualRange={usualRange} />
          ) : (
            <RadarOverview values={radar} selected={selected} onOpen={openReport} periodLabel={radarLabel} {...radarProps}
              usuallyBelow={view === "compat" ? compatYear?.below : usuallyBelow}
              usualRange={view === "compat" ? compatYear?.range : usualRange} />
          )}
          {/* Values (Numbers) dropdown and Future need dropdown removed [user, 2026-11-30] */}
        </aside>

        <main className="main" ref={mainRef}>
          {view === "explore" ? (
            <>
              <div className="sticky-stack">
                <YearSlider start={start} end={end} value={range}
                  onChange={(r) => { setRange(r); setSelection(null); }} onReset={() => setRange(defaultRange)} {...resetProps} />
              </div>
              <ExploreView data={data} bookingHistory={bookingHist} inclQuarantine={inclQuarantine} types={shownTypes}
                showTypical={showTypical} range={range} />
            </>
          ) : (<>
          <div className="sticky-stack" ref={setStackEl}>
          <YearSlider start={start} end={end} value={range}
            onChange={(r) => { setRange(r); setSelection(null); }} onReset={() => setRange(defaultRange)} {...resetProps} />
          {/* Bookings: no stock legend (the bookings chart has its own) */}
          {view === "bookings" ? null : view === "compat" ? (
          <div className="legend card" style={{ padding: "8px 12px" }}>
            {order.map((bt) => (
              <span key={bt} className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={btColor(bt)} />
                {TEXTURED.has(bt) && <rect width="12" height="12" rx="2" fill="url(#texture)" />}</svg>{bt}</span>
            ))}
            {/* forecast: pale layers with dotted top edges, no blur (sketch C) [user, 2026-11-30] */}
            <span className="key"><svg width="22" height="14">
              <rect x="1" y="7" width="20" height="5" fill={btColor("O+")} fillOpacity={0.28} /><rect x="1" y="2" width="20" height="5" fill={btColor("A+")} fillOpacity={0.28} />
              <line x1="1.5" x2="21" y1="2" y2="2" stroke={btColor("A+")} strokeWidth="1.6" strokeDasharray="1.5 3" strokeLinecap="round" />
              <line x1="1.5" x2="21" y1="7" y2="7" stroke={btColor("O+")} strokeWidth="1.6" strokeDasharray="1.5 3" strokeLinecap="round" /></svg>forecast</span>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--ink-2)" strokeDasharray="5 4" strokeWidth="1.4" /></svg>desired</span>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--avg)" strokeWidth="1" /></svg>average</span>
          </div>
          ) : (
          <div className="legend card" style={{ padding: "8px 12px" }}>
            {/* recorded first (stock, used, donated, desired, average), then the forecast [user, 2026-11-30] */}
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--stock)" strokeWidth="2" /></svg>stock{inclQuarantine ? " + quarantine" : ""}</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--usage)" /></svg>used</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--donations)" /></svg>donated</span>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth="1.2" /></svg>desired</span>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--avg)" strokeWidth="1" /></svg>average</span>
            {compare === "year" && (
              <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--compare)" strokeWidth="1.8" /></svg>
                stock {yearBackLabel(range, 1)}</span>
            )}
            {/* Previous years: one key per year back that the data reaches in this window, older = fainter */}
            {compare === "years" && Array.from({ length: MAX_YEARS_BACK }, (_, i) => i + 1)
              .filter((k) => utcDay.offset(range[1], -364 * k) > start)
              .map((k) => (
                <span key={k} className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--compare)" strokeWidth="1.8" strokeOpacity={yearsBackOpacity(k)} /></svg>
                  stock {yearBackLabel(range, k)}</span>
              ))}
            {/* forecast in grey, as its own part after a gap [user, 2026-11-30] */}
            <span className="key"><svg width="22" height="12"><rect x="0.5" y="2.5" width="21" height="7" fill="var(--fc-band)" stroke="var(--fc)" strokeWidth="0.8" /></svg>stock (forecast)</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--fc)" /></svg>used (forecast)</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--fc-2)" /></svg>donated (forecast)</span>
          </div>
          )}
          {/* only one chart zooms, so its "← Back" sits on that chart (ZoomBar), not under the sticky bar */}
          </div>


          {/* Bookings view [TEAM, 2026-11-23]: the bookings chart (moved here from Per blood type)
              and how full each half-hour slot is (time-slot file) */}
          {view === "bookings" && (<>
            <BookingsPanel history={drilled({ chart: "bookings" }) ? historyDay : history}
              demo={drilled({ chart: "bookings" }) ? bookingsDay : bookings} {...panel({ chart: "bookings" })}
              who={selected.size === BLOOD_TYPES.length ? "All blood types" /* capital A [user, 2026-12-07] */ : shownTypes.join(", ")} horizonEnd={end}
              percent={bookMode === "percent"} />
            {/* slot threshold: under the bookings chart, and sticky right under the time line once scrolled past
                [user, 2026-12-07]. As in the sketch slot-heatmap-threshold.html, greyed out in Numbers; styled like
                the time-line slider with a short sentence beside it; "bookings", not "places" */}
            {data.bookingSlots && (
              <div className="thr-sticky">
                <div className="card thr-card">
                  <div className={`thr${bookMode === "percent" ? "" : " off"}`}>
                    <span className="thr-label">Threshold</span>
                    <input type="range" min={0} max={30} step={1} value={slotThreshold} disabled={bookMode !== "percent"}
                      aria-label="Threshold in bookings" style={{ "--p": `${(100 * slotThreshold) / 30}%` } as React.CSSProperties}
                      onChange={(e) => setSlotThreshold(+e.target.value)} />
                    <b>{slotThreshold}</b> bookings
                    <span className="thr-sub">
                      {/* one sentence for every value, 0 too [user, 2026-12-07] */}
                      {bookMode !== "percent"
                        ? "Only used in Percentage."
                        : <>Slots with fewer than <b>{slotThreshold}</b> bookings are black, too few for a fair %.</>/* "(n = bookings)" removed with the n=X text [user, 2026-12-07] */}
                    </span>
                  </div>
                </div>
              </div>
            )}
            {data.bookingSlots && <SlotHeatmap slots={data.bookingSlots} window={range} asOf={asOf} width={chartW} mode={bookMode}
              threshold={slotThreshold} />}
          </>)}

          {view !== "bookings" && shownTypes.length === 0 && <div className="card">No blood types selected.</div>}
          {/* no explanation card in Compatibility [TEAM, 2026-11-16] */}
          {view === "bookings" ? null : view === "compat"
            ? shownTypes.map((bt) => (
                <CompatibilityRow key={bt} id={`report-${bt}`} flash={flash === bt} recipient={bt} order={order} included={selected}
                  periods={drilled({ chart: "compat", bt }) ? (compatZoom ?? []) : compatPeriods} mode={compatMode} desired={agg[bt].desired}
                  forecast={(drilled({ chart: "compat", bt }) ? compatForecastZoom : compatForecast)?.[bt] ?? []}
                  {...panel({ chart: "compat", bt })} />
              ))
            : shownTypes.map((bt) => (
                <TypeRow key={bt} id={`report-${bt}`} flash={flash === bt} bloodType={bt} desired={agg[bt].desired}
                  usuallyBelow={usuallyBelow.has(bt)}
                  average={averageIn(bt, zoomOf({ chart: "type", bt })?.range ?? range)}
                  recorded={(drilled({ chart: "type", bt }) ? aggDay : agg)[bt].recorded}
                  forecast={(drilled({ chart: "type", bt }) ? aggDay : agg)[bt].forecast}
                  flowForecast={(drilled({ chart: "type", bt }) ? aggDay : agg)[bt].flow}
                  accuracy={data.types[bt].forecastAccuracy} compare={compare}
                  {...panel({ chart: "type", bt })} />
              ))}
          </>)}
        </main>
      </div>
      )}
    </div>
  );
}
