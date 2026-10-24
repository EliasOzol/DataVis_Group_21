# File to read the data

# Transfusion = Amount being used (er blevet brug)
# erytrocytterne = red blood cells (hvad vi laver data om som det eneste)

from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt
import numpy as np
#import scipy as sp
from datetime import date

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

    #converting the string of dato to dates
    forbrug["DATO"] = pd.to_datetime(
        forbrug["DATO"].astype(str),
        format="%Y%m%d"
    )

    print("Forbrug før:", forbrug.dtypes)

    #converting string of transfusions to numeric
    forbrug["TRANSFUSIONER"] = pd.to_numeric(
        forbrug["TRANSFUSIONER"],
        errors="coerce"
    )

    # Filter for October 2023 for A+
    october = forbrug[
        (forbrug["DATO"] >= "2023-10-01") &
        (forbrug["DATO"] < "2023-11-01") &
        (forbrug["DONOR_BLODTYPE"].isin(["A+", "A-", "AB+", "AB-", "B+", "B-", "0+", "0-"]))
    ]
    october["DAY"] = october["DATO"].dt.day
    october["CONSUMPTION"] = -october["TRANSFUSIONER"]

    # Create a column for each blood type with pivot_table()
    daily = october.pivot_table(
        index="DAY",
        columns="DONOR_BLODTYPE",
        values="CONSUMPTION",
        aggfunc="sum"
    )
    # Plot A+ and A- side by side
    ax = daily[["A+", "A-", "AB+", "AB-", "B+", "B-", "0+", "0-"]].plot(
        kind="bar",
        figsize=(14, 7),
        color=["#B22222", "#FF6B6B", "blue", "green", "pink", "orange", "black", "gray"],
        width = 0.8
    )
    # Move x-axis to the top
    ax.xaxis.tick_top()
    ax.xaxis.set_label_position("top")

    plt.title("Daily Blood Consumption - October 2023 (All bloodtypes)", pad=40)
    plt.xlabel("Day of October")
    plt.ylabel("Blood Units Consumed")
    plt.xticks(rotation=0)
    plt.legend(title="Blood Type")
    plt.tight_layout()
    plt.show()


    #Plotting
    # print("Forbrug efter:", forbrug.dtypes)
    # forbrug.plot(
    #     kind="scatter",
    #     x="DATO",
    #     y="TRANSFUSIONER",
    #     figsize=(12, 5),
    #     s = 5
    # )
    # plt.show()







