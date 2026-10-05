# File to read the data

# Transfusion = Amount being used (er blevet brug)
# erytrocytterne = red blood cells (hvad vi laver data om som det eneste)

from pathlib import Path
import pandas as pd


BASE_DIR = Path(__file__).resolve().parent

FORBRUG_PATH = BASE_DIR / "Raw data" / "forbrug_pr_dag_fuldblod.csv"
forbrug = pd.read_csv(FORBRUG_PATH)

LAGER_PATH = BASE_DIR / "Raw data" / "lager_status_fuldblod.csv"
lager_status = pd.read_csv(LAGER_PATH)

KOMPONENTER_PATH = BASE_DIR / "Raw data" / "Produktion_KøbteogFrigivneKopmponenter_fuldblod.csv"
komponenter = pd.read_csv(KOMPONENTER_PATH)

HISTO_PATH = BASE_DIR / "Raw data" / "tappehistorik_fuldblod.csv"
tappe_historik = pd.read_csv(HISTO_PATH)

ØNKSET_LAGER_PATH= BASE_DIR / "Raw data" / "ønsket_lager.csv"
ønsket_lager = pd.read_csv(ØNKSET_LAGER_PATH)

if __name__ == '__main__':
    print(forbrug.head())
    print(lager_status.head())
    print(ønsket_lager)