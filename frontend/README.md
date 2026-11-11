# Frontend: layout test

React + Vite + D3 (SVG), TypeScript strict (SPEC section 8).

## Run

```sh
# 1. build the data file (reads Backend/Raw data, read-only)
cd Backend
../.venv/Scripts/python.exe demo_data.py      # writes frontend/public/demo-data.json

# 2. start the web view
cd ../frontend
npm install
npm run dev                                   # http://localhost:5173
```

`npm test` runs the Vitest unit tests; `npm run typecheck` runs the TypeScript check.

## What is real and what is demo

- **Recorded** (real, from the raw files): stock (free), usage, donations, desired stock.
  `"<5"` values are replaced by a seeded random 0–4 and marked `~` (SPEC 3).
- **Forecast**: demo baseline (last stock + mean weekday change over 8 weeks). Not validated.
- **Bookings** (all blood types together): past days are the real `Booking.csv` history (booked, cancelled); future days are demo data sized from it (SPEC 3.1).

`demo-data.json` is generated and gitignored. Run step 1 again after the raw data changes.
