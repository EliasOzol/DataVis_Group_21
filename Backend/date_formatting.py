import csv
import re
from datetime import datetime

DATE_COL = 0

# open file as read-only
with open('forbrug_pr_dag_fuldblod.csv', "r", newline='', encoding='utf-8-sig') as src:
     open('forbrug_pr_dag_fuldblod_clean.csv', 'w', newline='', encoding='utf-8') as dst:

    reader = csv.reader(src)
    writer = csv.writer(dst)

    header = next(reader)     # copy the header through unchanged
    writer.writerow(header)
    # go over all of its rows, and the row's items and change
    # items that match the date format
    for row in reader:
        raw = row[DATE_COL].strip()
        for i, string in enumerate(row):
            datetimeobject = datetime.strptime(string, '%Y%m%d')
            if len(raw) == 8 and raw.isdigit():
                row[DATE_COL] = datetime.strptime(raw, '%Y%m%d').strftime('%Y-%m-%d')
            writer.writerow(row)
