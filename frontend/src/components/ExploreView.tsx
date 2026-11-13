/**
 * Explore: compare periods by their place in a cycle (SPEC 4.6.3 / 4.6.4).
 * All variables, split over three charts side by side [TEAM, 2026-11-13]:
 * stock · usage / donations · cancellations (all types together).
 */
import { useMemo, useState } from "react";
import { withQuarantine } from "../data";
import {
  allZeroStockDays, cancelSeries, dailySeries, MIN_BOOKING_DAYS, MIN_DAYS, weekProfile, yearProfiles, type Cycle, type DailyValue,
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

function profiles(days: DailyValue[], cycle: Cycle, minDays = MIN_DAYS) {
  return cycle === "week"
    ? { lines: [], week: weekProfile(days) }
    : { lines: yearProfiles(days, cycle, minDays), week: [] };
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
  const types = useMemo(() => (inclQuarantine
    ? Object.fromEntries(BLOOD_TYPES.map((bt) => [bt, withQuarantine(data.types[bt])])) as Record<BloodType, TypeData>
    : data.types), [data, inclQuarantine]);

  const stock = useMemo(() => profiles(dailySeries(types, bloodType, "stock"), cycle), [types, bloodType, cycle]);
  const flows = useMemo(() => profiles(dailySeries(types, bloodType, flow), cycle), [types, bloodType, flow, cycle]);
  const cancels = useMemo(() => profiles(cancelSeries(data.bookingsHistory, cancelAs), cycle, MIN_BOOKING_DAYS), [data, cancelAs, cycle]);
  const zeroDays = useMemo(() => allZeroStockDays(types).size, [types]);
  const who = bloodType === "all" ? "all types together" : bloodType;

  return (
    <>
      <div className="card">
        <h2>Explore: does it repeat? · {cycle === "week" ? "by weekday" : cycle === "year" ? "by month, one line per year" : "by season, one line per year"} · {who}</h2>
        <p className="sub" style={{ margin: "4px 0 0" }}>
          {cycle === "week"
            ? "Each weekday over all recorded days. A wide band means the weekday varies a lot."
            : "Lines that lie on top of each other suggest a repeating pattern; lines that split show a difference between years. "
              + "There are only three years, so a pattern can be chance: something to look into, not a result."}
        </p>
      </div>
      <div className="explore-grid">
        <CycleChart title={`Stock${inclQuarantine ? " (free + quarantine)" : " (free)"}`} unit="units" level cycle={cycle} {...stock}
          note={zeroDays ? `${zeroDays} days where every type reports 0 stock are left out (not a real empty stock).` : undefined} />
        <CycleChart title={flow === "usage" ? "Used (transfusions)" : "Donated"} unit="units per day" cycle={cycle} {...flows}
          controls={<Switch value={flow} onChange={setFlow} options={[["usage", "Used"], ["donations", "Donated"]]} />} />
        <CycleChart title="Cancelled bookings" unit={cancelAs === "count" ? "per booking day" : "% of booked, per booking day"}
          cycle={cycle} percent={cancelAs === "share"} {...cancels}
          controls={<Switch value={cancelAs} onChange={setCancelAs} options={[["count", "Count"], ["share", "% of booked"]]} />}
          note="All blood types together, from 2024. Cancelled = Aflyst + Sent aflyst + Udeblevet (meanings not confirmed). Booking days only (mostly Mon–Thu)." />
      </div>
    </>
  );
}
