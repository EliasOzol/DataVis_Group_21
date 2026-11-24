# Blodbanken Aarhus: Stock Forecast Dashboard

Project brief, design notes and AI rulebook

**Version** 0.5 · **Team:** Elias, Trine, Laura, Signe · **Stack:** TypeScript (frontend), Python (backend)

---

## 0. How to use this document

- For AI sessions: copy the MASTER prompt (section 10) into the chat. It contains the context and the rules.
- Every statement has a status:
    - `[TEAM]` = stated by the team. Treat as fact.
    - `[IDEA]` = a team idea, not decided.
    - `[PROPOSAL]` = a suggestion from an AI/author. Not agreed.
    - `[ASSUMPTION]` = believed true, not verified.
    - `[OPEN]` = unknown or not decided. An AI must not fill it in. It must ask.
- Sections marked *(pending review)* are being confirmed rule by rule with the team.

---

## 1. Context and goal

- **Client:** Blodbanken (Aarhus). Contact: Sabina.
- **Goal** `[TEAM]`: improve the quality of knowledge about how many donations they might need for the next week/month. Analogy: a weather report for red-blood-cell stock (for each blood type).
- **What the tool does** `[TEAM]`: it takes in data and shows whoever uses it that the numbers suggest they may need more (or fewer) donations, for example because a number of booked donors may cancel. It helps them judge how many donors to phone to get in.
- **The problem it addresses** `[TEAM]`: staff can end up stressing over something that, in retrospect, they did not need to, or, worse, the opposite: not calling enough.
- **What the tool does NOT do** `[TEAM]`: it does not explain why things happen, and it does not tell staff their method is wrong.
- **Today** `[TEAM]`: they use Excel, and an experienced nurse estimates the number of donations needed. How exactly the estimate is made is unknown (experience-based).
- **Users** `[TEAM]`: for now the administration and the experienced nurse, roughly. People who phone donors do not need to be nurses; they need to know whether they need to call more or fewer donors.
- **No speed claims** `[TEAM]`: do not write that the tool is "faster" or "saves time". The professor says such a claim needs data (a technical evaluation) to back it up. We do not have that. (Comment only; the goal is better knowledge, not speed.)
- **Device:** mostly PC (client meeting).
- **Colour palette:** the client has no opinion. The team decides. Color blind safe. Blood-type colours chosen `[TEAM, 2026-11-16]`, see 5.1.
- **Font** `[TEAM, 2026-11-16]`: Segoe UI on all systems (4.6.25).
- **Scope:** red blood cells (erythrocytes) from whole blood only. Expiry of individual units is out of scope `[TEAM]`: the data has counts only, no ID per donation.
- Internal tool for staff, not for individual donors.
- **Booking data:** delivered `[TEAM]` as `Booking.csv` (see section 3). It has no blood type, so bookings are for all types together. The team is still finding out what the file means exactly `[TEAM]`. Past bookings: the bookings bar chart (all blood types together) shows the real history from `Booking.csv`: how many were booked and how many cancelled on each day `[TEAM, 2026-11-11]`. Future bookings: made up (synthetic) demo numbers, sized from `Booking.csv`, labelled as demo.
- **Feedback:** the team sends versions to the client during the project to see if it fits what they imagine. This is informal, not a formal evaluation.
- **Confidentiality:** raw data cannot be shown (report, video). Visualizations are fine `[TEAM]`.
- The tool supports planning. It never gives clinical instructions. Forecasts are always labelled as forecasts.

---

## 2. Problem abstraction (Nested Model)

### 2.1 Domain

- Blood donation planning in a Danish blood bank. People in the medical field and administration.
- Environment: desktop PC at work.

### 2.2 Data abstraction

- Temporal, multivariate data, one series per blood type. Eight types: A+, A-, B+, B-, AB+, AB-, O+, O-.
- Volume: three years of data `[TEAM]`.
- Scales: blood type nominal; booking status nominal; date temporal (daily); stock, usage, bookings (demo numbers for now, see 3.1), donations discrete quantitative; cancellation percentage continuous quantitative.
- Bookings are one series for all blood types together, not one per type (see 3.1).

### 2.3 Task abstraction (work in progress, to be developed carefully)

| Goal | Status | Meaning here |
|---|---|---|
| Present | core `[TEAM]` | Show whether expected stock and bookings point to needing more or fewer donations. |
| Explain | core `[TEAM]` | Mainly: "How uncertain are we about the donations on a specific day?" This is uncertainty, not causes. |
| Confirm | `[TEAM]` | The tool does not claim their method is bad. Their current method may be a slow workaround for something that can work better in the future. Note this framing in the report. |
| Explore | later but is very neccesary `[TEAM]` | Letting users find trends and compare weeks, months, years. Not in the first version. See open question 9: the new view-switching features in 4.1 overlap with this. |

---

## 3. Data

Raw files live in `Backend/Raw data/` and are committed to the team's git repository `[TEAM]`. The earlier "never committed" rule was a misunderstanding. The confidentiality rule still applies: raw data is not shown in the report or video (section 1).

| File | Columns | Meaning |
|---|---|---|
| Usage per day (`forbrug_pr_dag_fuldblod.csv`) | `DATO`, `TRANSFUSIONER`, `DONOR_BLODTYPE` | `TRANSFUSIONER` = units used that day `[TEAM]`. No missing days `[TEAM]` |
| Stock status (`lager_status_fuldblod.csv`) | `DATO`, `BLODTYPE`, `ANTAL_FRIT_LAGER`, `ANTAL_KARANTAENE_LAGER`, `ANTAL_RESERVERET_LAGER` | Free, quarantined and reserved stock. No strict rules on how we combine them, the team decides (see 4.4 and open question 2) |
| Desired stock (`ønsket_lager.csv`) | `BLODTYPE`, `ANTAL`, `ØNSKET_LAGER` | `ØNSKET_LAGER` is a constant per blood type, taken from the file `[TEAM]`. Meaning of `ANTAL` in this file: not needed now |
| Production, bought and "frigivne" components (`Produktion_KøbteogFrigivneKopmponenter_fuldblod.csv`) | `DATO`, `BLODTYPE`, `ANTAL` | Meaning of `ANTAL`: TBA by the team. Do not use until clarified |
| Donation history (`tappehistorik_fuldblod.csv`) | `Dato`, `Blodtype`, `n_tapninger` | `n_tapninger` = number of donations for a specific date `[TEAM]` |
| Bookings (`Booking.csv`) | `Dato - bookingtid`; `Bookingstatus`; `Donor bookinger ProSang, antal` | Number of donor bookings per day per booking status `[TEAM]`. All blood types together (no blood type column). See 3.1 |
| Bookings per time slot (`Data booking_tid.csv`) | `Dato - bookingtid`; `Datotid - bookingtid`; `Bookingstatus`; `Donor bookinger ProSang, antal` | Bookings per 5-minute slot per status, all blood types `[CLIENT, 2026-11-23]`. 2 Jan – 30 Dec 2026, Mon–Fri, 07:15–19:30, no "<5" values `[checked]`. Used for the Bookings view heatmap (4.7.5) |

### 3.1 Booking data (`Booking.csv`), first analysis

- **Use for now** `[TEAM, 2026-11-11]`: the real history (dates up to the last recorded day) is shown in the bookings bar chart for all blood types: booked and cancelled per day. Future days use synthetic demo bookings sized from the numbers below. The meaning of the statuses is still being looked into, so "cancelled" (Aflyst + Sent aflyst + Udeblevet) is marked as unconfirmed in the UI.
- **Format** `[TEAM/checked]`: semicolon separated, UTF-8 with BOM, date is DD-MM-YYYY (not YYYYMMDD like the other files). Long format: one row per date and status. No duplicate date/status pairs.
- **Range** `[checked]`: 2024-01-01 to 2026-12-30, 625 days with data. Mostly Monday to Thursday; Fridays are rare and there are no weekend rows. Days without rows are days without bookings, not missing data `[ASSUMPTION]`.
- **Future dates** `[checked]`: the file includes bookings after the extraction date. For dates far ahead, "booket" is much lower (December 2026 averages 60-90 per day against roughly 190 normally) because those days have not filled up yet. A forecast must not read a low future "booket" as low demand.
- **Statuses (10).** The English meanings are an AI translation `[ASSUMPTION]`, to be confirmed by the team or Sabina:

  | Status | Meaning | Median/day |
    |---|---|---|
  | booket | booked | 194 |
  | ledig | free slots | 45 |
  | Ombooket | rebooked | 45 |
  | Aflyst | cancelled | 26 |
  | Sent aflyst | cancelled late | 25 |
  | Sent ombooket | rebooked late | 23 |
  | Afvist | rejected | 8 |
  | Udeblevet | no-show | 6 |
  | overbooket | overbooked | often <5 |
  | Aflyst pga. udmelding | cancelled because the donor left the register | always <5 |

- **Link to donations** `[checked]`: on days that exist in both files, recorded donations (tappehistorik, summed over blood types) are about 96 % of "booket" (median; correlation 0.96). This suggests "booket" counts bookings that still stand on the day, with cancellations already removed. If true, the section 7 formula bookings × (1 − cancellation rate) would subtract cancellations twice.
- **Answer from the client** `[CLIENT, 2026-11-17]` (open question 3): looking back in time, bookings still marked "booket" are the ones that went through; otherwise they would be marked no-show (udeblevet), cancelled (aflyst) or similar. So "booket" already excludes cancellations. A "booket" booking did not always lead to a donation (failed needle stick, the donor feels unwell, etc.). The client suggests using the **number of donations (tapninger)** for what came in, and the booking data mainly to see **how many free slots ("ledig")** there were. Bookings per blood type have been requested and are on their way.
- **Cancellation %** `[TEAM, 2026-11-13]`: shown as cancelled ÷ (booked + cancelled), i.e. % of all bookings made, so it can never pass 100 %. Cancelled ÷ booked went over 100 % on 12 recorded days, which supports the reading that "booket" already excludes cancellations (open question 3, still to confirm with Sabina).
- `[OPEN]` Which statuses count as "cancellations" for the uncertainty band (Aflyst, Sent aflyst, Udeblevet, rebookings?).
- `[OPEN]` Bookings are not split by blood type. How to connect them to the per-type stock view.

### Format notes

- **Dates:** `DATO`/`Dato` is YYYYMMDD in the five comma-separated files. `Booking.csv` is different: semicolon separated, date DD-MM-YYYY. Convert all to ISO date (YYYY-MM-DD) at load time.
- **Blood type O** `[checked]`: all raw files write it with the digit zero (`0+`, `0-`). The loader converts it to the letter O, which is what the app and this document use.
- Column-name case differs between files (`Dato` vs `DATO`), and `ønsket_lager.csv` has spaces after the commas in its header. Normalise in one loader function.
- **Date ranges** `[checked]`: usage, donations and production run 2023-10-01/02 to 2026-09-30. Stock runs to 2026-10-01, but that last day is all zeros. Bookings run 2024-01-01 to 2026-12-30 (see 3.1).
- **Hidden "<5" values** `[checked]` appear in all files with counts, including the stock columns (see Data handling below).

### Data handling

- Cleaning is not part of the graded project. Keep it to what is needed to read the files. (Some days are all 0's for the values.)
- How to treat odd or hidden values is decided by the team case by case. Estimating or generating values is allowed when the team decides it. It must be labelled.
- **Hidden small counts ("<5")** `[TEAM, open to change]`: they do not need to be hidden. For now each "<5" is replaced by a random whole number from 0 to 4 (seeded, so results are reproducible) and marked as estimated in the data and in the UI. The team may change this rule later.

---

## 4. Design concept: "the weather report for blood"

### 4.1 What the team has designed so far `[TEAM]`

- Time window switchable between day / week / month, inspired by stock-market charts.
- A range slider with two knobs, one at each end, to choose which years are shown (e.g. 2023–2026 or 2024–2025), because one view cannot show all three years `[TEAM, 2026-11-11]`.
- DMI-style window `[TEAM, 2026-11-11]`: the line chart (stock) and the bar chart (usage) sit in the same window, like DMI's temperature line and rain bars. Possible overplotting is to be checked in the prototype.
- Grouped bars per day (or week/month): the bars that belong to one day stand together, with a visible gap between days `[TEAM, 2026-11-11]`.
- Bookings bar chart for all blood types that also looks back: on this day X were booked and Y cancelled `[TEAM, 2026-11-11]`.
- Line chart of blood stock.
- Bar chart of bookings with a blurred area of uncertainty showing the effect of cancellations.
- Bar chart of stock usage, going underneath the bookings so usage and bookings can be compared. May be done differently in the future.
- Desired stock as a dashed line on top (the wished stock). It is something to take into consideration, not necessarily a warning: they do not always hold it.
- Forecast marked with a blurred dashed line.
- Blood type selection: a checkbox per blood type and a checkbox for - / +, so not all types are shown at once. Still being designed.
- In the sketch, the baseline of the lower panel is 0, and the bars are usage and bookings.

### 4.1b Additions after seeing other teams' prototypes `[TEAM]`

- Table with direct numbers: the user can highlight a part of a graph and the table shows the specific numbers for that part.
- Several ways to see the data: switch views between bar chart and line chart, with added functionality to explore patterns and get an estimate of donations (maybe not good because users may do it differently).
- Radar chart as overview of the blood types.
- Clicking an individual blood type opens more detail, the "weather report" for that type.
- Blood types that are below the recommended (desired) value are shown as such in the overview, and can be clicked too.
- **Priority** `[TEAM]`: reaching the recommended amount is important (kind of yes), but a stable stock is more important. What "stable" means is `[OPEN]` (see section 11).
- OR/AND add a medium/average line to show difference for recommended amount.

**Design risks to check in a prototype** `[PROPOSAL]`:

- The eight blood types have very different stock sizes. A radar chart needs one common scale, for example % of desired stock, otherwise the shape is misleading.
- A radar chart is weak for reading exact quantities and for comparing across axes. The table and the detail view are what carry the exact numbers.

### 4.2 Ideas, not decided `[IDEA]`

- A view that shows all blood types in one window, maybe a multiview (one small chart per blood type).
- Quarantined stock: a checkbox to count it in or out of the stock line `[TEAM, 2026-11-12: chosen, in the layout test, see 9.2]`. The blurred-line variant was not chosen (blur is reserved for uncertainty, V5).
- Highlight a sudden drop (in usage, see open question 10), with a colour, highlight or warning symbol. Marked MAYBE by the team.
- A warning for expected stock below desired stock: the area below the desired-stock line and above the stock line is coloured red to show missing stock. Not defined further. It could be added later because it is important.

### 4.3 Weather metaphor (agreed as a good basis)

| Weather | Blood dashboard |
|---|---|
| Today's temperature | Today's stock vs desired stock |
| Forecast | Expected stock for the coming days |
| Forecast uncertainty ("30 % chance of rain") | Uncertainty area around expected bookings (cancellations) |
| Weather warning | Marking where expected stock falls below desired stock. Rule: `[OPEN]` |
| Past forecasts vs reality | Optional `[PROPOSAL]` |

### 4.4 Open design questions

- Which stock number the line shows (free, free + reserved, including quarantine) is the team's choice: `[OPEN]`.
- Desired stock is dashed and the forecast is a blurred dashed line. Check in a prototype that the two are not confused.

### 4.5 Blood group compatibility view (stacked line chart) `[IDEA]`

Added 2026-11-12. Prototype on its own branch `compatibility-stacked-view` (not main) `[TEAM, go-ahead 2026-11-12]`. Header switch "View: Per blood type | Compatibility"; the blood-type selection picks the recipient groups. Code: `frontend/src/compatibility.ts` (rules, stability order, shared split) and `components/CompatibilityRow.tsx`.

- Stability order on the current data (bottom → top): A-, O+, A+, B+, O-, B-, AB+, AB-. Replaced 2026-11-16 by the one blood-type order O-, O+, A-, A+, B-, B+, AB-, AB+ (4.6.41).
- One fixed colour per blood type in this view only (placeholder, V7), chosen so touching layers pass the colour-blind check in light and dark mode for this order. If the data changes the order, re-check. To be replaced by the team palette (5.1, 4.6.15).
- Header switch "Compatible stock: Spread evenly | All compatible added" (only in this view). The radar follows it: % of desired per recipient group under the chosen mode. In "All compatible added" the radar scale stops at 400 % (AB+ can be over 4000 %); labels keep the true value.

**Idea** `[TEAM]`: red blood cells can be given across blood types in a fixed way. O- can give to everyone, O+ to every + type, A- to all the A's and AB's, and so on. Instead of one chart per blood type, show the stock that is *available to* each recipient group, as a stacked line (area) chart.

**Purpose** `[TEAM, 2026-11-12]`: exploration (task "Explore", 2.3). It lets the user explore how the whole stock in house could cover each group, including a worst case where all of it is needed. It is not clinical advice. The view should say so, and also say that what it shows could feed into decisions.

**Compatibility rules** (standard ABO/RhD rules for red cells). The team stated O-, O+ and A-; the rest is filled in by an AI from the standard rules `[ASSUMPTION, to be checked by the team]`:

| Donor | Can give to |
|---|---|
| O- | everyone (O-, O+, A-, A+, B-, B+, AB-, AB+) |
| O+ | O+, A+, B+, AB+ |
| A- | A-, A+, AB-, AB+ |
| A+ | A+, AB+ |
| B- | B-, B+, AB-, AB+ |
| B+ | B+, AB+ |
| AB- | AB-, AB+ |
| AB+ | AB+ only |

Read the other way (who a recipient can receive from): O- receives from 1 type, AB+ from all 8.

**The chart** `[PROPOSAL]`:

- One chart per recipient group, chosen with the existing blood-type checkboxes. x = time (shared axis, V2), y = units, starting at 0 (V1).
- Each layer is the stock of one compatible donor type.
- **Layer order** `[TEAM, 2026-11-12]`: the most stable blood types at the bottom, the spikiest at the top. Then sudden spikes only move the top edge and do not shake the layers above them, which would be misleading.
  - Working definition of "stable" `[PROPOSAL]` (see open question 10): spread of the day-to-day change in stock compared with the mean stock (coefficient of variation of the daily change). Low = stable = lower in the stack.
  - The order is computed once over all the data and kept fixed `[PROPOSAL]`, so layers do not jump when the user moves the time window.
- Desired stock of the recipient's own type as the dashed line (V5).
- Layers are told apart by colour *and* by a direct label at the right end of each layer (V6).
- Forecast part (if shown) blurred, like the other views (V3).

**Two modes** `[PROPOSAL]`, to solve the double counting:

1. **Shared split** `[TEAM idea, 2026-11-12]` (was the default; since 2026-11-13 the page starts on mode 2, "All compatible added", to be less confusing `[TEAM]`). Every unit is counted once. Stock that several groups can use is split between them so that it is spread out as fairly as possible for a worst case where all the blood in house is needed. The eight charts then add up to the real total stock.
   - Proposed rule for "spread fairly" `[PROPOSAL]`, "water filling": for each day, lift all groups together (in % of their desired stock) until one group cannot go higher because its compatible donors are used up. Fix that group, keep lifting the others with the stock that is left, and so on until all stock is used. Each unit goes to one compatible group only. Result: as even as the rules allow, and the lowest group is as high as possible. (The first version only lifted the lowest group and sent leftovers home, which left e.g. O+ at 134 % while AB+ sat at 81 %. Changed 2026-11-12 after Elias asked for an even spread.)
   - Each group's share is measured as % of its desired stock `[ASSUMPTION]`.
   - Simple to compute: 8 groups, so the check can try all 255 combinations of groups. No new library needed.
   - `[OPEN]` Is "lift the worst-off group" what the team means by best results? Alternatives: split in proportion to desired stock, or own type first and then share only the surplus.
2. **Everything that could cover it (double counted).** Each chart shows all compatible stock, so the same O- unit appears in all eight charts. It answers "if only this group needed blood, how much could cover it?". It must have a clear label: "shared stock: the same units appear under several groups. Do not add the charts up."

**Design risks** `[PROPOSAL]`:

- **The split is a model, not a fact.** The shared split is one possible way to divide stock, computed by the tool. Label it like that ("modelled split") so it is not read as how the stock is really used.
- **Stacked layers are hard to read.** Only the bottom layer sits on a common baseline. The upper layers are read from a moving baseline, which is weaker than V1 wants. The stable-at-the-bottom order helps. Exact numbers still come from the table.
- **Not clinical advice (rule 14).** The view is for exploration. It must not read as "give O- to this patient". In practice the own type is preferred and O- is kept for emergencies. A short note on the view says that it shows possibilities, not instructions, and that it could feed into decisions.
**Other ways to show compatibility: Claude's ideas, to revisit later** (none agreed) `[PROPOSAL]`:

1. **Compatibility matrix** (8 × 8, donor × recipient). A filled cell means "can give". The cell can be coloured by the donor's % of desired stock. A compact reference, good next to the radar.
2. **Compatibility cube / lattice.** The rules form a cube: O- at the bottom, AB+ at the top, an arrow from each type to the types it can give to (adding A, B or + moves you up). Each node shows % of desired stock. Shows at a glance that a low O- affects everyone.
3. **Small multiples of the stacked chart.** All eight recipient groups side by side with the same y axis. Easy to compare; uses more space.
4. **Linked highlight in the existing views.** Hover a blood type in the radar → its compatible donors (or recipients) light up in the radar and the detail windows. Cheap, reuses what exists.
5. **Own type vs. compatible stock, two lines.** Per recipient: one line for own-type stock and one for all compatible stock. Both on a common baseline (no stacking), so it is easier to read than the stack.

### 4.6 To do and ideas from Elias, 2026-11-12 (written down, not built)

**Changes to what exists** `[TEAM]`:

1. **Zoomed chart must show every date.** After dragging a range, the zoomed chart labels only some periods on the x axis, so you cannot tell exactly which area you selected. When zoomed, every period in the range gets its own label (every day / week / month). If there are too many to fit, `[OPEN]` how to handle it (for example tilt the labels, or show day number with the month once).
2. **Numbers card: values only.** The card for a dragged range has too much descriptive text. Show only the values: short labels ("Start → end", "Low", "High", "Avg % desired", "Below desired", "Used", "Donated", "Net") and the numbers. No explanation sentences. The help text ("Selected on that chart only…", "~ = estimated") moves to a tooltip or a single "?" icon `[PROPOSAL]`.

**New ideas for "Explore"** (task 2.3, "later but very necessary") `[IDEA]`:

3. **Radial line chart to compare periods.** Time goes around the circle (one turn = one year, or one month, or one week), and each period is its own line: for example one line per year with the months around the circle, or one line per week with the weekdays around. Lines that overlap show a repeating pattern; lines that split show a difference. Use it for stock, usage, donations and cancellations.
   - Design risks `[PROPOSAL]`: values far out on the circle look bigger than they are (area grows faster than radius), and exact values are hard to read. Start the radius at 0 (V1) and keep the numbers table next to it. Alternative to try alongside: the same lines on an ordinary straight time axis ("seasonal overlay"), which is easier to read exactly.
   - Few lines: the data has three years, so at most three lines per "one turn = one year" chart.
   - **Built** `[TEAM, 2026-11-13]` (branch `explore-cycles`), modelled on Ed Hawkins' climate spiral: circular line charts only; the lines are the data (one per year for month / season, one per week with raw daily values for weekday), running on into each other as a spiral, colour light → dark by time. The typical day (median + middle 50 %) is an optional overlay ("Show typical"). Click a chart to enlarge it; enlarged, click a position to pin a table with every line's value there. Hover highlights the line nearest the pointer and shows its value at the mouse, like the other pages.
   - **Blood-type order** `[TEAM, 2026-11-13]` for charts, the Numbers table and the menus (all pages): by group O, A, B, AB, with Rh− before Rh+ in each group: O−, O+, A−, A+, B−, B+, AB−, AB+. (Replaces an earlier "all Rh− first" order from the same day.) The radar keeps its fixed axis order (9.6).
   - **Header** `[TEAM, 2026-11-13]`: identical on every page so nothing jumps when switching: left = title over the "Stock & blood types" menu and Reset view (Explore adds "Show typical" and "Season" buttons there); centre (always in the middle) = View over Period; right = data date and the page's own switch. In Explore, Period picks the circle: Day = weekdays (one line per week), Week = the 52 weeks of the year (one line per year), Month = the 12 months (one line per year), Season = the four seasons (a fourth Period button, only on Explore).
   - **Time window in Explore** `[TEAM, 2026-11-13]`: the same two-knob slider as on the other pages sits above the circles, so the user can pick years or any period; only days inside the window are used. **One time window for all pages** `[TEAM, 2026-11-13]`: it stays when switching between Per blood type, Compatibility and Explore.
   - **Linked zoom** `[TEAM, 2026-11-13]`: zooming was first done chart by chart (manually: drag on one chart and only that chart zoomed, see section 6). Changed so that dragging a range, or clicking one period, on any chart zooms **all** charts on the page (bookings, every blood type / recipient group) to the same range. The Numbers card shows the values of the chart you selected on. There is **one** "← Back" button (a Back on every chart looked odd), pinned just under the sticky time-window bar so it stays in reach while scrolling; it returns all charts to the time window.
   - **Bookings hover on days without rows** `[TEAM, 2026-11-13]`: shows the date with Booked 0 / Cancelled 0 ("no bookings that day"), like the blood-type charts, instead of "no data" (days without rows = no bookings, 3.1 assumption). Future days without demo bookings say "No demo bookings".
   - **To do: performance with all years at day level** `[TEAM, 2026-11-13, noted, not fixed]`: with the time window on all years and Period = Day, the app lags a lot (on the other pages: ~1,100 days × 8 charts of bars and lines; in Explore: ~150 week lines per circle, three circles, each redrawn on every hover). Needs some kind of optimisation. Ideas to look into `[PROPOSAL]`: draw fewer marks when zoomed out (e.g. switch to weeks automatically above a number of days, or simplify the bars to an area), avoid redrawing everything on hover (memoise the chart drawing, keep the hover highlight on its own layer), or draw the dense parts on a canvas instead of SVG.
   - **To revisit: adding / removing types in Explore** `[TEAM, 2026-11-13, noted, not changed]`: it does not really make sense that the circular charts let you add and remove blood types (menu checkboxes, double-click in the overview), because the chosen types are summed into one line. Something to rethink later, e.g. one type at a time or all types together.
   - **Unchecked types in Compatibility** `[TEAM, 2026-11-13]`: a blood type unchecked in the menu is left out as a donor layer in every chart, in both modes; in "Spread evenly" the shared stock is spread over the checked groups only. Each chart header names the compatible types that are not shown.
   - **Explore week lines** `[TEAM, 2026-11-13]` (Period = Day): coloured by the year they start in (legend 2023–2026) instead of a continuous gradient, which was unreadable with ~150 lines.
   - **Year colours in Explore** `[TEAM, 2026-11-13]`: one distinct hue per year instead of shades of blue (impossible to tell apart): 2023 green, 2024 sky blue, 2025 raspberry, 2026 dark blue (raspberry replaced a violet that looked like the blues). Checked with the dataviz palette validator together with the orange "typical" line (all pairs pass colour-blind and normal-vision separation, light and dark). Years also carry direct labels, a legend and the Numbers table (V6).
   - **Explore Numbers card** `[TEAM, 2026-11-13]`: shows the values of the circle position you hover or click (every year / week at that point, newest first, with typical and "vs typical" when Show typical is on), instead of the per-day table of the other pages. The values stay after the pointer leaves; they clear when the data shown changes.
   - **Compatibility switch** `[TEAM, 2026-11-13]`: "Compatible stock" (Spread evenly / All compatible added) is a dropdown right after Reset view, with a short explanation per option.
   - **Left column** `[TEAM, 2026-11-13]` (overview + Numbers): fits the screen under the header and scrolls on its own, so the end of the Numbers table is reachable without scrolling the whole page.
   - **Reset view** `[TEAM, 2026-11-13]` only sets the blood types back to all; the time window, period and other settings stay as they are.
   - **Default blood-type selection: all types** `[TEAM, 2026-11-13]`. (The first view started with only the types below desired on the latest day; that was an AI choice, not a team decision. Types below desired stay marked in the overview.)
   - Typical overlay `[TEAM, 2026-11-13]`: the middle-50 % band is drawn on top of the data lines with orange edges, and the data lines step back while it is on, so the spread stays visible with ~150 week lines.
   - `[TEAM, 2026-11-13]`: chart rows and the Numbers table follow that order too. In Explore, the header has the same "Stock & blood types" menu as the other pages, with a separate "Show typical" toggle button beside it; the typical overlay (median line + middle-50 % band) is orange, the colour-blind-safe partner of the blue data lines. The charts add up the selected types. The overview radar: click a type = only that type (click again = all types), double-click = add / remove. The Explore intro card was removed. With "Show typical" on, hovering the typical line shows its median and usual spread (± half the middle 50 %, also in %), and hovering a week / year shows how far it is from typical ("vs typical", units and %). The compatibility view no longer shows the bookings chart (bookings have no blood type).
4. **Seasons (winter, spring, summer, autumn) as a variable.** Group the data by season to see if cancellations, no-shows, usage or donations follow a seasonal pattern. Could be a filter or colour in the radial chart, or a small chart per season.
   - `[OPEN]` Which season definition: meteorological (Dec–Feb = winter, Mar–May = spring, Jun–Aug = summer, Sep–Nov = autumn) is the simple choice `[PROPOSAL]`.
   - `[OPEN]` Other calendar variables to consider: holidays (Christmas, Easter, summer holiday), weekday.
   - Honesty note `[PROPOSAL]`: three years = only three of each season, so a "pattern" can be chance. Show it as something to look into, not as a result. Cancellations come from `Booking.csv` (all blood types together, status meanings still unconfirmed, 3.1), and its data starts in 2024, so only two to three of each season there.
   - **Seasons are in** `[TEAM, 2026-11-13]`: a selectable option in the cycle exploration, even though the evidence per season is weak (n = 3). The weakness is shown, not used as a reason to leave it out.
   - **Season definition for now** `[TEAM, 2026-11-13]`: meteorological (Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn). To add later: holidays (Christmas, Easter, summer holiday) as their own periods.
   - **Cycle check** `[checked, 2026-11-13]` (`Backend/cycle_check.py`, all types together): the weekday pattern is strong for usage (explains 67 % of day-to-day variance) and clear for donations (28 %). Month/season patterns are weak but partly repeat between years for donations and the cancelled count (year-to-year agreement 0.6–0.8). The cancelled *share* shows almost no weekday or month pattern. Small types (AB±, B-) show almost no pattern, mostly noise.
   - **Variables** `[TEAM, 2026-11-13]`: all of them (stock, usage, donations, cancellations), split over two to three charts side by side, not all in one chart. Grouping `[PROPOSAL]`: (1) stock, per blood type; (2) usage + donations, per blood type (same units, like the DMI window); (3) cancellations, all blood types together (from `Booking.csv`, from 2024).

**More changes, 2026-11-12** `[TEAM]` (written down, not built):

5. **Average stock line.** Each blood type's chart gets a line at its average stock, so you can see whether the stock is above or below its usual level (this was already an idea in 4.1b: "add a medium/average line").
   - Style `[PROPOSAL]`: must not look like the desired line, which is the only dashed line (V5), and not be blurred (blur = forecast). For example a thin solid line in a muted colour with a direct label "avg 153".
   - `[OPEN]` Average over what: the visible time window (changes when you move the slider or zoom) or all recorded data (fixed)?
6. **Pop-up with exact numbers on hover.** Hovering a period shows a small pop-up (tooltip) next to the pointer with the exact values for that period (stock, % of desired, used, donated; bookings: booked, cancelled; compatibility: each layer and the total). It replaces or adds to the readout line in the chart header `[PROPOSAL]`. Forecast values in the pop-up keep their range (lo–hi), never one exact number (V4).
7. **Click one period ("cell") to zoom in on it.** Besides dragging a range, a single click on a period zooms that chart to just that period. At week or month view this means showing the days inside it (drill-down) `[PROPOSAL]`.
   - Conflict with today: a single click currently clears the zoom. The way back must then be the "Show full window" button (and maybe the Esc key) `[PROPOSAL]`.
   - `[OPEN]` At day view, a single day is one bar: what should clicking a day show (zoom to the surrounding week, or only highlight it)?

**More changes, 2026-11-13** `[TEAM]` (written down, not built):

8. **Colour-blind safe colours in the area chart.** The stacked area chart in the compatibility view (4.5) must use a colour-blind safe palette: layers must stay distinguishable with the common types of colour blindness (red-green especially). Follows V6 (never colour alone) and the team palette item in 9.3.
   - `[PROPOSAL]`: check the palette with a colour-blindness simulator; give neighbouring layers clearly different lightness, not only different hue; keep the direct labels on the layers so colour is never the only key.
9. **Numbers card: remove the summary text.** The whole summary block on the Numbers card is removed: the help line ("Selected on that chart only. Click the chart or 'Show full window' to go back. ~ = includes an estimated '<5' value.") and the summary values (stock start → end, lowest, highest, average, below desired, used · donated). The table already gives this information. Only the table stays. (Goes further than 4.6.2.)
10. **"Go back" arrow instead of click-to-zoom-out.** Today, after zooming in, a single click on the chart zooms out again, which happens by accident. Instead, a "go back" arrow (←) pops up on the chart while it is zoomed; clicking it returns to the full window. A click on the chart no longer zooms out. (This also frees the single click for 4.6.7.)
11. **Numbers follow the mouse (like DMI / weather apps).** When hovering the bookings chart, the usage / donations bars and the stock line chart, the exact numbers for the hovered period are shown right at the pointer, the way DMI and other weather apps show the value under your finger or mouse. (Makes 4.6.6 concrete: the pop-up sits at the pointer and moves with it.)
12. **Cancellations on top of booked, not beside it.** The bookings chart no longer shows booked and cancelled as two bars side by side. Instead there is one bar per period: its full height shows how many were booked, and the cancelled part is marked on top of it as removed (for example a hatched or faded top segment), labelled with both the number and the percentage (for example "−12 (8 %)"). The solid part that remains is what was not cancelled.
   - `[OPEN]` Depends on open question 3: if "booket" already excludes cancellations, the full bar must be booked + cancelled, and the solid part is "booket".

**More changes, 2026-11-16** `[TEAM]` (4.6.15–4.6.20 and 4.6.22–4.6.25 built on main the same day; 4.6.13, 4.6.14 and 4.6.21 not built):

13. **All 8 blood-type colours colour-blind safe, everywhere.** Not only the compatibility area chart (4.6.8): the 8 blood-type colours must be colour-blind safe on every page where they appear. The compatibility view matters most, because there the colours touch as stacked layers. Today this is not met: with the 8 placeholder colours the best order still fails one pair for red-green colour blindness (4.6 decisions, O- texture as a workaround).
14. **Explore: the colours do not add insight.** The year / week colours on the circular charts in Explore look off and do not tell the user anything extra. Mainly because there are few data points (three years, so few lines per circle), but also because of the visualization itself. To rethink how colour is used in Explore (or whether it is needed), not just swap hues. `[OPEN]` what should replace it.
15. **Team palette for the blood types.** Replace the placeholder colours with the team palette in 5.1, on every page (charts, layers, menus, overview). Each type has a fixed colour; the + and − of a group share a hue, + dark and − light.
16. **Bookings: the cancelled part sits right on the booked bar.** In the stacked bookings bar (4.6.12) the cancelled segment must be connected to the solid booked part: no gap between them, so it reads as one bar.
17. **Y axis labelled on the left (Per blood type view).** The left y axis of the stock charts and the blood-type charts gets a label that says what it shows (for example "Stock (units)").
18. **Remove excess text everywhere.** Only the data should show. Keep labels very simple. (Goes further than 4.6.2 and 4.6.9, which were about the Numbers card only.)
19. **Blood types menu: blood types only.** The "Stock & blood types" dropdown holds only the blood types. The quarantine checkbox moves out of it and sits beside it as its own control.
20. **Blood types as a button row, not a dropdown.** The blood types are shown as a row of buttons, like Period (Day / Week / Month / Season), placed under the View / Period bar. (Together with 4.6.19, this replaces the dropdown.)
21. **Checkbox colours not blue.** The checkboxes should not be blue. `[OPEN]` which colour (TBA by the team).
22. **Average line in Compatibility.** The compatibility charts also get the average line, like the Per blood type charts (4.6.5).
23. **Explore: "Show typical" on from the start.** For now, Explore opens with the typical overlay switched on.
24. **Overview markers: triangles, orange and blue.** In "Overview: stock as % of desired", a value above desired is an upward-pointing triangle instead of a black dot. Below desired is orange and above desired is blue (orange / blue is a colour-blind safe pair; the shape also tells them apart, V6). `[OPEN]` the shape below desired (a downward triangle would match).
25. **Font: Segoe UI on all systems.** Use Segoe UI everywhere instead of the system font. Note `[ASSUMPTION]`: Segoe UI is installed on Windows only and its licence does not allow bundling it in a website, so on Mac / Linux the browser falls back to the next font in the list. Fine for now, since the users are mostly on PC (section 1).
26. **Blood types on the left, not in the centre** `[TEAM, 2026-11-16, built]`. The blood-type button row (4.6.20) sits in the left header column under the title, with Rh− / Rh+ / All and Quarantine beside it. The centre column keeps only View over Period.
27. **Selected buttons grey, not black** `[TEAM, 2026-11-16, built]`. The selected View, Period and blood-type buttons get a grey background with dark text.
28. **"Usage & donations: Bars | Lines" switch removed** `[TEAM, 2026-11-16, built]`. Usage and donations are always shown as bars.

**Additions, 2026-11-16 (second round)** `[TEAM]` (all built on main the same day):

29. **Forecast in Compatibility.** Each recipient chart shows the demo forecast of its total (blurred band + line, V3). The per-type forecast (mid, lo, hi) is divided with the same rule as the recorded stock and summed per group. Every type at its lo (or hi) at once makes the range wider than a true range of the sum: fine for the demo.
30. **Bookings: no glitchy blur.** The future demo bars are blurred as one group (blurring each thin bar on its own cut the blur into odd strips). Expected cancellations fade out above the demo bar.
31. **Booking statuses one by one.** Rebooked (Ombooket), cancelled (Aflyst), cancelled late (Sent aflyst) and no-show (Udeblevet) are each a segment, stacked right on top of the booked bar, not merged into "cancelled". They sit above "booket" because "booket" seems to exclude them already (3.1, open question 3). The per-bar "−n (p %)" labels are gone; the numbers are in the pop-up and the readout. Colours: booked grey, statuses one orange scale light → dark (CVD ΔE ≥ 17 between touching segments).
    - `[TEAM, 2026-11-18]` The bottom segment ("booket") is labelled **attended** (the client: still booked after the day = the donor came, 1.3 in docs/FORECASTS.md). "Booket" excludes the statuses, so the whole bar = all bookings made for that day, split by what happened to them; nothing is counted twice. The future bars are labelled **forecast**, not "demo" (still synthetic, 5 in docs/FORECASTS.md).
32. **"Wrong numbers" (50 above the 50 line).** The numbers were right: A- donations in the week of 5 Jan 2026 were 50, drawn on the bar scale (right axis) but read against the stock gridlines (left axis). A split into two separate parts was tried and undone the same day: stock and bars must stay overlaid in one plot `[TEAM, 2026-11-16]`. The gridlines belong to the stock (left) axis; the right (bar) axis has no gridlines. `[OPEN]` how to prevent reading a bar against the stock gridlines.
33. **Right axis.** No tick marks (they read as minus signs), four values instead of two, with its own gridlines in the bar part.
34. **Bar colours (Per blood type) not blood-type colours.** Used = purple `#6a3d9a`, donated = teal `#239486` (CVD ΔE ≥ 46).
35. **Header.** Left: bigger title, blood types + Rh−/Rh+/All + Quarantine on one line. Reset view (and Show typical / Compatible stock on their pages) on the left under the blood types (moved from the centre, `[TEAM, 2026-11-16]`). Right: data date, View, Period, on every page.
36. **No explanation card in Compatibility.** (It also held "Exploration only, not clinical advice", see 4.5.)
37. **Time window compact.** No title row; the quick buttons are stacked on the right; smaller knobs.
38. **Overview markers.** Above desired = blue ▲ ("above desired"), below = orange ▼, exactly at desired (rounded 100 %) = black dot. No ▼ in the labels. Side padding so the left / right labels are not cut off.
39. **Desired and average labels on the same side** (left, above their lines; when the lines are close, the lower label goes under its line).
40. **Demo text removed** from the header badge and from the forecast (legend, chart, pop-ups). The bookings legend still says "demo" for future bookings.
41. **One blood-type order everywhere: O-, O+, A-, A+, B-, B+, AB-, AB+.** Charts, menus, tables, the overview radar (O- at the top, clockwise) and the compatibility layers (bottom → top). This replaces the stability order of 4.5 for the layers. Colour check for this order: closest touching pair B+ / AB- (deuteranopia, ΔE 15), above the target 8.
42. **Numbers box as a dropdown** `[TEAM, 2026-11-16, built]`. The Numbers box in the left column is a dropdown, closed at the start, so the overview does not scroll; when open, the whole left column (overview + numbers) scrolls together, so the numbers can use the full height `[TEAM, 2026-11-16]`.
43. **Dragging marks a range, it does not zoom** `[TEAM, 2026-11-16, built]`. A drag on any chart marks the range on every chart, with its first and last day written at the two edges, and the Numbers card shows that range. Zooming happens only with the "Zoom in" button (next to "← Back" under the sticky bar); "×" clears the mark. A single click on a period still zooms to it (4.6.7). Changes the linked zoom of 2026-11-13, where a drag zoomed all charts at once.
44. **Pop-up at the pointer also while dragging** `[TEAM, 2026-11-16, built]`: the values under the mouse stay visible while marking a range.
46. **Preview on the quick buttons** `[TEAM, 2026-11-16, built]`: hovering Rh−, Rh+, All or Reset view lights up the blood-type buttons it would select and fades the others.
47. **Box with the values of a marked range** `[TEAM, 2026-11-16, built]`: a marked area gets a box floating to its right (left when there is no room) with its dates and values (per blood type: stock start → end, low · high, average, used, donated, net; bookings: totals per status; compatibility: total start → end, low · high, average). "Zoom in" and "×" (clear) are on this box; the dates are only in the box, not above the area. Replaces the Zoom in / × under the sticky bar and the edge dates of 4.6.43.
48. **Forecast accuracy shown in the app** `[TEAM, 2026-11-16, built]`. `demo_data.py` runs the backtest (4.6.45) and writes the measured accuracy per blood type and per days ahead into `demo-data.json` (`forecastAccuracy`). The forecast pop-up shows, for that day: the typical error (± units and % of desired), how often the real value was inside the range in past tests, and whether the forecast beat "no change". The legend shows the typical error 1 day and 14 days ahead (as % of desired, averaged over the types). The Compatibility forecast has no backtest of its own yet.
49. **A click marks one period, it does not zoom** `[TEAM, 2026-11-16, built]`. A click on a period marks just that day / week / month, with the same box as a drag (values, "Zoom in", "×"). "Zoom in" on one marked week or month opens its days (the drill-down of 4.6.7). Replaces the click-to-zoom of 4.6.7. Also fixed: the "Zoom in" / "×" buttons on the box were not shown (they were not passed on to the charts).
45. **Forecast backtest** `[TEAM, 2026-11-16]` (`Backend/forecast_backtest.py`, tests in `Backend/tests/test_forecast_backtest.py`). Known data is cut at 342 past dates (every 3 days, so all weekdays), the forecast is made from the data before the cut only, and its 1–14-day predictions are compared with the recorded stock. Result `[checked, 2026-11-16]`, all types:
   - Error grows with the horizon: about 4 % of desired stock 1 day ahead, 14 % at 7 days, 22 % at 14 days.
   - Against "stock stays as today": better for 1–4 days ahead (up to 11 % smaller error), worse from 5 days (up to 15 % larger error at 14 days); overall 6 % worse.
   - Against "same weekday last week": better overall (6 %), mostly in the first days.
   - The lo–hi band holds the real value 85 % of the time (meant as about 80 %): a bit wide, but honest.
   - Slight upward bias (forecast on average 1–2 units too high).
   - So the baseline is only useful a few days ahead; beyond about 5 days it is no better than assuming no change. `[OPEN]` whether to shorten the horizon or improve the model (SPEC 7).
50. **Quarterly waves in the O stock** `[TEAM idea, 2026-11-17]`. Elias noticed that the O- and O+ stock goes up and down in waves a few months apart. Question: does it follow the quarters of the year? Worth looking into in Explore.
   - **Check** `[checked, 2026-11-17]` (weekly data Oct 2023 – Sep 2026, trend removed; summary numbers only):
     - The waves are about **13 weeks apart** (one quarter). The strongest repeat in the stock (spectrum) is at 13 weeks for O-, A- and all types together. Gaps between O- stock peaks: 9–17 weeks, median about 12.5.
     - **Inside a quarter the stock is U-shaped**: high in the first and last weeks, lowest around week 7. O-: about +11 % (vs its own quarter average) in week 1, −11 % in week 7, +9 % in week 13. O+ and all types show the same shape, weaker (about ±5–7 %).
     - The rise at the end of a quarter comes from **donations**: in weeks 12–13 there are about 20–25 % more donations per day than mid-quarter (all types). Usage stays about flat.
     - **Calendar quarter or holidays? Cannot be told apart yet.** The peaks are a median of about 7 days from a quarter end and about 7 days from a holiday (Easter, start of summer holiday, autumn holiday week 42, Christmas); random dates are about 23 days from a holiday. Quarter ends and holidays fall close together, and three years is too few to separate them. One hint for holidays: the spring peak follows Easter (O-: 24 Mar 2024, 20 Apr 2025, 29 Mar 2026; Easter was 31 Mar, 20 Apr, 5 Apr), not the fixed 31 March.
     - Another possible cause `[ASSUMPTION]`: a donor can give red blood cells only every 3 months, so a big donation push could come back as a wave about 13 weeks later. The weekly donations repeat only weakly at 13 weeks (correlation about 0.1), so this is not shown by the data.
     - Weak overall: the position in the quarter explains only 4–6 % of the weekly stock variation, and quarters agree only partly with each other (mean correlation 0.35 for O-, 0.13 for O+). Show it as something to look into, not as a result (like the seasons, 4.6.4).
   - **Test** `[PROPOSAL, built on branch explore-quarter, 2026-11-17]`: a "Quarter" button in Explore next to "Season". The circle is the 13 weeks of a quarter (week 1 starts on 1 Jan / Apr / Jul / Oct), one line per quarter (Q1 2024, Q2 2024, …), coloured by year, running on into each other as a spiral. Typical overlay and Numbers card work as for the other circles.
   - `[OPEN]` Ask the client: do they plan donation campaigns per quarter or before holidays? That would explain the waves, and the "weather report" could then show where in the wave they are.
   - `[OPEN]` Ideas not built: holidays as their own periods (already noted in 4.6.4 / open question 13); stock shown relative to its own quarter's average, so the slow drift between quarters does not hide the shape.
51. **Bookings per blood type** `[TEAM, 2026-11-17, built]`. New raw file `Bookingdata med blodtype.csv` (same statuses, plus a blood-type column; type "Ukendt" = unknown, which includes all free slots, is left out). Checked: per-type "booket" follows per-type donations closely (correlation 0.93–0.97). The bookings chart and the Explore cancellation circle now follow the selected blood types. All types selected = `Booking.csv` totals (exact, incl. unknown type); otherwise the selected types' rows are summed (many per-type cells are "<5", estimated, marked ~). The demo future bookings have no type and are scaled by the selected types' share of booked donors (last 8 weeks).
52. **"Usually below" in the overview (Option B)** `[TEAM, 2026-11-17, built]`, from `docs/sketches/overview-sketches.html`. A type whose stock was below desired on at least 90 % of the days in the last 12 months gets a hollow ▼ when it is below desired; the % text is then not orange. (The "usually below" text under the label was removed on 2026-11-17 [TEAM]; the legend explains the hollow ▼.) Legend entry only when it applies. Per-type pages and Explore; not in the Compatibility overview (its values are recipient groups). Today: O-, B-, B+, AB-, AB+.
53. **Compatibility forecast as blurred stacked layers** `[TEAM, 2026-11-17, built]`. The forecast is split by donor type with the same rule as the recorded stock and drawn as the same stacked layers, blurred as one group like the future booking bars; the range of the total stays as a soft band behind it (V4). Legend: "forecast".
54. **Future need dropdown** `[TEAM, 2026-11-17, built, sketch numbers]`. A second dropdown under Numbers (closed at the start): per blood type a bar from stock now to the projected stock on the last day whose bookings are complete (the last day with a no-show, now 9 Nov 2026), with the desired mark, and the signal text under the bar (more donors needed / heading down / fine / steady, below desired as usual). (A chart of booked donors per week against a year earlier was removed on 2026-11-17: hard to read, and the low later weeks only meant "not booked yet".) Projection (`demo_data.future_need`): real bookings per type × donations-per-booking, minus usage per weekday, plus the usual unexplained daily change (all from the last 8 weeks). Backtested 2026-11-17 (`Backend/future_need_backtest.py`, results in `docs/FORECASTS.md` section 6): at 40 days worse than "no change" and a "down" signal is right about half the time; best at 14 days `[OPEN]` shorten the horizon; the client suggests free slots ("ledig") as the booking signal (3.1).
55. **Used and donated in the forecast** `[TEAM, 2026-11-17, built]`. The per-type charts now show used and donated for the forecast days too, as the same grouped bars blurred as one group (like the future booking bars). Used = the median per weekday over the last 8 weeks (band 10th–90th percentile). Donated = the real bookings for that day and type × donations per booking over the last 8 weeks (band from the 10th–90th percentile of that daily ratio); no bookings = no donations. In the week / month of the data date the forecast rest is stacked on the recorded bar. Pop-up and range box show them as ranges (V4). `[OPEN]` The stock forecast line is still the separate baseline (4.6.45) and does not use these bars, so the two can disagree.
56. **Stock forecast learns from earlier years** `[TEAM, 2026-11-17, built]`. Replaces the 8-week baseline (4.6.45). For each coming day: the % change in stock on the same weekday within ± 4 weeks of that date, in every earlier year, averaged (as log changes, so it doesn't creep upwards), applied from today's stock; band from the spread of those changes. Usage ahead (4.6.55) now blends the last 8 weeks with the same time of year in earlier years. Backtest (`forecast_backtest.py`, 35,000 forecasts): average error 9.5 % of desired vs 10.5 % for the old forecast and 10.1 % for "no change"; band holds the real value 79 % of the time (meant as 80 %). The exact same calendar date was tested too and was worse (13.2 %): the weekday shifts each year. Details: `docs/FORECASTS.md` section 2.

**Decisions and build, 2026-11-13** `[TEAM]` (branch `spec-4-6-tweaks`, items 4.6.1, 4.6.2/9, 4.6.5–4.6.12; not 4.6.3/4.6.4):

- Average line (4.6.5, open question 14): average over **the recorded days in the shown time window** (the chart's own zoom when zoomed); forecast days are not included. (Changed later on 2026-11-13; it was first "all recorded data, fixed".)
- Click at day view (4.6.7, open question 15): zooms in to **that one day**. At week / month view a click zooms to that period and shows its days.
- Zoomed axis (4.6.1, open question 12): one label per period; when they would overlap, only every 2nd, 3rd… is labelled so the axis is not crowded.
- Colour-blind check (4.6.8): (superseded 2026-11-16 by the team palette, 5.1: no texture needed any more) with the 8 placeholder colours no order of colours keeps every touching layer pair apart for red-green colour blindness (best worst pair ΔE 6.9, target 8). All weak pairs involve O- (touches 6 layers), so the O- layer also gets a diagonal texture. To check again when the team palette arrives.
- Bookings (4.6.12): 12 recorded days have more cancelled than booked (supports open question 3); the hatched part is capped at the bar height, the label shows the real number.

### 4.7 TA session feedback (HJ) `[FEEDBACK, written down 2026-11-23]`

Feedback from the TA (HJ). Written down only; nothing is changed unless marked "to fix" below.

1. **Radar overview.**
   - Confusion between "below desired" (filled ▼) and "usually below" (hollow ▼, 4.6.52).
   - Not really preattentive for HJ: he had to study the legend and parse the chart to understand it. "It's not the automobile for the mind yet."
   - Suggestion: maybe a standard deviation (spread) around the usual level, instead of only the markers.
2. **Line chart (Explore, week rhythm).**
   - Question: is exploration a task the client actually wants to perform? (See task "Explore", 2.3.)
   - A concrete use the client has: seeing whether they can remove an 8 o'clock slot because no one books there.
3. **Two charts in one (the DMI-style window, 4.1 / 9.2).** HJ doesn't think it's necessary to have two charts (and two legends) in one, like the DMI window. They could be two separate charts on top of each other, so we don't need two y-axes, which look confusing. **To fix next** `[TEAM, 2026-11-23]`: split each per-type window into two charts in the same box (stock on top, used / donated below), one y-axis each, same time axis. Note: this goes against 4.6.32 (`[TEAM, 2026-11-16]`: "stock and bars must stay overlaid in one plot"); the TA feedback reopens it. Sketch: `docs/sketches/split-chart-sketches.html`.
   - **Built: option A3** `[TEAM, 2026-11-23, built on main]`. Each per-type box holds two charts, each on its own faint grey panel with plain card between them: "Stock (units)" on top (stock, desired, average, forecast), "Used · donated (units per day / week / month)" below (grouped bars, forecast bars blurred). Each has a bold title inside its panel and its own left y-axis with gridlines; the right axis is gone. One time axis with the dates once at the bottom, and one shared hover / mark / zoom / pop-up across both parts. The recorded | forecast divider is broken in the gap between the panels. Replaces the overlaid window of 4.1 / 4.6.32 / 9.2.
4. **Bookings.** Reconsider the stacked bar chart with "no-shows" and "booked" (4.6.12 / 4.6.16).
5. **Bookings view** `[TEAM, 2026-11-23, built on main]`. A new "Bookings" button under View (Per blood type, Compatibility, Bookings, Explore). It holds the bookings chart, moved here from Per blood type (that page now shows only the blood-type charts), and a heatmap "Booking slots: how full is each half hour?" from the time-slot file: weekdays Mon–Fri as columns, half hours as rows, colour = booked ÷ (booked + free), one hue light → dark, with the % in each cell; a dashed empty cell = no slots offered. Pale cells are the slots that are rarely booked (the client's 8 o'clock question, 4.7.2). It follows the time window, recorded days only (later days are not filled in yet); hover shows booked / free / cancelled per day and on how many of those weekdays the slot was offered. All blood types (the file has no blood type). Explore stays in the app for now but is not shown to the client `[TEAM, 2026-11-23]`.

### 4.8 What question each view and table answers `[PROPOSAL, 2026-11-23, to check with the team]`

One main question per part of the app, so each part has a clear job (see the tasks in 2.3). Written from the app as it is on main on 2026-11-23.

**Left column (on every page)**

| Part | Question it answers | Task (2.3) |
|---|---|---|
| Overview radar ("stock as % of desired") | Which blood types are below desired right now (or in the hovered period), and is that unusual for them? Markers: ▼ below / ▲ above desired, hollow ▼ = usually below; blue band = the type's usual range. | Present |
| Numbers dropdown, nothing marked (`DataTable`) | What are the exact stock, desired, used and donated numbers per blood type, and the bookings, for the hovered or latest period? | Present (exact values the charts only show visually) |
| Numbers dropdown, range marked (`SelectionNumbers`) | What happened in the range I marked on one chart: stock start → end, % of desired, used / donated (or, on the compatibility and bookings charts, covered stock and cancellations), period by period? | Present / Explain |
| "In 2 weeks: do we need more donors?" (`FutureNeed`) | For each blood type: if things go as forecast, where will the stock be in 14 days compared with desired and its usual level, and do we need to call in more donors? | Present (the core "weather report" question, section 1) |

**Per blood type**

| Part | Question it answers | Task (2.3) |
|---|---|---|
| "Stock (units)" chart, one per type | How has this type's stock moved compared with desired and its average, and where is it heading in the next 14 days (forecast with its uncertainty band)? | Present / Explain (uncertainty) |
| "Used · donated" chart, one per type | How much of this type was used and donated in each period, and how much is expected in the next days? Why did the stock line above go up or down? | Present / Explain |

**Compatibility**

| Part | Question it answers | Task (2.3) |
|---|---|---|
| Overview radar (compatibility mode) | For each recipient group: how much of the stock in house could cover it, as % of desired ("spread evenly" or "all compatible added")? | Explore |
| Recipient charts, one per group (stacked layers) | Which donor types make up the stock that could cover this group, how has that changed, and where is it heading? | Explore (4.5: exploration, not clinical advice) |

**Bookings** (4.7.5)

| Part | Question it answers | Task (2.3) |
|---|---|---|
| Bookings chart | How many donors were booked per day / week / month, how many cancelled, rebooked or did not show up, and how many are booked ahead? | Present / Explain (uncertainty from cancellations) |
| Booking slots heatmap (time of day × weekday) | Which time slots are rarely booked or often left free, so they could be moved or removed (the client's "8 o'clock slot" question, 4.7.2)? Being reworked in the sketches `docs/sketches/slot-heatmap-sketches.html` and `slot-heatmap-v1-colours.html`: V1a answers "how many donors are booked in each slot?", V1b "how many places are left free in each slot?", normalised per 5-minute slot offered. | Explore / Present |

**Explore** (stays in the app, not shown to the client, 4.7.5)

| Part | Question it answers | Task (2.3) |
|---|---|---|
| Week rhythm, one line per week | Is there a weekly rhythm in stock, used, donated or cancelled (which weekdays are high or low), and is it the same from week to week? | Explore |
| Week rhythm, every week (heatmap) | Which weeks broke the usual weekly pattern? | Explore |
| Calendar (every day vs its 3-month average) | Which days or stretches were unusually high or low compared with the months around them (waves, holidays, gaps)? | Explore |
| Numbers dropdown (`ExploreNumbers`) | What are the exact values at the position I hover or pin on the Explore charts, and how do they compare with the typical value? | Present (exact values) |

`[OPEN]` HJ asked whether exploration is a task the client actually wants (4.7.2). If not, the Explore and Compatibility rows above have no client question yet and need one, or the views are dropped.

---

## 5. Visual rules (pending review, one by one)

- **V1.** `[CONFIRMED]` Quantities are shown by position on a shared axis, and count axes start at 0. Exception `[TEAM, 2026-11-13]`: line charts (including the circular line charts in Explore) may cut the axis and not start at 0; the cut value is labelled.
- **V2.** The stock, bookings and usage views share the same time axis and stay aligned.
- **V3.** Expected (future) values must look different from recorded (past) values, and a forecast is never shown as a solid, exact line.
- **V4.** Uncertainty from cancellations is always visible when future bookings are shown. Never show expected bookings as one exact number.
- **V5.** A dashed line means desired stock. Blur marks uncertainty or forecast. Do not reuse these for other things.
- **V6.** Never rely on colour alone (add pattern, label or icon). Do not use red vs green as the only distinction.
- **V7.** Colour palette is chosen by the team, kept in one theme file. Blood-type colours: see 5.1.
- **V8.** Do not add visual elements that the tasks in 2.3 do not need.
- **V9.** UI language is `[OPEN]` (Danish is likely for testing with users).

### 5.1 Blood-type colours `[TEAM, 2026-11-16]`

One hue per ABO group; + is the dark shade, − the light shade.

| Type | Hex | | Type | Hex |
|---|---|---|---|---|
| A+ | `#d4a017` (gold) | | A- | `#f5de8a` (light gold) |
| B+ | `#c2185b` (raspberry) | | B- | `#f48fb1` (pink) |
| AB+ | `#7d5338` (brown) | | AB- | `#af8c75` (light brown) |
| O+ | `#1f5fa8` (blue) | | O- | `#9cc3ea` (light blue) |

Colour-blind check `[checked, 2026-11-16]` (simulated deuteranopia, protanopia and tritanopia, CIELAB ΔE): every pair that touches in the compatibility stack order (4.5) stays clearly apart. The closest touching pair is O- / B- under protanopia (ΔE 18), well above the old target of 8, so the O- texture workaround (4.6 decisions) should no longer be needed. The closest pair overall is B+ / AB+ under deuteranopia (ΔE 11): they do not touch in the stack, but they can sit close together in other charts, so keep direct labels there (V6).
Note `[PROPOSAL]`: the light shades (A-, B-, O-) are too light for white text and for thin lines on a white background; put dark text on them and check the line contrast.

---

## 6. Interaction (work in progress)

- **Agreed** `[TEAM]`: switch time window (day / week / month); select blood types by checkboxes; highlight part of a graph to get exact numbers in a table; switch between bar and line views; click a blood type in the radar overview for its detail view.
- **General principles to respect** `[PROPOSAL]`: act on the chart where possible; immediate feedback; a way back to the default view; hovering a day in one panel highlights it in the others. ~~A dragged range stays on its own chart (zoom + numbers for that type) `[TEAM, 2026-11-12]`~~ → replaced by **linked zoom** `[TEAM, 2026-11-13]`: a range dragged (or a period clicked) on any chart zooms all charts on the page to that range; the Numbers card shows the chart it was selected on; "← Back" on any chart zooms all of them out (see 4.6).
- Anything else is not agreed.

---

## 7. Forecast and uncertainty (draft)

- Expected donations from bookings: bookings × (1 − cancellation rate) `[TEAM idea, to be verified]`. Note from 3.1: "booket" may already exclude cancellations (donations are about 96 % of booket), so this formula may need to change.
- Uncertainty for a specific day: how much real donations may differ from the expectation, based on the history of cancellations `[PROPOSAL]`.
- Models should be explainable. Start with simple baselines (same weekday last week, 7-day average). Use a more complex method only if it clearly does better on past data `[PROPOSAL]`.
- `Booking.csv` is available but its meaning is not confirmed (section 3.1). For the demo, use synthetic bookings and cancellations whose sizes are taken from `Booking.csv`, labelled as demo data.

---

## 8. Architecture

**Agreed** `[TEAM]`

- Frontend: TypeScript. Backend: Python.

**Proposals (AGREED)**

- Backend: FastAPI + pydantic, pandas, pytest.
- Frontend: React + Vite + D3 (SVG), Vitest. Vega-Lite as a quicker fallback for prototypes.
- Generate TypeScript types from the FastAPI OpenAPI schema so the two sides match.
- Data stays local. No external database.

**Data flow**

```
Backend/Raw data (CSV, committed, not shown in report/video)
  -> backend: load, tidy, forecast
  -> FastAPI JSON API
  -> frontend (TypeScript): charts and interaction
```

**Folder layout**

```
/backend   app/ (main, api, schemas, loaders, forecast), tests/
/frontend  src/ (api, components, state, theme), tests/
/data      synthetic/   (raw CSVs currently live in Backend/Raw data/, committed)
/docs      DECISIONS.md, AI_USE_LOG.md
/tools     make_synthetic.py (demo bookings and fake data, using Booking.csv as reference)
```

---

## 9. Planning

Everything in this section is a `[PROPOSAL]` drafted with an AI on 2026-11-11, to be edited and agreed by Elias. Owners are left empty on purpose: the team assigns them.

### 9.1 Iteration 1: peer and professor review

- **Deadline** `[TEAM]`: about one week, so around 2026-11-18. Exact date and format of the review: `[OPEN]`.
- **Why more than the first idea** `[TEAM]`: the initial plan was found too simple, so iteration 1 adds complexity. Inspiration `[TEAM]`: multiview with linked highlighting across windows (one interaction shows up in several views).
- **Goal of iteration 1** `[PROPOSAL]`: a clickable prototype that shows the full "weather report" idea end to end on real recorded data, with demo forecast and demo bookings clearly labelled, so reviewers can judge the *design*, not the model.

### 9.2 What exists now (layout test, 2026-11-11)

Branch: `ai-generated-first-view` (not on main) `[TEAM]`. Run: `python Backend/demo_data.py` then `npm run dev` in `frontend/` (see `frontend/README.md`).

- Radar overview (% of desired, ▼ for below desired). It follows the period you hover in any chart. Click a type (name or point) to jump to its weather report; double-click it to show / hide that type `[TEAM, 2026-11-12]`. Hidden types have a lighter, dashed label.
- Header checkbox "Include quarantine": the stock line, radar, table and demo forecast count free + quarantined stock instead of free only `[TEAM, 2026-11-12]`. Off by default.
- One DMI-style window per selected blood type: stock line + desired dashed line + blurred demo forecast, with grouped usage/donations bars in the lower band (own axis on the right). Bars or lines.
- Bookings chart for all types, at the top of the page `[TEAM]`: real history as grouped bars (booked | cancelled), then blurred demo bookings for future days.
- Linked interaction: hover a period → highlighted in every panel, the radar and the table.
- Drag on one chart → only that chart is highlighted and zooms in to the selected range; the Numbers card shows a summary for that blood type only (stock start → end, lowest / highest, average % of desired, periods below desired, used / donated / net, demo forecast at the end) plus its rows. Works the same on the bookings chart and the compatibility charts. Click the chart or "Show full window" to go back `[TEAM, 2026-11-12]`.
- Controls: day / week / month, a two-knob time-window slider (drag both ends to choose any range, e.g. 2023–2026 or 2024–2025; click a year label to show that year) `[TEAM]`, bars / lines, blood-type checkboxes, Rh+ / Rh− / All, reset.
- Data: `Backend/demo_data.py` writes `frontend/public/demo-data.json` (static file). FastAPI is not set up yet.

### 9.2a How to start the demo on your own PC

First time only (needs Python and Node.js installed):

```sh
# from the project folder
python -m venv .venv
.venv/Scripts/python.exe -m pip install pandas   # Windows; on Mac: .venv/bin/python
cd frontend
npm install
cd ..
```

Every time:

```sh
cd Backend
../.venv/Scripts/python.exe demo_data.py   # makes frontend/public/demo-data.json
cd ../frontend
npm run dev                                # leave this window open
```

Open http://localhost:5173 in the browser. Stop the server with Ctrl+C in that window. Run `demo_data.py` again when the raw data changes. To see another branch, run `git checkout <branch>` first, then the same steps.

### 9.3 Scope for iteration 1 `[PROPOSAL]`

| Priority | Item | Status |
|---|---|---|
| Must | Radar overview with click-through to detail | in layout test |
| Must | Stock line, desired dashed, forecast blurred (V3, V5) | in layout test (demo baseline) |
| Must | Bookings with visible cancellation uncertainty (V4) | in layout test (demo data) |
| Must | Linked highlighting across all views + numbers table | in layout test |
| Must | Clear "DEMO" labelling of forecast and bookings | changed `[TEAM, 2026-11-16]`: demo text removed from the forecast and the header (4.6.40); bookings legend still says demo |
| Must | Team decision: which stock number (free / +reserved), and meaning of day/week/month | `[OPEN]` |
| Should | Team palette (replace placeholders, colour-blind safe), colours in 5.1 (4.6.15) | built on main (compatibility layers + blood-type buttons) |
| Should | UI language decided (Danish or English) | `[OPEN]` |
| Should | Brushing a range also zooms the time axis (focus + context) | not started |
| Should | FastAPI backend instead of the static JSON file | not started |
| Should | Zoomed chart labels every date in the selected range (4.6.1) | not started |
| Should | Numbers card for a dragged range: values only, no description text (4.6.2) | not started |
| Should | Numbers card for a dragged range: remove the summary text, keep only the table (4.6.9) | not started |
| Should | Colour-blind safe colours in the compatibility area chart (4.6.8) | not started |
| Should | All 8 blood-type colours colour-blind safe on every page, compatibility first (4.6.13) | not started |
| Could | Rethink colour in Explore: the year / week colours add no insight (4.6.14) | not started |
| Should | Cancelled segment connected to the booked bar, no gap (4.6.16) | built on main, 2026-11-16 |
| Should | Y axis label on the left in Per blood type (4.6.17) | built on main, 2026-11-16 |
| Should | Remove excess text everywhere, very simple labels (4.6.18) | built on main, 2026-11-16 |
| Should | Blood types as a button row under View / Period, quarantine as its own control (4.6.19, 4.6.20) | built on main, 2026-11-16 |
| Should | Checkbox colour not blue (4.6.21) | waiting for colour `[OPEN]` |
| Should | Average line in Compatibility (4.6.22) | built on main, 2026-11-16 |
| Should | Explore opens with "Show typical" on (4.6.23) | built on main, 2026-11-16 |
| Should | Overview markers: triangles, orange below / blue above desired (4.6.24) | built on main, 2026-11-16 |
| Should | Segoe UI as the font (4.6.25) | built on main, 2026-11-16 |
| Should | "Go back" arrow when zoomed; a click on the chart no longer zooms out (4.6.10) | not started |
| Should | Numbers at the mouse pointer on bookings, usage and stock charts, like DMI (4.6.11) | not started |
| Should | Cancellations marked on top of the booked bar (number + %), not as a separate bar (4.6.12) | not started |
| Should | Average stock line per blood type (4.6.5) | not started |
| Should | Pop-up with exact numbers when hovering a period (4.6.6) | not started |
| Should | Click one period to zoom in on it / drill down (4.6.7) | not started |
| Could | Compare periods for "Explore": circular line chart (4.6.3) | first version on branch `explore-cycles`, for critique |
| Could | Seasons as a variable for cancellation / usage patterns (4.6.4), meteorological for now | first version on branch `explore-cycles`, for critique |
| Could | Quarterly waves in the O stock: "Quarter" circle in Explore (4.6.50) | test on branch `explore-quarter`, 2026-11-17 |
| Could | Holidays (Christmas, Easter, summer holiday) as their own periods (4.6.4) | to add later |
| Could | Warning area where forecast stock is below desired (4.2 idea) | not started |
| Could | Sudden-drop highlight (4.2, MAYBE) | not started |
| Could | Quarantine stock in or out of the stock line (checkbox) | in layout test |
| Not now | Real forecast model, per-type bookings | later |

### 9.4 Suggested week `[PROPOSAL]`

| Day | Focus |
|---|---|
| Wed 11 Nov | Team walks through the layout test. Decide the `[OPEN]` items in 9.3 (stock number, day/week/month meaning). Assign owners. |
| Thu 12 – Fri 13 | Build: polish the views each owner has. Palette and language. |
| Mon 16 | Feature freeze. Everyone tests the linked interactions. Check against the visual rules V1–V9. |
| Tue 17 | Prepare the review: a short demo script (2–3 tasks for reviewers) and the questions in 9.5. |
| ~Wed 18 | Review. Write down the feedback in `docs/DECISIONS.md`. |

### 9.5 Questions to ask reviewers `[PROPOSAL]`

1. From the overview, can you tell which blood types need attention, without reading numbers?
2. Can you tell the forecast apart from recorded data, and the desired line apart from the forecast? (4.4 risk)
3. Is the uncertainty of the bookings clear? Would you trust a single number more or less?
4. Does linked highlighting help you, or is it too much at once?
5. Is the radar useful as an overview, or would small multiples or a sorted bar chart work better? (4.1b design risk)

### 9.6 Risks `[PROPOSAL]`

- Reviewers may read the demo forecast and demo bookings as real. Keep the DEMO labels visible in every screenshot.
- The radar shape changes with the axis order. Agree on a fixed order (now O, A, B, AB; + then −).
- Raw numbers must not appear in the report or video (section 1). Screenshots of the prototype show real stock numbers: check before using them.

---

## 10. Rules for AI assistants and the MASTER prompt

Copy everything inside the block into the start of an AI session.

```text
You are helping a student team build an internal dashboard for Blodbanken
(a Danish blood bank). It works like a "weather report" for red-blood-cell
stock: it shows staff whether expected stock and bookings (with cancellation
uncertainty) suggest they may need more or fewer donations over the next
week/month, so they know whether to phone more donors. Stack: TypeScript
frontend, Python backend.

CONTEXT
- It does NOT explain why things happen and does NOT judge the staff's
  current method (Excel + an experienced nurse's estimate).
- Never claim the tool is faster or saves time. That needs evaluation data.
- Data (3 years), columns exactly as below. Blood type O is the letter O
  in the app; the raw files write it as zero ("0+", "0-"), so convert it
  at load time.
  usage:   DATO, TRANSFUSIONER (units used that day), DONOR_BLODTYPE
  stock:   DATO, BLODTYPE, ANTAL_FRIT_LAGER, ANTAL_KARANTAENE_LAGER,
  ANTAL_RESERVERET_LAGER
  desired: BLODTYPE, ANTAL, ØNSKET_LAGER (constant per blood type)
  production (meaning of ANTAL unknown): DATO, BLODTYPE, ANTAL
  donations: Dato, Blodtype, n_tapninger (donations on that date)
  bookings: Dato - bookingtid; Bookingstatus; Donor bookinger ProSang, antal
  (semicolon separated, date DD-MM-YYYY, all blood types together,
  one row per date and status; statuses include booket, ledig, Aflyst,
  Sent aflyst, Udeblevet, Ombooket. Includes future dates that are not
  fully booked yet. Whether "booket" already excludes cancellations is OPEN.
  Past days: show the real history (booked, cancelled) for all types
  together. Future days: made-up demo bookings sized from the file,
  labelled as demo. Status meanings are still being checked.)
  DATO is YYYYMMDD in the other files.
- Hidden counts "<5": replace with a random whole number 0-4 (seeded) and
  mark it as estimated. This rule may change.
- Agreed design: day/week/month window; line chart of stock; bar chart of
  bookings with a blurred uncertainty area for cancellations; bar chart of
  usage; desired stock as a dashed line; forecast as a blurred dashed line;
  checkboxes for blood type and +/-; a table that shows exact numbers for a
  highlighted part of a graph; switching between bar and line views; a radar
  chart overview where clicking a blood type opens its detail ("weather
  report") and double-clicking shows/hides it, with types below the
  recommended value marked. Stable stock is more important than hitting the
  recommended amount. Quarantine: a checkbox counts it in or out of the
  stock line (off by default). A highlight for sudden drops is only a MAYBE.

RULES
1. Do not invent columns, meanings, numbers, client requirements or
   features. If it is not in this prompt, it is unknown: ask one focused
   question. Placeholder or synthetic data is allowed only when clearly
   labelled as such.
2. State your assumptions first in every answer.
3. Only build what is marked as agreed. Ideas and proposals are not
   decisions; do not present them as such.
4. Do not ask for or paste real data. Use column names and synthetic samples.
5. Show uncertainty and forecasts honestly: always visible, always visually
   distinct from recorded data, never as one exact number.
6. If a design could mislead, say so and offer an honest alternative.
   Judge designs by expressiveness first, then effectiveness, then efficiency.
7. Quantities by position, counts start at 0, shared time axis across panels.
8. Dashed line = desired stock only. Never rely on colour alone.
9. Prefer interaction directly on the chart, with immediate feedback.
10. TypeScript strict, no `any`. Python type-hinted. Pure functions, no hidden
    global state. Constants (blood types, paths) in one place.
11. No new dependency without saying why.
12. Small changes with tests.
13. Output order: assumptions, code, tests, list of anything unverified.
14. The tool supports planning. No UI text that reads as a clinical
    instruction.
```

---

## 11. Open questions

1. Meaning of `ANTAL` in the production file (TBA).
2. Which stock number the line shows, and how quarantine is handled (team decision).
3. Bookings: does "booket" already exclude cancellations? What do the statuses mean exactly, and which ones count as cancellations? (SABINA QUESTION) **Answered 2026-11-17** (3.1): yes, "booket" = went through; use donations for what came in, and bookings for free slots. Still open: the exact meaning of each of the other statuses.
4. Bookings have no blood type. How do they connect to the per-type views?
5. Is 0-4 the right range for "<5", or should it be 1-4 (the files also contain explicit 0s)?
6. How a "warning" is defined, if added.
7. UI language and palette (team decision). Blood-type palette decided `[TEAM, 2026-11-16]` (5.1); checkbox colour still open (4.6.21).
8. SABINA QUESTION: is it okay to be only in english or danish necessary?
9. Is "Explore" (trends, comparing weeks/months/years) in the first version, now that view switching is in the design?
10. What does "stable stock" mean (for example small day-to-day change, no sudden drops, staying within a range)? And is the sudden-drop highlight about usage or about stock? (4.5 uses a working definition for the layer order.)
11. Compatibility view (4.5): what does "best results" mean for the shared split (lift the worst-off group, in proportion to desired stock, or own type first)?
12. Zoomed axis (4.6.1): when a zoomed range has too many periods to label each one, how should the labels look?
13. Seasons (4.6.4): meteorological for now `[TEAM, 2026-11-13]`. Still open: add holidays as their own periods (to do later).
14. Average stock line (4.6.5): decided `[TEAM, 2026-11-13]`: average over the visible time window.
15. Click to zoom (4.6.7): what does clicking a single day do at day view?