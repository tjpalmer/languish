"""Compare a quarter's activity snapshot with commented issues, as shares.

Run from anywhere: python compare.py [2026Q4]
Reads scripts/data/snapshots/QUARTER.json and scripts/data/counts.json, prints a
markdown table of shares for the top 25 languages by commented issues, and
writes QUARTER-compare.png next to this script.
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(OUT, "..", "..", "scripts", "data")
QUARTER = sys.argv[1] if len(sys.argv) > 1 else "2026Q4"
TOP = 25

INK = "#191919"
INK2 = "#666666"
GRID = "#e7e7e7"
# Validated default categorical palette, slots 1-3.
METRICS = [
    ("issues", "Commented issues", "#257de0"),
    ("ghStars5", "GitHub repos, 5+ stars, pushed", "#f47230"),
    ("gitlabActive", "GitLab projects, active", "#00b894"),
]

with open(os.path.join(DATA, "counts.json"), encoding="utf-8") as f:
    counts = json.load(f)
with open(os.path.join(DATA, "snapshots", f"{QUARTER}.json"), encoding="utf-8") as f:
    snapshot = json.load(f)

column = counts["keys"].index("issuesCommented")
values = {name: {} for name in snapshot["languages"]}
for row in counts["rows"]:
    if row[1] == QUARTER and row[0] in values and row[column] is not None:
        values[row[0]]["issues"] = row[column]
for name, entry in snapshot["languages"].items():
    for key in ("ghStars5", "gitlabActive"):
        if entry.get(key) is not None:
            values[name][key] = entry[key]

# Shares over the languages every shared metric has, so each column sums alike.
# A metric fetched for under 90% of languages (such as a GitLab run cut short)
# is shown as raw counts in the table only.
have = lambda key: sum(key in v for v in values.values())
metrics = [m for m in METRICS if have(m[0]) >= 0.9 * len(values)]
partial = [m for m in METRICS if 0 < have(m[0]) < 0.9 * len(values)]
common = [n for n, v in values.items() if all(m[0] in v for m in metrics)]
shares = {}
for key, _, _ in metrics:
    total = sum(values[n][key] for n in common)
    shares[key] = {n: 100 * values[n][key] / total for n in common}
top = sorted(common, key=lambda n: -shares["issues"][n])[:TOP]

print(f"Shares (%) of {len(common)} languages, {QUARTER}\n")
labels = [label for _, label, _ in metrics] + [f"{l} (count)" for _, l, _ in partial]
print("| # | Language | " + " | ".join(labels) + " |")
print("|---|---|" + "---:|" * len(labels))
for i, name in enumerate(top, 1):
    cells = " | ".join(
        [f"{shares[k][name]:.1f}" for k, _, _ in metrics]
        + [f"{values[name].get(k, '')}" for k, _, _ in partial]
    )
    print(f"| {i} | {name} | {cells} |")

fig, ax = plt.subplots(figsize=(8, 10), dpi=150)
height = 0.8 / len(metrics)
for i, (key, label, color) in enumerate(metrics):
    ys = [j + (i - (len(metrics) - 1) / 2) * height for j in range(len(top))]
    ax.barh(ys, [shares[key][n] for n in top], height * 0.9, color=color, label=label)
ax.set_yticks(range(len(top)), top, color=INK)
ax.invert_yaxis()
ax.set_xlabel("Share of languages (%)", color=INK2)
ax.set_title(f"{QUARTER}: top {len(top)} by commented issues", color=INK, loc="left")
ax.grid(axis="x", color=GRID)
ax.set_axisbelow(True)
for side in ("top", "right", "left"):
    ax.spines[side].set_visible(False)
ax.tick_params(colors=INK2, length=0)
ax.legend(frameon=False, loc="lower right", labelcolor=INK)
fig.tight_layout()
path = os.path.join(OUT, f"{QUARTER}-compare.png")
fig.savefig(path)
print(f"\nwrote {path}")
