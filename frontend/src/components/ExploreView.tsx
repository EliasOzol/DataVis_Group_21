/**
 * Explore: compare periods by their place in a cycle (SPEC 4.6.3 / 4.6.4).
 * All variables, split over three circular charts side by side [TEAM, 2026-11-13]:
 * stock · usage / donations · cancellations (all types together).
 * The lines are the data (one per year, or one per week); the typical day
 * (median + middle 50 %) is an optional overlay. Click a chart to enlarge it.
 */
import { useEffect, useMemo, useState } from "react";
import { inRange, withQuarantine } from "../data";
import {
  allZeroStockDays, cancelSeries, dailySeries, MIN_BOOKING_DAYS, MIN_DAYS, typicalProfile, weekLines, yearProfiles,
  type Cycle, type DailyValue,
} from "../cycles";
import type { BloodType, DemoData, TimeRange, TypeData } from "../types";
import { BLOOD_TYPES } from "../types";
import { CycleChart, type FocusInfo } from "./CycleChart";

interface Props {
  data: DemoData;
  inclQuarantine: boolean;
  cycle: Cycle;
  /** selected blood types (header menu / overview); the charts add them up */
  types: readonly BloodType[];
  showTypical: boolean;
  /** time window (slider above the charts): only days inside it are used */
  range: TimeRange;
  /** values of the hovered / clicked circle position, for the Numbers card (null = nothing yet) */
  onNumbers: (info: FocusInfo | null) => void;
}

type ChartId = "stock" | "flow" | "cancel";

function profiles(all: DailyValue[], cycle: Cycle, range: TimeRange, minDays = MIN_DAYS) {
  const days = all.filter((d) => inRange(d.date, range));
  return {
    lines: cycle === "week" ? weekLines(days) : yearProfiles(days, cycle, minDays),
    typical: typicalProfile(days, cycle),
  };
}

function Switch<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg small">
      {options.map(([v, label]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function ExploreView({ data, inclQuarantine, cycle, types: sel, showTypical, range, onNumbers }: Props) {
  const [flow, setFlow] = useState<"usage" | "donations">("usage");
  const [cancelAs, setCancelAs] = useState<"count" | "share">("count");
  const [expanded, setExpanded] = useState<ChartId | null>(null);
  const types = useMemo(() => (inclQuarantine
    ? Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, withQuarantine(data.types[bt])])) as Record<BloodType, TypeData>
    : data.types), [data, inclQuarantine]);
  const selKey = sel.join(",");

  // eslint-disable-next-line react-hooks/exhaustive-deps -- selKey stands for sel
  const stock = useMemo(() => profiles(dailySeries(types, sel, "stock"), cycle, range), [types, selKey, cycle, range]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const flows = useMemo(() => profiles(dailySeries(types, sel, flow), cycle, range), [types, selKey, flow, cycle, range]);
  const cancels = useMemo(() => profiles(cancelSeries(data.bookingsHistory, cancelAs), cycle, range, MIN_BOOKING_DAYS),
    [data, cancelAs, cycle, range]);
  const zeroDays = useMemo(() => [...allZeroStockDays(types)].filter((d) => inRange(new Date(`${d}T00:00:00Z`), range)).length,
    [types, range]);
  /** which types the per-type charts add up, for their titles */
  const who = sel.length === BLOOD_TYPES.length ? "all types" : sel.length === 0 ? "no types selected" : sel.join(", ");

  // the Numbers card's values belong to the data shown; clear them when that changes
  useEffect(() => { onNumbers(null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clear on these changes only
    [cycle, selKey, range, flow, cancelAs, showTypical, inclQuarantine]);

  const common = (id: ChartId, prof: ReturnType<typeof profiles>) => ({
    cycle, lines: prof.lines, typical: showTypical ? prof.typical : null,
    expanded: expanded === id, onExpand: () => setExpanded(id), onBack: () => setExpanded(null),
    onFocus: onNumbers,
  });
  const charts: Record<ChartId, React.ReactNode> = {
    stock: (
      <CycleChart key="stock" title={`Stock${inclQuarantine ? " (free + quarantine)" : " (free)"} · ${who}`} unit="units" level {...common("stock", stock)}
        note={zeroDays ? `${zeroDays} days where every type reports 0 stock are left out (not a real empty stock).` : undefined} />
    ),
    flow: (
      <CycleChart key="flow" title={`${flow === "usage" ? "Used" : "Donated"} · ${who}`} unit="units per day" {...common("flow", flows)}
        controls={<Switch value={flow} onChange={setFlow} options={[["usage", "Used"], ["donations", "Donated"]]} />} />
    ),
    cancel: (
      <CycleChart key="cancel" title="Cancelled bookings · all types" unit={cancelAs === "count" ? "per booking day" : "% of all bookings (booked + cancelled), per booking day"}
        percent={cancelAs === "share"} {...common("cancel", cancels)}
        controls={<Switch value={cancelAs} onChange={setCancelAs} options={[["count", "Count"], ["share", "% cancelled"]]} />}
        note="All blood types together, from 2024. Cancelled = Aflyst + Sent aflyst + Udeblevet (meanings not confirmed). Booking days only (mostly Mon–Thu)." />
    ),
  };

  return expanded ? charts[expanded] : <div className="explore-grid">{charts.stock}{charts.flow}{charts.cancel}</div>;
}
