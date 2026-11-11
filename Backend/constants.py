"""Shared constants: blood types, file paths and placeholder theme (SPEC rule 10, V7)."""

from pathlib import Path

BASE_DIR: Path = Path(__file__).resolve().parent
RAW_DIR: Path = BASE_DIR / "Raw data"

STOCK_PATH: Path = RAW_DIR / "lager_status_fuldblod.csv"
DESIRED_PATH: Path = RAW_DIR / "ønsket_lager.csv"

# Hidden "<5" counts -> random whole number in this range (inclusive), seeded.
# Team rule, open to change (SPEC section 3).
HIDDEN_RANGE: tuple[int, int] = (0, 4)
RANDOM_SEED: int = 42

# Display order for the radar: O, A, B, AB, each with + then -.
BLOOD_TYPES: tuple[str, ...] = ("O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-")

# Neutral placeholder theme until the team picks a palette (SPEC V7).
# Okabe-Ito blue/orange are colour-blind safe; never the only cue (V6).
THEME: dict[str, str] = {
    "stock": "#0072B2",
    "below": "#D55E00",
    "desired": "#555555",
    "grid": "#CCCCCC",
    "text": "#222222",
}
