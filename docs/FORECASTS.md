# Forecasts and estimates: what they are, how they work, how to use them

Status: 2026-11-17, data up to **30 Sep 2026** (the "data date"). Bookings go further (see 1.3).
This file covers every number in the app that is **not simply read from the raw files**: forecasts,
projections, estimates and rules. For each one: what it shows, how it is calculated, where the code is,
how good it is, and how staff should read it.

Code locations are relative to the repo root. The backend writes everything to
`frontend/public/demo-data.json` (`python demo_data.py` from `Backend/`); that file is not in git, so
**run it after every pull**.

---

#additions
- the cross box when highlighting should have a background color so to stand more out
- for the explore page it could be important to get data on when there are less booked times so that they get an estimate on when to for example have a meeting


## Overview

| # | Estimate | Where in the app | Based on | Tested? | Trust it for |
|---|---|---|---|---|---|
| 2 | Stock forecast | Blurred line + band after the data date, per blood type | % change on the same weekday at the same time of year, all earlier years | Yes, backtest | The coming week |
| 3 | Used / donated ahead | Blurred bars after the data date, per blood type | Usage: last 8 weeks + same time other years; **real bookings per blood type** | Usage tested | Shape of the coming week |
| 4 | Compatibility forecast | Blurred stacked layers, Compatibility page | Stock forecast (2) split with the compatibility rule | No (inherits 2) | Same as 2, rough |
| 5 | Future bookings (demo) | Blurred bars, Bookings chart | **Synthetic**, sized from past bookings | No | Layout only |
| 6 | Future need | Dropdown under Numbers | End of the stock forecast (2), 14 days ahead | Via 2 (signal not tested) | A prompt to look closer |
| 7 | "Usually below" | Overview: hollow ▼ | Share of days below desired, last 12 months | Rule, not a forecast | – |
| 8 | Hidden "<5" values | Everywhere, marked ~ | Seeded random 0–4 | – | – |

Uncertainty is always drawn the same way: **blurred = not measured yet**, and pop-ups show forecasts as a
**range in italics**, never one exact number (SPEC V3/V4).

---

## 1. Data the estimates stand on

### 1.1 The data date

`overview.latest_reported_date`: the last day on which the free stock is not 0 for all types together.
Now **30 Sep 2026**. Everything after it is a forecast.

### 1.2 Days that are left out

- **All-zero stock days**: 57 days in 7 stretches (longest 11–31 Aug 2025) where every type reports 0.
  Usage and donations carry on, so these are reporting gaps, not empty stock. Explore and the
  "usually below" rule skip them. The stock forecast and its backtest skip them too.
- **Bookings with type "Ukendt"** (unknown) in `Bookingdata med blodtype.csv` are left out of the
  per-type numbers. All free slots ("ledig") have this type.

### 1.3 Bookings: what "booked" counts

Client answer (2026-11-17): a booking still marked **booked** after the day went through; otherwise it
would be marked cancelled, no-show and so on. It did not always become a donation (failed needle stick,
donor unwell). Checked in the data: donations are about **96 %** of booked (all types) and 91–101 % per
type, correlation 0.93–0.97.

- The booking files run past the data date. No-shows stop on **9 Nov 2026**, so the extract is from
  about 10–11 Nov. Days up to 9 Nov are treated as **complete**; later days are **not filled in yet**
  (December has about a third of the usual bookings).
- The client suggests: use **donations** for what came in, and bookings mainly for **free slots**.

---

## 2. Stock forecast (per blood type)

**Shows:** the blurred line and band after the data date in each blood type's chart; the overview when
you hover a forecast period; the forecast rows in pop-ups and in the marked-range box.

**How it works** (`Backend/demo_data.py → seasonal_forecast`, since 2026-11-17 `[TEAM]`). It learns from
**the same time of year in all earlier years**, not just the last few weeks:

1. For each coming day (e.g. Thu 1 Oct 2026), look back one year at a time (2025, 2024, 2023).
2. In each earlier year, take the day-to-day change in stock, **in %**, on the **same weekday** within
   **± 4 weeks** of that date (so 9 days per earlier year).
3. Average all of them. Example: if those days went +10 % in 2024 and +20 % in 2025, the forecast
   for that day goes up by about +15 %.
4. Start from today's stock and apply the changes one day after another, 14 days ahead.
5. Band: ± 1.28 × the spread of those % changes, added up over the days ahead (meant as about 80 %).
6. Done twice: free stock, and free + quarantine (the "Include quarantine" checkbox).

Choices in it, and why (all tested, see below):

- **Same weekday, not the same date.** Stock has a strong weekly rhythm (lowest Monday, highest
  Friday). 1 Oct 2025 was a Wednesday, 1 Oct 2026 is a Thursday, so the same date mixes up weekdays.
  Going back 364 days keeps the weekday.
- **± 4 weeks around the date.** With only 2–3 earlier years, one day in one year is mostly noise
  (a big delivery that day). Using the 9 same weekdays around the date smooths that out but keeps the
  time of year.
- **Averaged as log changes** (a geometric average of the %). A plain average of % creeps upwards
  (+10 % then −10 % does not get back to the start); this way it doesn't. For the example above it
  gives +14.9 % instead of +15 %.
- **Reporting gaps** (stock 0 for all types) are left out.
- In the very first year of data there is no earlier year: then all past days on that weekday are used.

This is a statistical model learned from the whole history (a seasonal average), not a trained
machine-learning model such as a neural network. With three years of data a bigger model would mostly
learn noise.

At week / month view the chart shows the **last forecast day in each period**.

**How good it is** (`Backend/forecast_backtest.py`; written into the JSON as `forecastAccuracy` and
shown in the pop-up and legend): the forecast was re-made at 323 past dates (every 3 days), using only
the data up to each date, and compared with the real stock (35,000 forecasts; reporting gaps left out).

| Days ahead | New: same time other years | Old: last 8 weeks | "Stock stays as today" |
|---|---|---|---|
| 1 | 3.6 % | 3.6 % | 4.4 % |
| 4 | 7.4 % | 7.6 % | 8.8 % |
| 7 | 9.2 % | 10.1 % | 9.0 % |
| 10 | 11.4 % | 12.9 % | 12.2 % |
| 14 | 13.4 % | 16.0 % | 13.2 % |
| **Average 1–14** | **9.5 %** | 10.5 % | 10.1 % |

(Typical error as % of desired stock.)

- About **10 % smaller errors** than the old forecast, the gap growing with the days ahead.
- Better than "stock stays as today" at most horizons; about equal at 7 and 14 days.
- **The band is right**: it holds the real value 79 % of the time (meant as 80 %). No bias.
- Best for O−, O+, A+, A−. For the small types (B−, AB+, AB−) it is no better than "stays as today".

Other versions tried on the same data (average error 1–14 days): exactly the same date in other years
13.2 %; same weekday but one day only 12.2 %; ± 2 weeks 9.9 %; ± 4 weeks with plain % 9.6 % (but drifts
upwards); ± 6 weeks 9.4 %.

The old forecast (`stock_baseline`: last stock + average change per weekday over the last 8 weeks) is
kept in the code for comparison.

**How to use it:** good for the coming week, including the weekly rhythm (it now shows the Friday high and
Monday low). Beyond a week read it as "roughly where things are heading". The pop-up gives the measured
error for that exact day.

---

## 3. Used and donated ahead (per blood type)

**Shows:** blurred grouped bars after the data date in each blood type's chart. In the week or month of
the data date, the forecast rest of the period is stacked on the recorded bar. Pop-up and range box show
them as ranges.

**How it works** (`Backend/demo_data.py → flow_forecast`), 14 days ahead:

- **Used** = the average of two things: the median usage on that weekday over the **last 8 weeks**, and
  the average usage on the same weekday within ± 4 weeks of that date in **all earlier years** (the same
  idea as the stock forecast). Range = 10th–90th percentile of all those days. This carries the weekend
  dip (weekend usage is about half). Tested on past data: the blend is about 4 % more accurate than
  either part alone.
- **Donated** = the **real bookings** for that day and blood type × donations per booking over the last
  8 weeks. (Not from earlier years: the real bookings for those days are already known, which beats any
  history.) Range from the 10th–90th percentile of that daily ratio. No bookings that day = no donations
  (donations happen Mon–Thu).
- "<5" bookings count as 2 here.

**How good it is:** not backtested as a whole. The parts are sound: usage repeats strongly by weekday
(the weekday explains about 67 % of day-to-day variation), and per-type bookings track per-type
donations closely (1.3).

**Known gap** `[OPEN]`: the stock line (2) is a separate calculation and does **not** use these bars, so
they can disagree (e.g. more donated than used while the line falls).

**How to use it:** to see the shape of the next week (how many donors are booked per type against what is
usually used), not exact totals.

---

## 4. Compatibility forecast

**Shows:** on the Compatibility page, the stacked layers continue after the data date, blurred; a soft
band behind them shows the range of the total.

**How it works** (`frontend/src/compatibility.ts → forecastPeriods`): the per-type stock forecasts (2)
are split over the recipient groups with the same rule as the recorded stock ("spread evenly" or "all
compatible added"). This is done for the middle, low and high values separately. The layers use the
middle value per donor type; the band uses low–high of the total.

**How good it is:** inherits the error of (2). Taking every type at its low (or high) at once makes the
band **wider than a true range of the sum**: on the safe side.

---

## 5. Future bookings in the Bookings chart (demo)

**Shows:** blurred bars after the data date in the Bookings chart, labelled **forecast** (2026-11-18; was
"demo"); the expected cancellations fade out above them.

**How it works** (`Backend/demo_data.py → demo_bookings`): **synthetic**. For each coming weekday:
the median booked count for that weekday in the past × a random factor 0.85–1.1. "Expected" = booked ×
(1 − typical cancellation share); band from the 10th / 90th percentile of the cancellation share. With
only some blood types selected, the numbers are scaled by those types' share of booked donors (last
8 weeks).

**Problems** `[OPEN]`:
- The **real** future bookings are now in the data (complete up to 9 Nov), so the synthetic ones are no
  longer needed.
- After the client's answer (1.3) the "expected = booked × (1 − cancellation share)" formula subtracts
  cancellations twice: booked already excludes them.

**How to use it:** don't. It is a placeholder for the layout.

---

## 6. Future need (dropdown under Numbers)

**Shows:** title "In 2 weeks: do we need more donors?". Per blood type a bar from **stock now** to the
**stock forecast on the last forecast day** (14 days after the data date, now 14 Oct 2026), with the
desired mark, and a signal text under the bar. Hovering the bar end gives the forecast with its band.

**How it works** (`frontend/src/App.tsx → futureNeed`, since 2026-11-18 `[TEAM]`): it takes the **last
point of the stock forecast (2)**, the same one the charts and the overview show, and follows the
"Include quarantine" checkbox. So hovering the last forecast day in the overview gives the same number
as the panel; the two can't disagree any more.

Before 2026-11-18 the panel had its own projection (bookings × donations per booking − usage − losses,
last 8 weeks) running 40 days ahead to 9 Nov. Its backtest (below) showed it was worse than "stock
stays as today" from 4 weeks on, and it said e.g. "A+ need donors" while the overview was fine. That
code is kept only for the backtest (`Backend/demo_data.py → future_need`, `project_stock`).

**Signal rules** (`frontend/src/components/FutureNeed.tsx`). x % = forecast as % of desired; ▽ = a "usually below" type (7):

| Signal | When |
|---|---|
| ▼ may run low · x % | forecast < 85 % of today **and** below the type's usual low (25th percentile of the last 12 months) |
| ▼ heading down · x % | forecast < 85 % of today |
| ▲ fine · x % | forecast ≥ desired |
| ▽ steady · x % | otherwise, for "usually below" types (7) |
| steady · x % | otherwise |

For the small types (B−, AB+, AB−) the two ▼ signals are grey, not orange: for them the stock forecast is
no better than "stays as today" (2). The old "~N short" count is gone: a forecast is not a number of
donors to call.

**Today (data date 30 Sep):** every type is "fine" or "steady"; nothing heading down.

**How good it is:** the number is the stock forecast, so its error is the 14-day row of the table in 2
(13.4 % of desired, band right about 80 % of the time). The signal rules on top of it are **not
backtested yet**.

**Old projection, backtest** (`Backend/future_need_backtest.py`, 2026-11-17): the projection was re-made at
128 past dates (every week, Mar 2024 – Sep 2026, all 8 types, 3,856 projections) from the data up to
that date only, and compared with the real stock 7, 14, 28 and 40 days later. It was given the bookings
as they finally ended up, which the app doesn't know in advance, so these results are **the best case**.

Error of the projected stock (% of desired, average):

| Days ahead | Projection | "Stock stays as today" |
|---|---|---|
| 7 | 8.4 % | 9.0 % |
| 14 | 12.7 % | 13.3 % |
| 28 | 19.8 % | 18.5 % |
| 40 (as in the app now) | 24.5 % | 21.5 % |

No bias (on average neither too high nor too low). Slightly better than "no change" up to 2 weeks,
**worse from 4 weeks**.

Did the signal show the right need? "Down" = "▼ heading down" or "▼ more donors needed"; a real drop =
the stock really fell more than 15 %.

| Days ahead | Real drops (how often) | "Down" shown | … and right | Real drops caught | Same signal as reality |
|---|---|---|---|---|---|
| 7 | 18 % | 140× | 46 % | 36 % | 75 % |
| 14 | 25 % | 208× | 51 % | 43 % | 66 % |
| 28 | 31 % | 284× | 48 % | 47 % | 56 % |
| 40 | 23 % | 235× | 40 % | 43 % | 53 % |

- A "down" signal is right about half the time: roughly twice as often as guessing (real drops happen
  in 18–31 % of cases), but also wrong about half the time.
- It catches fewer than half of the real drops.
- Best at **14 days**; at 40 days (what the app shows now) it's the weakest.
- Small types (B−, AB+, AB−) do worst: the most false alarms, because their numbers are small and many
  are "<5" estimates. O+ and A− do best.

**How to use it:** as a prompt: "this type may be heading down, look at its chart and its bookings".
Not as a number of donors to call.

**Removed:** a chart of booked donors per week against a year earlier. It was hard to read, and the low
later weeks only meant "not booked yet".

---

## 7. "Usually below" (overview, Option B)

**Shows:** a hollow ▼ in the overview (no extra text on the label; the legend explains it), for a type that is below desired
now **and** was below desired on **at least 90 % of the days in the last 12 months**. The % text is then
grey, not orange.

**How it works** (`frontend/src/App.tsx → usuallyBelow`): recorded days in the 12 months up to the data
date, stock > 0 only, compared with the type's desired stock. Follows the "Include quarantine" checkbox.
Not on the Compatibility page (its values are recipient groups, not types).

**Today:** O−, B−, B+, AB−, AB+. O− is below desired on almost every day, yet at 81 % on the data date
it is above its usual range (59–76 %).

**Why:** desired is a recommendation, not a hard limit. For these types "below" is the normal state, so
a full orange marker every day stops meaning anything.

---

## 8. Hidden small values ("<5")

The raw files hide small counts as "<5" (privacy). The backend replaces each with a **seeded random whole
number 0–4** (seed 42, so the same every run) and flags it; the app marks such values with **~**.
Exception: the future-need projection and the used/donated forecast count "<5" bookings as 2 (the middle).

Heavily affected: usage and donations of B−, AB+, AB− (43–98 % of days "<5") and the per-type booking
file (59 % of rows). Numbers for those types are rough.

---

## 9. What the overview shows

- **Nothing hovered:** the latest recorded day in the time window (never later than the data date). The
  subtitle names that day, e.g. "Wed 30 Sep 2026 (latest data) · recorded". Same for Day, Week and Month.
- **Hovering a period:** that period. If it runs past the data date, its forecast end value, blurred.

---

## 10. Findings from the data (not in the app yet)

| Finding | Detail | Where |
|---|---|---|
| Weekly rhythm | Stock lowest Monday (about 1,590 all types), highest Friday (about 1,800). Donations Mon–Thu, released a day later, usage halves at weekends. | SPEC 3 / Explore brainstorm |
| Quarterly waves | Stock U-shaped inside each quarter (O−: +11 % week 1, −11 % week 7, +9 % week 13); more donations in the last 2 weeks of a quarter. Quarter ends and holidays can't be told apart yet. | SPEC 4.6.50, branch `explore-quarter` |
| Usage is flat over the year | 95–102 units/day each month; shortages come from fewer donations (July–Aug, November), not more usage. | Explore brainstorm |
| 2–5 % of released blood disappears | Released − used − change in stock; small amounts every working day, not a few big discards. Expiry or transfers: ask the client. The bought-and-released file is about 99 % own donations, so it can't explain it. | SPEC 3 (to ask) |
| O+ stock dropped about 25 % from late 2024 | 770–800 → 540–600, usage unchanged. A changed target? | To ask |

---

## 11. Open points

1. Make the stock line use the used/donated bars, so they can't disagree (2, 3). (The drift is gone:
   the stock forecast now learns from earlier years.)
2. Replace the synthetic future bookings with the real ones; fix the double-counted cancellations (5).
3. Backtest the Future need signal on the stock forecast (6), as was done for the old projection.
4. Use free slots ("ledig") as the booking signal, as the client suggests (1.3).
5. Ask the client: what happens to the 2–5 % that disappears; did O+'s target change in late 2024; what
   the second column of `ønsket_lager.csv` means.
