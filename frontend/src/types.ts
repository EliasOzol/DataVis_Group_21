/** Shapes of demo-data.json (written by Backend/demo_data.py) and app state. */

/** The one blood-type order, used everywhere (charts, radar from the top clockwise, menus, tables,
 *  compatibility layers bottom → top) [TEAM, 2026-11-16]. */
export const BLOOD_TYPES = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"] as const;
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

/** Backtest result for one horizon: how well the forecast did on past data (SPEC 4.6.45). */
export interface ForecastAccuracy {
  /** days ahead */
  h: number;
  /** typical error in units (mean absolute error) */
  mae: number;
  /** mean (forecast - actual) */
  bias: number;
  /** % of real values inside the lo-hi band */
  coverage: number;
  /** 1 - MAE / MAE of "stock stays as today"; > 0 = better */
  skill: number;
  n: number;
}

export interface TypeData {
  desired: number;
  recorded: RecordedDay[];
  /** demo baseline on free stock */
  forecast: ForecastPoint[];
  /** same demo baseline, on free + quarantined stock */
  forecastWithQuarantine: ForecastPoint[];
  /** measured accuracy of the forecast on past data, per days ahead (Backend/forecast_backtest.py) */
  forecastAccuracy?: ForecastAccuracy[];
  /** used / donated ahead per day (demo_data.flow_forecast): usage by weekday, donations from real bookings */
  flowForecast?: FlowForecastPoint[];
}

export interface FlowForecastPoint {
  date: string;
  usage: number; usageLo: number; usageHi: number;
  donations: number; donationsLo: number; donationsHi: number;
}

/** used / donated ahead, summed over one period */
export interface FlowForecastPeriod {
  start: Date;
  usage: number; usageLo: number; usageHi: number;
  donations: number; donationsLo: number; donationsHi: number;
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
  /** counts per status: Ombooket, Aflyst, Sent aflyst, Udeblevet (shown one by one, TEAM 2026-11-16) */
  byStatus: Record<string, number>;
  byStatusEst?: Record<string, boolean>;
}

/** Booking statuses drawn one by one on top of the booked bar, bottom → top [TEAM, 2026-11-16]. */
export const SHOWN_STATUSES = ["Ombooket", "Aflyst", "Sent aflyst", "Udeblevet"] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

export interface DemoData {
  asOf: string;
  notes: Record<string, string>;
  types: Record<BloodType, TypeData>;
  bookingsDemo: BookingDemo[];
  bookingsHistory: BookingHistoryDay[];
  /** the same history per donor blood type ("Bookingdata med blodtype.csv"; unknown type left out) */
  bookingsByType?: Record<BloodType, BookingHistoryDay[]>;
  /** bookings per day and half hour, recorded days only ("Data booking_tid.csv", all blood types) */
  bookingSlots?: BookingSlotDay[];
}

/** One day of the time-slot file, per half hour: [minute of day the half hour starts, booked, free,
 *  cancelled, 5-minute slot times offered (any booked or free place)]. */
export interface BookingSlotDay {
  date: string;
  s: [number, number, number, number, number][];
}

/** "Future need" dropdown, built in App.tsx from each type's stock forecast [TEAM, 2026-11-18] */
export interface FutureNeedType {
  now: number;
  /** forecast stock on `FutureNeed.to` (the forecast's middle value), and its ~80 % band */
  projected: number;
  lo: number;
  hi: number;
  desired: number;
  /** 25th percentile of the stock over the last 12 months */
  usualLow: number | null;
  usuallyBelow: boolean;
}

export interface FutureNeed {
  /** last forecast day */
  to: string;
  /** days ahead */
  days: number;
  types: Partial<Record<BloodType, FutureNeedType>>;
}

export interface BookingHistoryPeriod {
  start: Date;
  booked: number;
  cancelled: number;
  /** per shown status, summed over the period */
  byStatus: Record<ShownStatus, number>;
  estimated: boolean;
}

export type Granularity = "day" | "week" | "month";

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
