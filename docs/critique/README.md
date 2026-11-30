# Critique of the current app (30 Nov 2026)

A critique of how the app looks **now** (commit `d6df072`), checked against the course's
critique points. Nothing has been changed in the app; this is a list of things to consider.

Screenshots were taken from the running app (`localhost:5173`, headless Chrome, 1600 px wide,
light mode unless noted), default time window 20 Aug – 14 Oct 2026, data up to 30 Sep 2026.

| File | What |
|---|---|
| [01-type-day](screens/01-type-day.png) | Per blood type, Day (default) |
| [02-type-week](screens/02-type-week.png) | Per blood type, Week |
| [03-type-month](screens/03-type-month.png) | Per blood type, Month |
| [04-compat-full-day](screens/04-compat-full-day.png) | Compatibility, All compatible added (the default), Day |
| [05-compat-spread-day](screens/05-compat-spread-day.png) | Compatibility, Spread evenly, Day |
| [06-compat-full-week](screens/06-compat-full-week.png) | Compatibility, All compatible added, Week |
| [07-bookings-normalised](screens/07-bookings-normalised.png) | Bookings, slot heatmaps normalised |
| [08-bookings-not-normalised](screens/08-bookings-not-normalised.png) | Bookings, slot heatmaps not normalised |
| [09-bookings-percentage](screens/09-bookings-percentage.png) | Bookings, slot heatmap percentage |
| [10-bookings-week](screens/10-bookings-week.png) | Bookings, Week |
| [11-type-viewport](screens/11-type-viewport.png) | First screen as a user sees it |
| [12-type-dark](screens/12-type-dark.png) | Dark mode |

Severity: **High** = can mislead or looks broken, **Medium** = worth fixing, **Low** = polish.

---

## Biggest issues first

1. **Month view is close to broken (High).** With the default window only one recorded month
   (Sep) is shown, so the stock line has a single point and is not drawn at all; the forecast
   range collapses to a thin vertical line; the forecast bars run past the right edge of the
   forecast panel; August (partly in the window) is not drawn. → [03-type-month](screens/03-type-month.png)
2. **Partial periods look like real drops (High).** In Week view the week of 28 Sep has only
   3 recorded days, and the first forecast week (1–4 Oct) and the last (12–14 Oct) are partial
   too. Their bars are much lower than full weeks, which reads as "usage / donations fell".
   This is the *unequal bin size* problem. The split week's bars are also narrower, adding a
   second, unexplained difference. → [02-type-week](screens/02-type-week.png), [10-bookings-week](screens/10-bookings-week.png)
3. **The radar is a glass slipper (Medium–High).** The 8 blood types have no cyclic order, but
   the radar connects neighbours with lines and fills the polygon. Shape and area depend on the
   arbitrary axis order, the lines between types mean nothing (interpolation between categories),
   and the filled area grows with the square of the radius, so high values look bigger than they
   are. → every screenshot, left column
4. **"Spread evenly" makes the radar trivial and the stacks jumpy (Medium).** The algorithm
   gives every group the same share where it can, so most groups sit at exactly 113 % and the
   radar becomes a regular octagon: it shows the algorithm, not the stock. In the stacked areas,
   donor layers swap when the algorithm re-allocates (AB+ around 26–28 Aug: A+ drops to 0 and
   O+ jumps up; AB−: A− shrinks while B− grows). The sloped wedges between those days are pure
   interpolation. → [05-compat-spread-day](screens/05-compat-spread-day.png)
5. **The forecast looks different in every view (Medium).** Per blood type and Bookings show it
   grey; Compatibility keeps the donor colours (pale, dotted). The same idea, "this is a
   forecast", has two visual languages. → compare [01](screens/01-type-day.png), [04](screens/04-compat-full-day.png), [07](screens/07-bookings-normalised.png)

---

## Chart-specific checks

### Bar and area charts: cut axes
- **OK:** all value axes start at 0 (stock, used / donated, compatibility areas, bookings).
- **Medium:** the *Percentage* heatmap's colour runs from the emptiest slot (56 %) to 100 %,
  not 0–100 %. It is stated in the legend, but it is a truncated colour scale: a 70 % slot
  already looks fairly pale. → [09](screens/09-bookings-percentage.png)
- **Low:** every blood type has its own y-scale (O+ to 1,000, AB− to 30). Fine for reading one
  type, but rows next to each other invite comparing heights that are not comparable.

### Numbers: quantities?
- **OK:** everything plotted is a real quantity (units, bookings, %). Blood types are only used
  as categories, never as amounts.
- **Low:** number formatting is mixed: axes use "1,000", headers say "Total 1605" / "4288 %".
- **Low:** heatmap cells show one decimal ("2.1 booked per 5-minute slot"), more precision than
  the question ("which slots are rarely used?") needs.

### Stacking: parts of a whole, exclusive?
- **OK:** Bookings bars stack attended + rebooked + cancelled + cancelled late + no-show; these
  are exclusive and add up to all bookings for that day.
- **OK:** Per blood type used / donated are grouped side by side, not stacked; the split week
  no longer stacks forecast on recorded.
- **Medium:** in *All compatible added* each chart's stack is a sensible total, but the same
  O− units appear in all 8 charts. The subtitle says "double counted", yet the eye still adds
  them up across rows. → [04](screens/04-compat-full-day.png)
- **Medium:** in *Spread evenly* the layers are outputs of an allocation, not measured parts;
  see issue 4.

### Line and area charts: can we interpolate?
- **OK:** daily stock is a level measured every day, so a line between days is reasonable.
- **Medium:** the forecast range is drawn as a smooth area between daily lo / hi values. At
  Week view it has only 2–3 points, so its shape is mostly interpolation.
- **Medium:** the radar's connecting lines and the "usual range" band interpolate between
  blood types (categories). See issue 3.
- **Medium:** stacked areas in Spread evenly interpolate across allocation jumps (issue 4).

### Bar and bubble charts: icons
- **OK:** the ▲ / ▼ / ● markers and the » chevrons have a fixed size; they are not scaled to the
  value. The chevrons are the same for every group above 300 %, so they don't hint at "how much".

### Histograms: unequal bins, gaps
- **High:** partial weeks / months (issue 2) are unequal bins next to full ones.
- **OK:** the heatmaps use equal half-hour bins, and *Normalised* divides by the 5-minute slots
  actually offered, so half hours with fewer slot times compare fairly.
- **Low:** the heatmap legend ramp is drawn as 13 steps, which looks like a discretised scale,
  but the cells use a continuous scale.
- Gaps between bars: these are time periods shown as separate bars, not a histogram of a
  continuous variable, so the gaps are fine.

### Pie charts, maps, 3D
- Not used.

### Time: chronological, even intervals?
- **OK:** time runs left to right in order everywhere.
- **Medium:** the white gap between recorded data and forecast breaks the even spacing of time
  (at Day it is about 1.5 days wide). Intended, but it should not be read as missing days.
- **Medium:** periods at the start of the window that begin before it are dropped (Week: the
  week of 17 Aug; Month: August). An empty start looks like "no data" rather than "outside
  the window". → [02](screens/02-type-week.png), [03](screens/03-type-month.png), [06](screens/06-compat-full-week.png)
- **Low:** the Bookings bar chart has no bars on Fri–Sun. Correct (no bookings then), but at a
  glance it looks like missing data.

---

## General checks

### Scales: perceptually equidistant
- **Medium:** radar area exaggerates (area ∝ radius²), see issue 3.
- **OK:** the heatmaps mix colour with the surface in OKLab, so equal steps in value look like
  roughly equal steps in lightness.

### Bounded ranges
- **OK:** no forecast range went below 0 and no percentage above 100 % in these screenshots.
- **To check:** the forecast range's lower edge for the small types (AB−, AB+, B−) at long
  windows; nothing stops a range from crossing 0.

### Ordinal data: magnitude channel
- **Medium:** the booking statuses (rebooked, cancelled, cancelled late, no-show) are *not*
  ordered, but they are shown as a light-to-dark ramp of one teal. Lightness reads as "more /
  less"; "no-show" (almost white) nearly disappears against the panel.
  → [07](screens/07-bookings-normalised.png)
- **Medium:** forecast "used" vs "donated" are told apart only by darker vs lighter grey, which
  also reads as an order. In dark mode the two greys swap (used becomes the lighter one).
  → [01](screens/01-type-day.png) vs [12](screens/12-type-dark.png)
- **Low:** the blood-type palette uses dark = Rh+ and light = Rh−. It is a pairing, not an
  order, but in stacked areas the light layers (O−, A−, B−) look like "less important".

### Colours
- **Medium (perceptual):** light layers (A− yellow, O− light blue, B− pink) have little contrast
  with the grey panels, and the pale forecast versions of them are almost invisible.
  → [04](screens/04-compat-full-day.png), [05](screens/05-compat-spread-day.png)
- **To check (colour-blind safety):** used (orange) vs donated (teal) have similar lightness;
  AB− (tan) vs B− (pink) and A+ (gold) vs AB− (tan) may be close for deuteranopia. Not
  checked with a simulator for this critique.
- **Medium (consistency):** blue means three things: "above desired" (radar ▲), "usual range"
  (radar band) and "O+" (compatibility layer). Teal means "donated" in Per blood type and
  "attended" in Bookings (related, but not the same thing).
- **OK:** orange = below desired is used the same way in the radar, the row tags and the
  "below" labels.

### Consistency across views
- **Medium:** the forecast styles differ (issue 5).
- **Medium:** the overview radar on the Bookings page shows *stock*, which the Bookings view is
  not about. It answers a different question than the rest of that page.
- **Low:** the desired line is grey-dashed in Per blood type and darker-dashed in
  Compatibility; Compatibility has a rotated "Stock" y-label, Per blood type uses panel titles
  instead.
- **Low:** the legend still ends with "typical error 4 % (1 day) to 13 % (14 days) of desired",
  accuracy information we removed from the forecast pop-up.

### Chart junk
- **Low:** each blood type repeats "Stock (units) · recorded", "Used · donated … · recorded" and
  two "Forecast" titles: 32 panel titles on the Per blood type page. The legend above already
  says most of this.
- **Low:** grey panels inside white cards inside the grey page: three nested backgrounds.
- **OK:** gridlines are light, no shadows or 3D.

### Glass slipper
- **Medium–High:** the radar for unordered categories (issue 3).
- **Medium:** the stacked area for Spread evenly (issue 4): the layers are an optimisation result,
  and a stacked area suggests measured parts that change smoothly.

---

## Smaller things noticed

- Labels collide: "desired 475" and "average 475" on top of each other (A+, Per blood type);
  "desired O+ 536" sits on the dark blue layer and is hard to read (Compatibility).
- The heatmaps have a "Fri – no days" row: dead space if Fridays never have slots.
- The slot heatmap subtitle says "24 recorded days, 20 Aug – 30 Sep" while the window goes to
  14 Oct. Correct, but the two dates side by side are confusing.
- The radar ring labels (50 %, 150 %, 200 %, 300 %) are small and crowd near the top.
- First screen ([11](screens/11-type-viewport.png)): the overview and the first blood type fit;
  the question box helps. The legend bar is long and wraps at narrower widths.
