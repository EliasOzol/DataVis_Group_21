import { utcDay, utcFormat } from "d3";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  aggregateBookingHistory, aggregateBookings, aggregateForecast, aggregateType, dataStart, parseDate,
  periodEnd, periodStart, radarValues, windowFor, withQuarantine,
} from "./data";
import { YearSlider } from "./components/YearSlider";
import { BookingsPanel } from "./components/BookingsPanel";
import { DataTable } from "./components/DataTable";
import { RadarOverview } from "./components/RadarOverview";
import { TypeRow } from "./components/TypeRow";
import { CompatibilityRow } from "./components/CompatibilityRow";
import { SelectionNumbers, type Selection } from "./components/SelectionNumbers";
import { allocatePeriods, btColor, compatRadarValues, stabilityOrder, type CompatMode } from "./compatibility";
import type { BloodType, DemoData, FlowMode, Granularity, RecordedDay, TimeRange, TypePeriod } from "./types";
import { BLOOD_TYPES } from "./types";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const PERIOD_FMT = { day: utcFormat("%a %d %b %Y"), week: utcFormat("week of %d %b %Y"), month: utcFormat("%B %Y") };

export function App({ data }: { data: DemoData }) {
  const asOf = useMemo(() => parseDate(data.asOf), [data]);
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [flowMode, setFlowMode] = useState<FlowMode>("bar");
  const [hovered, setHovered] = useState<Date | null>(null);
  /** range dragged on ONE chart: only that chart zooms, the table shows only that type [TEAM, 2026-11-12] */
  const [selection, setSelection] = useState<Selection | null>(null);
  const clearSelection = () => setSelection(null);
  /** stock line = free (default) or free + quarantined [TEAM, 2026-11-12] */
  const [inclQuarantine, setInclQuarantine] = useState(false);
  /** per blood type (weather reports) or compatibility (SPEC 4.5, own branch) */
  const [view, setView] = useState<"type" | "compat">("type");
  const [compatMode, setCompatMode] = useState<CompatMode>("split");

  const agg = useMemo(() => {
    const out = {} as Record<BloodType, ReturnType<typeof build>>;
    function build(bt: BloodType) {
      const td = inclQuarantine ? withQuarantine(data.types[bt]) : data.types[bt];
      return { desired: td.desired, recorded: aggregateType(td, granularity), forecast: aggregateForecast(td, granularity) };
    }
    for (const bt of BLOOD_TYPES) out[bt] = build(bt);
    return out;
  }, [data, granularity, inclQuarantine]);
  // Layer order, fixed: computed once over all recorded daily free stock (SPEC 4.5).
  const order = useMemo(() => stabilityOrder(
    Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, data.types[bt].recorded])) as Record<BloodType, RecordedDay[]>,
  ), [data]);
  const desiredMap = useMemo(
    () => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, data.types[bt].desired])) as Record<BloodType, number>, [data]);
  const bookings = useMemo(() => aggregateBookings(data.bookingsDemo, granularity), [data, granularity]);
  const history = useMemo(() => aggregateBookingHistory(data.bookingsHistory, granularity), [data, granularity]);
  const start = useMemo(() => dataStart(data), [data]);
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
  /** two-knob slider: the visible time window */
  const [range, setRange] = useState<TimeRange>(defaultRange);
  /** blood type to scroll to after a radar click */
  const [jumpTo, setJumpTo] = useState<BloodType | null>(null);
  const [flash, setFlash] = useState<BloodType | null>(null);

  // Default selection: types below desired on the as-of day (SPEC 4.1b: marked in overview).
  const defaultSel = useMemo(() => {
    const at = periodStart(asOf, "day");
    const dayAgg = {} as Parameters<typeof radarValues>[0];
    for (const bt of BLOOD_TYPES) dayAgg[bt] = { recorded: aggregateType(data.types[bt], "day"), forecast: [] };
    const vals = radarValues(dayAgg, data, at);
    return new Set(vals.filter((v) => v.pct !== null && v.pct < 100).map((v) => v.bloodType));
  }, [data, asOf]);
  const [selected, setSelected] = useState<ReadonlySet<BloodType>>(defaultSel);

  const window = range;
  const recordedMap = useMemo(
    () => Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, agg[bt].recorded])) as Record<BloodType, TypePeriod[]>, [agg]);
  const compatPeriods = useMemo(() => view !== "compat" ? [] : allocatePeriods(recordedMap, desiredMap, compatMode, range),
    [view, recordedMap, desiredMap, compatMode, range]);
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

  const radarAt = hovered ?? focus;
  // In the compatibility view the radar follows the chosen mode (shared split / everything compatible).
  const radar = view === "compat"
    ? compatRadarValues(recordedMap, desiredMap, compatMode, radarAt)
    : radarValues(agg, data, radarAt);
  const radarProps = view === "compat"
    ? {
        title: "Overview: stock that could cover each group, % of desired",
        basis: compatMode === "split" ? "shared split (each unit once)" : "everything compatible (double counted)",
        cap: compatMode === "full" ? 400 : undefined,
      }
    : {};
  const toggle = (bt: BloodType) =>
    setSelected((s) => { const n = new Set(s); if (n.has(bt)) n.delete(bt); else n.add(bt); return n; });
  const setRh = (sign: "+" | "-" | "all") =>
    setSelected(new Set(BLOOD_TYPES.filter((bt) => sign === "all" || bt.endsWith(sign))));
  const reset = () => {
    setSelected(defaultSel); setSelection(null); setGranularity("day"); setFlowMode("bar"); setRange(defaultRange);
    setInclQuarantine(false); setCompatMode("split");
  };

  const shownTypes = BLOOD_TYPES.filter((bt) => selected.has(bt));
  const fmt = PERIOD_FMT[granularity];
  const tableRange: TimeRange = hovered
    ? [hovered, periodEnd(hovered, granularity)]
    : [focus, periodEnd(focus, granularity)];
  const rangeText = (r: TimeRange) => `${fmt(r[0])} → ${fmt(new Date(r[1].getTime() - 1))}`;
  const rangeLabel = hovered ? fmt(hovered) : `${fmt(focus)}${focus.getTime() === periodStart(asOf, granularity).getTime() ? " (latest)" : ""}`;
  const base = { width: chartW, granularity, asOf, hovered, onHover: setHovered, brush: null };
  /**
   * Props for one chart. A drag selects a range on that chart only: it zooms in
   * (its own window) and the table shows that type. Click / "Show full window" clears.
   */
  type ChartKey = { chart: "type" | "compat"; bt: BloodType } | { chart: "bookings" };
  const keyOf = (k: ChartKey) => (k.chart === "bookings" ? "bookings" : `${k.chart}-${k.bt}`);
  const panel = (k: ChartKey) => {
    const zoom = selection !== null && keyOf(selection) === keyOf(k) ? selection.range : null;
    return {
      ...base,
      window: zoom ?? window,
      onBrush: (r: TimeRange | null) => setSelection(r ? { ...k, range: r } : null),
      zoomLabel: zoom ? rangeText(zoom) : undefined,
      onZoomOut: clearSelection,
    };
  };

  return (
    <div className="app">
      {/* shared SVG filters: blur = uncertainty / forecast (V5) */}
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <filter id="blur-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5" /></filter>
          <filter id="blur-line" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="1.1" /></filter>
        </defs>
      </svg>

      <header className="bar" ref={headerRef}>
        <h1>Blood stock report</h1>
        <span className="asof">Data up to {utcFormat("%d %b %Y")(asOf)}</span>
        <span className="badge" title={Object.values(data.notes).join("\n")}>AI first view · forecast &amp; future bookings are DEMO</span>
        <div className="group">
          <span className="label">View</span>
          <div className="seg">
            <button aria-pressed={view === "type"} onClick={() => { setView("type"); setSelection(null); }}>Per blood type</button>
            <button aria-pressed={view === "compat"} onClick={() => { setView("compat"); setSelection(null); }}>Compatibility</button>
          </div>
        </div>
        <div className="group">
          <span className="label">Period</span>
          <div className="seg">
            {(["day", "week", "month"] as const).map((g) => (
              <button key={g} aria-pressed={granularity === g} onClick={() => { setGranularity(g); setSelection(null); setHovered(null); }}>
                {g[0]!.toUpperCase() + g.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {view === "compat" ? (
          <div className="group">
            <span className="label">Compatible stock</span>
            <div className="seg">
              <button aria-pressed={compatMode === "split"} onClick={() => setCompatMode("split")}
                title="Every unit counted once, spread so the worst-off group is as high as possible">Spread evenly</button>
              <button aria-pressed={compatMode === "full"} onClick={() => setCompatMode("full")}
                title="All stock of every compatible type added up; the same units appear under several groups">All compatible added</button>
            </div>
          </div>
        ) : (
          <div className="group">
            <span className="label">Usage &amp; donations</span>
            <div className="seg">
              {(["bar", "line"] as const).map((m) => (
                <button key={m} aria-pressed={flowMode === m} onClick={() => setFlowMode(m)}>{m === "bar" ? "Bars" : "Lines"}</button>
              ))}
            </div>
          </div>
        )}
        <div className="group">
          <span className="label">Stock</span>
          <label className="chk" title="Stock line, radar and table count free + quarantined units">
            <input type="checkbox" checked={inclQuarantine} onChange={(e) => setInclQuarantine(e.target.checked)} />
            Include quarantine
          </label>
        </div>
        <div className="group">
          <span className="label">Blood types</span>
          {BLOOD_TYPES.map((bt) => (
            <label key={bt} className="chk">
              <input type="checkbox" checked={selected.has(bt)} onChange={() => toggle(bt)} />{bt}
            </label>
          ))}
          <button className="linkbtn" onClick={() => setRh("+")}>Rh+</button>
          <button className="linkbtn" onClick={() => setRh("-")}>Rh−</button>
          <button className="linkbtn" onClick={() => setRh("all")}>All</button>
        </div>
        <button className="linkbtn" onClick={reset}>Reset view</button>
      </header>

      <div className="layout">
        <aside className="side">
          <RadarOverview values={radar} selected={selected} onToggle={toggle} onOpen={openReport} periodLabel={fmt(radarAt)} {...radarProps} />
          {selection ? (
            <SelectionNumbers selection={selection} rangeLabel={rangeText(selection.range)} granularity={granularity}
              agg={agg} compatPeriods={compatPeriods} compatMode={compatMode} order={order}
              history={history} bookings={bookings} hovered={hovered} />
          ) : (
            <DataTable range={tableRange} rangeLabel={rangeLabel} granularity={granularity} types={shownTypes}
              agg={agg} bookings={bookings} history={history} hovered={hovered} />
          )}
        </aside>

        <main className="main" ref={mainRef}>
          <div className="sticky-stack">
          <YearSlider start={start} end={end} value={range}
            onChange={(r) => { setRange(r); setSelection(null); }} onReset={() => setRange(defaultRange)} />
          {view === "compat" ? (
          <div className="legend card" style={{ padding: "8px 12px" }}>
            <span className="key" style={{ color: "var(--ink-2)" }}>layers, bottom → top (most stable first):</span>
            {order.map((bt) => (
              <span key={bt} className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={btColor(bt)} /></svg>{bt}</span>
            ))}
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--ink-2)" strokeDasharray="5 4" strokeWidth="1.4" /></svg>desired stock of the group's own type</span>
          </div>
          ) : (
          <div className="legend card" style={{ padding: "8px 12px" }}>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--stock)" strokeWidth="2" /></svg>stock ({inclQuarantine ? "free + quarantine" : "free"}, recorded)</span>
            <span className="key"><svg width="22" height="12"><rect x="0" y="2" width="22" height="8" fill="var(--stock)" opacity="0.18" filter="url(#blur-soft)" /><rect x="0" y="5" width="22" height="2" fill="var(--stock)" opacity="0.75" filter="url(#blur-line)" /></svg>forecast + range (demo baseline)</span>
            <span className="key"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--desired)" strokeDasharray="5 4" strokeWidth="1.2" /></svg>desired stock</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--usage)" /></svg>used (transfusions), right axis</span>
            <span className="key"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="var(--donations)" /></svg>donated, right axis</span>
            <span className="key">vertical line = last recorded day</span>
          </div>
          )}
          </div>


          <BookingsPanel history={history} demo={bookings} {...panel({ chart: "bookings" })} />

          {shownTypes.length === 0 && <div className="card">No blood types selected. Use the checkboxes or click a type in the overview.</div>}
          {view === "compat" && (
            <div className="card">
              <h2>Compatibility: stock that could cover each recipient group · {compatMode === "split" ? "spread evenly" : "all compatible added"}</h2>
              <p className="sub" style={{ margin: "4px 0 0" }}>
                {compatMode === "split"
                  ? "Modelled split: every unit is counted once, so the groups add up to the real total. Shared stock is spread as evenly as the compatibility rules allow (in % of each group's desired stock): the lowest group is lifted first, then the next, until all stock is used."
                  : "Shared stock: the same units appear under several groups (O- under all eight). Do not add the charts up."}
                {" "}For exploration only: it shows possibilities, not instructions, and is not clinical advice. What it shows could still feed into decisions. Recorded stock only (no forecast).
              </p>
            </div>
          )}
          {view === "compat"
            ? shownTypes.map((bt) => (
                <CompatibilityRow key={bt} id={`report-${bt}`} flash={flash === bt} recipient={bt} order={order}
                  periods={compatPeriods} mode={compatMode} desired={agg[bt].desired} {...panel({ chart: "compat", bt })} />
              ))
            : shownTypes.map((bt) => (
                <TypeRow key={bt} id={`report-${bt}`} flash={flash === bt} bloodType={bt} desired={agg[bt].desired} recorded={agg[bt].recorded}
                  forecast={agg[bt].forecast} flowMode={flowMode} {...panel({ chart: "type", bt })} />
              ))}
        </main>
      </div>
    </div>
  );
}
