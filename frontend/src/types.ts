/** Shapes of demo-data.json (written by Backend/demo_data.py) and app state. */

export const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

export interface RecordedDay {
  date: string;
  stock: number | null;
  stockEst: boolean;
  /** quarantined stock (ANTAL_KARANTAENE_LAGER) */
  quarantine: number | null;
  quarantineEst: boolean;
  usage: number | null;
  usageEst: boolean;
  donations: number | null;
  donationsEst: boolean;
}

export interface ForecastPoint {
  date: string;
  mid: number;
  lo: number;
  hi: number;
}

export interface TypeData {
  desired: number;
  recorded: RecordedDay[];
  /** demo baseline on free stock */
  forecast: ForecastPoint[];
  /** same demo baseline, on free + quarantined stock */
  forecastWithQuarantine: ForecastPoint[];
}

export interface BookingDemo {
  date: string;
  booked: number;
  expected: number;
  lo: number;
  hi: number;
}

/** Real Booking.csv history, all blood types together. */
export interface BookingHistoryDay {
  date: string;
  booked: number;
  bookedEst: boolean;
  /** Aflyst + Sent aflyst + Udeblevet (which statuses count is OPEN, SPEC 3.1) */
  cancelled: number;
  cancelledEst: boolean;
  byStatus: Record<string, number>;
}

export interface DemoData {
  asOf: string;
  notes: Record<string, string>;
  types: Record<BloodType, TypeData>;
  bookingsDemo: BookingDemo[];
  bookingsHistory: BookingHistoryDay[];
}

export interface BookingHistoryPeriod {
  start: Date;
  booked: number;
  cancelled: number;
  estimated: boolean;
}

export type Granularity = "day" | "week" | "month";
export type FlowMode = "bar" | "line";

/** One aggregated period for one blood type. */
export interface TypePeriod {
  start: Date;
  /** stock at the end of the period (last reported day) */
  stock: number | null;
  usage: number;
  donations: number;
  /** true if any value in the period came from a hidden "<5" */
  estimated: boolean;
  stockEst: boolean;
  usageEst: boolean;
  donationsEst: boolean;
}

export interface ForecastPeriod {
  start: Date;
  /** date of the last forecast day inside this period */
  through: Date;
  mid: number;
  lo: number;
  hi: number;
}

export interface BookingPeriod {
  start: Date;
  booked: number;
  expected: number;
  lo: number;
  hi: number;
}


export type TimeRange = readonly [Date, Date];
