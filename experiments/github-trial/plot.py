"""Language share and totals plots for languish data (new GitHub search counts vs old GH Archive).

Run from anywhere: python plot.py [counts.json]
Reads counts-top5.json next to this script (the trial's snapshot) unless a counts
file is given, and the old GH Archive data from scripts/data/ in this repo.
Writes shares.png, totals.png, shares-commented.png, totals-commented.png,
shares-discussed.png and totals-discussed.png next to this script.
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.ticker import FuncFormatter, LogLocator, MultipleLocator

OUT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(OUT, "..", "..", "scripts", "data")
COUNTS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(OUT, "counts-top5.json")

# Fixed language -> slot mapping (validated default categorical palette, slots 1-5, light).
LANGS = ["Python", "TypeScript", "JavaScript", "Go", "C++"]
COLORS = dict(zip(LANGS, ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"]))
# Secondary encoding: palette fails all-pairs past 3 slots, so each language also gets a shape.
MARKERS = dict(zip(LANGS, ["o", "s", "D", "^", "v"]))

INK = "#191919"
INK2 = "#666666"
GRID = "#e7e7e7"
AXIS = "#c2c2c2"

# Same mapping as scripts/src/merge.ts (none of it touches these five, kept for fidelity).
CANONICAL = {
    "AL Code": "AL", "BlitzBasic": "BlitzMax", "Classic ASP": "ASP",
    "Csound Document": "Csound", "Csound Score": "Csound", "FORTRAN": "Fortran",
    "Graphviz (DOT)": "DOT", "Matlab": "MATLAB", "Nimrod": "Nim", "PAWN": "Pawn",
    "Perl6": "Raku", "Perl 6": "Raku", "REALbasic": "Xojo", "Sass": "Sass/SCSS",
    "SCSS": "Sass/SCSS", "VimL": "Vim script",
}

PX = 72 / 100  # points per pixel at dpi 100
LINE_W = 2 * PX
MARKER = 9 * PX
RING = 2 * PX


def load_new():
    with open(COUNTS, encoding="utf-8") as f:
        d = json.load(f)
    keys = d["keys"]
    out = {k: {} for k in keys[2:]}
    for row in d["rows"]:
        r = dict(zip(keys, row))
        if r["name"] not in LANGS or not r["date"].endswith("Q1"):
            continue
        year = int(r["date"][:4])
        for k in out:
            if r.get(k) is not None:  # commented counts start at 2011
                out[k].setdefault(year, {})[r["name"]] = int(r[k])
    return out


def load_old(fname):
    with open(os.path.join(DATA, fname), encoding="utf-8") as f:
        d = json.load(f)
    out = {}
    for r in d:
        name = CANONICAL.get(r["name"], r["name"])
        if name not in LANGS or int(r["quarter"]) != 1:
            continue
        year = int(r["year"])
        out.setdefault(year, {})
        out[year][name] = out[year].get(name, 0) + int(r["count"])
    return out


def shares(by_year):
    res = {lang: ([], []) for lang in LANGS}
    for year in sorted(by_year):
        if year < 2011:
            continue
        total = sum(by_year[year].get(l, 0) for l in LANGS)
        if total == 0:
            continue
        for lang in LANGS:
            res[lang][0].append(year)
            res[lang][1].append(100 * by_year[year].get(lang, 0) / total)
    return res


def totals(by_year):
    ys = sorted(by_year)
    vals = [sum(by_year[y].get(l, 0) for l in LANGS) for y in ys]
    pairs = [(y, v) for y, v in zip(ys, vals) if v > 0]
    return [p[0] for p in pairs], [p[1] for p in pairs]


def style_axes(ax):
    ax.set_facecolor("white")
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(AXIS)
    ax.spines["bottom"].set_linewidth(1 * PX)
    ax.grid(axis="y", color=GRID, linewidth=1 * PX, linestyle="-")
    ax.set_axisbelow(True)
    ax.tick_params(colors=INK2, labelsize=12, length=0, pad=6)


def place_end_labels(ax, ends, min_gap):
    """ends: list of (lang, x, y). Label a line end only if no other end sits within min_gap."""
    for lang, x, y in ends:
        clash = any(abs(y - y2) < min_gap for l2, _, y2 in ends if l2 != lang)
        if not clash:
            ax.annotate(lang, (x, y), xytext=(10, 0), textcoords="offset points",
                        va="center", ha="left", fontsize=12, color=INK)


def main():
    new = load_new()
    old = {"prs": load_old("gh-pull-request.json"), "issues": load_old("gh-issue-event.json")}

    plt.rcParams["font.family"] = ["Segoe UI", "DejaVu Sans"]

    # ---------- shares.png ----------
    fig, axes = plt.subplots(2, 2, figsize=(16, 10), dpi=100, sharex=True, sharey=True)
    fig.patch.set_facecolor("white")
    panels = [
        (axes[0][0], new["prs"], "New: GitHub search, PRs (bots excluded)", True),
        (axes[0][1], old["prs"], "Old: GH Archive, PR events (to 2025)", False),
        (axes[1][0], new["issues"], "New: GitHub search, issues (bots excluded)", True),
        (axes[1][1], old["issues"], "Old: GH Archive, issue events (to 2025)", False),
    ]
    for ax, data, title, is_new in panels:
        style_axes(ax)
        s = shares(data)
        ends = []
        for lang in LANGS:
            xs, ys = s[lang]
            ax.plot(xs, ys, color=COLORS[lang], linewidth=LINE_W, marker=MARKERS[lang],
                    markersize=MARKER, markeredgecolor="white", markeredgewidth=RING,
                    solid_joinstyle="round", solid_capstyle="round", zorder=3)
            ends.append((lang, xs[-1], ys[-1]))
        place_end_labels(ax, ends, min_gap=4.5)
        ax.set_title(title, loc="left", fontsize=14, color=INK, pad=10)
        if is_new:
            ax.annotate("2026: agent-era jump in totals", xy=(2026, 57), xytext=(2026, 57),
                        ha="right", va="center", fontsize=11, color=INK2, style="italic")
    for ax in axes.flat:
        ax.set_xlim(2010.6, 2027.9)
        ax.set_ylim(0, 60)
        ax.xaxis.set_major_locator(MultipleLocator(3))
        ax.xaxis.set_minor_locator(MultipleLocator(1))
        ax.tick_params(axis="x", which="minor", length=0)
        ax.set_xticks([2011, 2014, 2017, 2020, 2023, 2026])
        ax.yaxis.set_major_locator(MultipleLocator(10))
        ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:.0f}%"))
        ax.tick_params(axis="x", labelbottom=True)
    handles = [Line2D([], [], color=COLORS[l], linewidth=LINE_W, marker=MARKERS[l],
                      markersize=MARKER, markeredgecolor="white", markeredgewidth=RING, label=l)
               for l in LANGS]
    fig.suptitle("Share among Python, TypeScript, JavaScript, Go, C++ (% of the five), Q1 of each year",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.935, "New data has no PRs before 2011; old data starts 2012.",
             ha="left", fontsize=12, color=INK2)
    fig.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.035, 0.925), ncol=5,
               frameon=False, fontsize=12, labelcolor=INK, handlelength=2.2, columnspacing=1.4)
    fig.subplots_adjust(left=0.05, right=0.97, top=0.84, bottom=0.05, hspace=0.25, wspace=0.08)
    fig.savefig(os.path.join(OUT, "shares.png"), facecolor="white")
    plt.close(fig)

    # ---------- totals.png ----------
    fig, axes = plt.subplots(1, 2, figsize=(16, 10), dpi=100, sharey=True)
    fig.patch.set_facecolor("white")
    series = [("New (GitHub search)", COLORS["Python"], "o"), ("Old (GH Archive)", COLORS["TypeScript"], "s")]
    for ax, kind, title in [(axes[0], "prs", "Pull requests"), (axes[1], "issues", "Issues")]:
        style_axes(ax)
        for (label, color, mk), data in zip(series, [new[kind], old[kind]]):
            xs, ys = totals(data)
            ax.plot(xs, ys, color=color, linewidth=LINE_W, marker=mk, markersize=MARKER,
                    markeredgecolor="white", markeredgewidth=RING, zorder=3, label=label)
            # New ends right of Old (2026 vs 2025): New labels right, Old above its end point.
            is_new = label.startswith("New")
            ax.annotate(label.split(" ")[0], (xs[-1], ys[-1]),
                        xytext=(10, 0) if is_new else (0, 12), textcoords="offset points",
                        va="center" if is_new else "bottom", ha="left" if is_new else "center",
                        fontsize=12, color=INK)
        ax.set_yscale("log")
        ax.set_title(title, loc="left", fontsize=14, color=INK, pad=10)
        ax.set_xlim(2007.5, 2027.9)
        ax.set_xticks([2008, 2011, 2014, 2017, 2020, 2023, 2026])
        ax.yaxis.set_major_locator(LogLocator(base=10))
        ax.yaxis.set_minor_locator(LogLocator(base=10, subs=[]))
        ax.yaxis.set_major_formatter(FuncFormatter(compact))
    axes[0].set_ylim(3e3, 3e7)
    fig.suptitle("Total count for the five languages (sum), Q1 of each year, log scale",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.935, "Python, TypeScript, JavaScript, Go, C++. New PR counts are 0 before 2011, so not drawn.",
             ha="left", fontsize=12, color=INK2)
    h, l = axes[0].get_legend_handles_labels()
    fig.legend(h, l, loc="upper right", bbox_to_anchor=(0.98, 0.985), ncol=2, frameon=False,
               fontsize=12, labelcolor=INK)
    fig.subplots_adjust(left=0.06, right=0.97, top=0.87, bottom=0.06, wspace=0.08)
    fig.savefig(os.path.join(OUT, "totals.png"), facecolor="white")
    plt.close(fig)

    plot_commented(new, old)
    plot_discussed(new, old)


def draw_shares(ax, data, title, note=False):
    style_axes(ax)
    s = shares(data)
    ends = []
    for lang in LANGS:
        xs, ys = s[lang]
        ax.plot(xs, ys, color=COLORS[lang], linewidth=LINE_W, marker=MARKERS[lang],
                markersize=MARKER, markeredgecolor="white", markeredgewidth=RING,
                solid_joinstyle="round", solid_capstyle="round", zorder=3)
        ends.append((lang, xs[-1], ys[-1]))
    place_end_labels(ax, ends, min_gap=4.5)
    ax.set_title(title, loc="left", fontsize=14, color=INK, pad=10)
    if note:
        ax.annotate("2026: agent-era jump in totals", xy=(2026, 57), xytext=(2026, 57),
                    ha="right", va="center", fontsize=11, color=INK2, style="italic")
    ax.set_xlim(2010.6, 2028.4)
    ax.set_ylim(0, 60)
    ax.set_xticks([2011, 2014, 2017, 2020, 2023, 2026])
    ax.yaxis.set_major_locator(MultipleLocator(10))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:.0f}%"))
    ax.tick_params(axis="x", labelbottom=True)


def plot_commented(new, old):
    # ---------- shares-commented.png ----------
    fig, axes = plt.subplots(2, 3, figsize=(20, 10), dpi=100, sharex=True, sharey=True)
    fig.patch.set_facecolor("white")
    for row, kind, noun, event in [(0, "prs", "PRs", "PR events"), (1, "issues", "issues", "issue events")]:
        draw_shares(axes[row][0], new[kind], f"New: search, {noun}", note=True)
        draw_shares(axes[row][1], new[kind + "Commented"], f"New: search, {noun} with comments:>0", note=True)
        draw_shares(axes[row][2], old[kind], f"Old: GH Archive, {event} (to 2025)")
    handles = [Line2D([], [], color=COLORS[l], linewidth=LINE_W, marker=MARKERS[l],
                      markersize=MARKER, markeredgecolor="white", markeredgewidth=RING, label=l)
               for l in LANGS]
    fig.suptitle("Share among Python, TypeScript, JavaScript, Go, C++ (% of the five), Q1 of each year",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.935, "Search counts exclude Dependabot, Renovate and GoogleCodeExporter. New data drawn from 2011; old data starts 2012.",
             ha="left", fontsize=12, color=INK2)
    fig.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.035, 0.925), ncol=5,
               frameon=False, fontsize=12, labelcolor=INK, handlelength=2.2, columnspacing=1.4)
    fig.subplots_adjust(left=0.04, right=0.975, top=0.84, bottom=0.05, hspace=0.25, wspace=0.07)
    fig.savefig(os.path.join(OUT, "shares-commented.png"), facecolor="white")
    plt.close(fig)

    # ---------- totals-commented.png ----------
    fig, axes = plt.subplots(1, 2, figsize=(16, 10), dpi=100, sharey=True)
    fig.patch.set_facecolor("white")
    series = [("New", "New (search)", "", COLORS["Python"], "o"),
              ("Commented", "New, comments:>0", "Commented", COLORS["JavaScript"], "D"),
              ("Old", "Old (GH Archive)", None, COLORS["TypeScript"], "s")]
    for ax, kind, title in [(axes[0], "prs", "Pull requests"), (axes[1], "issues", "Issues")]:
        style_axes(ax)
        ends = []
        for short, label, suffix, color, mk in series:
            data = old[kind] if suffix is None else new[kind + suffix]
            xs, ys = totals(data)
            ax.plot(xs, ys, color=color, linewidth=LINE_W, marker=mk, markersize=MARKER,
                    markeredgecolor="white", markeredgewidth=RING, zorder=3, label=label)
            ends.append((short, xs[-1], ys[-1]))
        # Old ends in 2025, above the line: the two new series end in 2026, labelled right.
        for short, x, y in ends:
            is_old = short == "Old"
            ax.annotate(short, (x, y), xytext=(0, 12) if is_old else (10, 0),
                        textcoords="offset points", va="bottom" if is_old else "center",
                        ha="center" if is_old else "left", fontsize=12, color=INK)
        ax.set_yscale("log")
        ax.set_title(title, loc="left", fontsize=14, color=INK, pad=10)
        ax.set_xlim(2007.5, 2028.9)
        ax.set_xticks([2008, 2011, 2014, 2017, 2020, 2023, 2026])
        ax.yaxis.set_major_locator(LogLocator(base=10))
        ax.yaxis.set_minor_locator(LogLocator(base=10, subs=[]))
        ax.yaxis.set_major_formatter(FuncFormatter(compact))
    axes[0].set_ylim(3e3, 3e7)
    fig.suptitle("Total count for the five languages (sum), Q1 of each year, log scale",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.935, "Python, TypeScript, JavaScript, Go, C++. New PR counts are 0 before 2011; commented counts start 2011.",
             ha="left", fontsize=12, color=INK2)
    h, l = axes[0].get_legend_handles_labels()
    fig.legend(h, l, loc="upper right", bbox_to_anchor=(0.98, 0.915), ncol=3, frameon=False,
               fontsize=12, labelcolor=INK)
    fig.subplots_adjust(left=0.06, right=0.97, top=0.85, bottom=0.06, wspace=0.08)
    fig.savefig(os.path.join(OUT, "totals-commented.png"), facecolor="white")
    plt.close(fig)


def plot_discussed(new, old):
    # ---------- shares-discussed.png ----------
    fig, axes = plt.subplots(2, 4, figsize=(26, 10), dpi=100, sharex=True, sharey=True)
    fig.patch.set_facecolor("white")
    for row, kind, noun, event in [(0, "prs", "PRs", "PR events"), (1, "issues", "issues", "issue events")]:
        draw_shares(axes[row][0], new[kind], f"New: search, {noun}", note=True)
        draw_shares(axes[row][1], new[kind + "Commented"], f"New: {noun}, comments:>0", note=True)
        draw_shares(axes[row][2], new[kind + "Discussed"], f"New: {noun}, comments:>2", note=True)
        draw_shares(axes[row][3], old[kind], f"Old: GH Archive, {event} (to 2025)")
    handles = [Line2D([], [], color=COLORS[l], linewidth=LINE_W, marker=MARKERS[l],
                      markersize=MARKER, markeredgecolor="white", markeredgewidth=RING, label=l)
               for l in LANGS]
    fig.suptitle("Share among Python, TypeScript, JavaScript, Go, C++ (% of the five), Q1 of each year",
                 x=0.03, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.03, 0.935, "Search counts exclude Dependabot, Renovate and GoogleCodeExporter. "
             "New data drawn from 2011; old data starts 2012.",
             ha="left", fontsize=12, color=INK2)
    fig.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.027, 0.925), ncol=5,
               frameon=False, fontsize=12, labelcolor=INK, handlelength=2.2, columnspacing=1.4)
    fig.subplots_adjust(left=0.03, right=0.98, top=0.84, bottom=0.05, hspace=0.25, wspace=0.07)
    fig.savefig(os.path.join(OUT, "shares-discussed.png"), facecolor="white")
    plt.close(fig)

    # ---------- totals-discussed.png ----------
    fig, axes = plt.subplots(1, 2, figsize=(16, 10), dpi=100, sharey=True)
    fig.patch.set_facecolor("white")
    series = [("Raw", "New (search)", "", COLORS["Python"], "o"),
              (">0", "New, comments:>0", "Commented", COLORS["JavaScript"], "D"),
              (">2", "New, comments:>2", "Discussed", COLORS["Go"], "^"),
              ("Old", "Old (GH Archive)", None, COLORS["TypeScript"], "s")]
    for ax, kind, title in [(axes[0], "prs", "Pull requests"), (axes[1], "issues", "Issues")]:
        style_axes(ax)
        ends = []
        for short, label, suffix, color, mk in series:
            data = old[kind] if suffix is None else new[kind + suffix]
            xs, ys = totals(data)
            ax.plot(xs, ys, color=color, linewidth=LINE_W, marker=mk, markersize=MARKER,
                    markeredgecolor="white", markeredgewidth=RING, zorder=3, label=label)
            ends.append((short, xs[-1], ys[-1]))
        # Old ends in 2025, above the line: the new series end in 2026, labelled right.
        for short, x, y in ends:
            is_old = short == "Old"
            ax.annotate(short, (x, y), xytext=(0, 12) if is_old else (10, 0),
                        textcoords="offset points", va="bottom" if is_old else "center",
                        ha="center" if is_old else "left", fontsize=12, color=INK)
        ax.set_yscale("log")
        ax.set_title(title, loc="left", fontsize=14, color=INK, pad=10)
        ax.set_xlim(2007.5, 2028.9)
        ax.set_xticks([2008, 2011, 2014, 2017, 2020, 2023, 2026])
        ax.yaxis.set_major_locator(LogLocator(base=10))
        ax.yaxis.set_minor_locator(LogLocator(base=10, subs=[]))
        ax.yaxis.set_major_formatter(FuncFormatter(compact))
    axes[0].set_ylim(1e3, 3e7)
    fig.suptitle("Total count for the five languages (sum), Q1 of each year, log scale",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.935, "Python, TypeScript, JavaScript, Go, C++. Search excludes Dependabot, Renovate and "
             "GoogleCodeExporter. New PR counts are 0 before 2011; comment counts start 2011.",
             ha="left", fontsize=12, color=INK2)
    h, l = axes[0].get_legend_handles_labels()
    fig.legend(h, l, loc="upper left", bbox_to_anchor=(0.035, 0.925), ncol=4, frameon=False,
               fontsize=12, labelcolor=INK, handlelength=2.2, columnspacing=1.4)
    fig.subplots_adjust(left=0.06, right=0.97, top=0.84, bottom=0.06, wspace=0.08)
    fig.savefig(os.path.join(OUT, "totals-discussed.png"), facecolor="white")
    plt.close(fig)


def compact(v, _):
    for div, suf in ((1e9, "B"), (1e6, "M"), (1e3, "K")):
        if v >= div:
            return f"{v / div:.0f}{suf}"
    return f"{v:.0f}"


if __name__ == "__main__":
    main()
