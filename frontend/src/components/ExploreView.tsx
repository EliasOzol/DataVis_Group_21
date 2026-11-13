/**
 * Explore: compare periods by their place in a cycle (SPEC 4.6.3 / 4.6.4).
 * All variables, split over three circular charts side by side [TEAM, 2026-11-13]:
 * stock · usage / donations · cancellations (all types together).
 * The lines are the data (one per year, or one per week); the typical day
 * (median + middle 50 %) is an optional overlay. Click a chart to enlarge it.
 */
import { useMemo, useState } from "react";
import { withQuarantine } from "../data";
import {
  allZeroStockDays, cancelSeries, dailySeries, MIN_BOOKING_DAYS, MIN_DAYS, typicalProfile, weekLines, yearProfiles,
  type Cycle, type DailyValue,
} from "../cycles";
import type { BloodType, DemoData, TypeData } from "../types";
import { BLOOD_TYPES } from "../types";
import { CycleChart } from "./CycleChart";

interface Props {
  data: DemoData;
  inclQuarantine: boolean;
  cycle: Cycle;
  bloodType: BloodType | "all";
}

type ChartId = "stock" | "flow" | "cancel";

function profiles(days: DailyValue[], cycle: Cycle, minDays = MIN_DAYS) {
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

export function ExploreView({ data, inclQuarantine, cycle, bloodType }: Props) {
  const [flow, setFlow] = useState<"usage" | "donations">("usage");
  const [cancelAs, setCancelAs] = useState<"count" | "share">("count");
  const [showTypical, setShowTypical] = useState(false);
  const [expanded, setExpanded] = useState<ChartId | null>(null);
  const types = useMemo(() => (inclQuarantine
    ? Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, withQuarantine(data.types[bt])])) as Record<BloodType, TypeData>
    : data.types), [data, inclQuarantine]);

  const stock = useMemo(() => profiles(dailySeries(types, bloodType, "stock"), cycle), [types, bloodType, cycle]);
  const flows = useMemo(() => profiles(dailySeries(types, bloodType, flow), cycle), [types, bloodType, flow, cycle]);
  const cancels = useMemo(() => profiles(cancelSeries(data.bookingsHistory, cancelAs), cycle, MIN_BOOKING_DAYS), [data, cancelAs, cycle]);
  const zeroDays = useMemo(() => allZeroStockDays(types).size, [types]);
  const who = bloodType === "all" ? "all types together" : bloodType;

  const common = (id: ChartId, prof: ReturnType<typeof profiles>) => ({
    cycle, lines: prof.lines, typical: showTypical ? prof.typical : null,
    expanded: expanded === id, onExpand: () => setExpanded(id), onBack: () => setExpanded(null),
  });
  const charts: Record<ChartId, React.ReactNode> = {
    stock: (
      <CycleChart key="stock" title={`Stock${inclQuarantine ? " (free + quarantine)" : " (free)"}`} unit="units" level {...common("stock", stock)}
        note={zeroDays ? `${zeroDays} days where every type reports 0 stock are left out (not a real empty stock).` : undefined} />
    ),
    flow: (
      <CycleChart key="flow" title={flow === "usage" ? "Used (transfusions)" : "Donated"} unit="units per day" {...common("flow", flows)}
        controls={<Switch value={flow} onChange={setFlow} options={[["usage", "Used"], ["donations", "Donated"]]} />} />
    ),
    cancel: (
      <CycleChart key="cancel" title="Cancelled bookings" unit={cancelAs === "count" ? "per booking day" : "% of booked, per booking day"}
        percent={cancelAs === "share"} {...common("cancel", cancels)}
        controls={<Switch value={cancelAs} onChange={setCancelAs} options={[["count", "Count"], ["share", "% of booked"]]} />}
        note="All blood types together, from 2024. Cancelled = Aflyst + Sent aflyst + Udeblevet (meanings not confirmed). Booking days only (mostly Mon–Thu)." />
    ),
  };

  return (
    <>
      <div className="card">
        <div className="rowhead">
          <h2>Explore: does it repeat? · {cycle === "week" ? "by weekday, one line per week" : cycle === "year" ? "by month, one line per year" : "by season, one line per year"} · {who}</h2>
          <label className="chk" title="Median per position, with a ring for the middle 50 % of days">
            <input type="checkbox" checked={showTypical} onChange={(e) => setShowTypical(e.target.checked)} />
            Show typical
          </label>
        </div>
        <p className="sub" style={{ margin: "4px 0 0" }}>
          Lines that lie on top of each other suggest a repeating pattern; lines that split show a difference.
          {cycle !== "week" && " There are only three years, so a pattern can be chance: something to look into, not a result."}
          {" "}Click a chart to enlarge it.
        </p>
      </div>
      {expanded ? charts[expanded] : <div className="explore-grid">{charts.stock}{charts.flow}{charts.cancel}</div>}
    </>
  );
}
