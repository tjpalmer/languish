r"""Wikipedia pageviews for five language articles: raw quarterly views, share, and total.

Run: python plot.py [rawdir] [outdir] (defaults: raw/ and this script's folder)
Reads <rawdir>/user/*.json (all-access, agent=user) and <rawdir>/user-mobile-*/ (for the
bot-resistant mobile line). Writes <outdir>/wiki.png and prints the quarterly table.
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.ticker import FuncFormatter, MultipleLocator

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "raw")
OUT = sys.argv[2] if len(sys.argv) > 2 else HERE

LANGS = ["Python", "TypeScript", "JavaScript", "Go", "C++"]
TITLES = dict(zip(LANGS, ["Python_(programming_language)", "TypeScript", "JavaScript",
                          "Go_(programming_language)", "C++"]))
COLORS = dict(zip(LANGS, ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"]))
MARKERS = dict(zip(LANGS, ["o", "s", "D", "^", "v"]))
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
BAND = "#f2f2f2"
PX = 72 / 100
LINE_W, MARKER, RING = 2 * PX, 7 * PX, 1.5 * PX

FIRST_Q, LAST_Q = (2015, 3), (2026, 3)  # finished quarters only (data to 2026-11)
# Unflagged automated traffic on desktop (JavaScript/C++ up to 6x): shade it.
BOT_WINDOWS = [((2020, 4), (2021, 1)), ((2021, 3), (2023, 3))]


def monthly(folder, title):
    with open(os.path.join(RAW, folder, title + ".json"), encoding="utf-8") as f:
        return {i["timestamp"][:6]: i["views"] for i in json.load(f)["items"]}


def quarters():
    y, q = FIRST_Q
    while (y, q) <= LAST_Q:
        yield y, q
        y, q = (y + 1, 1) if q == 4 else (y, q + 1)


def to_quarters(m):
    out = {}
    for y, q in quarters():
        months = [f"{y}{3 * (q - 1) + i:02d}" for i in (1, 2, 3)]
        vals = [m.get(k) for k in months]
        known = [v for v in vals if v is not None]
        # One gap in the API (C++ 2019-05): fill with the quarter's mean month.
        out[(y, q)] = sum(known) * 3 / len(known)
    return out


def qx(yq):  # quarter midpoint as a decimal year
    return yq[0] + (yq[1] - 1) / 4 + 0.125


def style_axes(ax):
    ax.set_facecolor("white")
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(AXIS)
    ax.spines["bottom"].set_linewidth(1 * PX)
    ax.grid(axis="y", color=GRID, linewidth=1 * PX, linestyle="-")
    ax.set_axisbelow(True)
    ax.tick_params(colors=INK2, labelsize=12, length=0, pad=6)
    for a, b in BOT_WINDOWS:
        ax.axvspan(qx(a) - 0.125, qx(b) + 0.125, color=BAND, zorder=0, linewidth=0)
    ax.set_xlim(2015.3, 2028.3)
    ax.set_xticks(range(2016, 2027, 2))


def place_end_labels(ax, ends, min_gap, key=lambda v: v):
    """Label a line end only if no other end sits within min_gap (in key space)."""
    for lang, x, y in ends:
        if not any(abs(key(y) - key(y2)) < min_gap for l2, _, y2 in ends if l2 != lang):
            ax.annotate(lang, (x, y), xytext=(10, 0), textcoords="offset points",
                        va="center", ha="left", fontsize=12, color=INK)


def line(ax, xs, ys, color, marker, **kw):
    ax.plot(xs, ys, color=color, linewidth=LINE_W, marker=marker, markersize=MARKER,
            markeredgecolor="white", markeredgewidth=RING, solid_joinstyle="round",
            solid_capstyle="round", zorder=3, **kw)


def compact(v, _=None):
    return f"{v / 1e6:.1f}M" if v >= 1e6 else f"{v / 1e3:.0f}K"


def main():
    import math
    q = {l: to_quarters(monthly("user", TITLES[l])) for l in LANGS}
    mob = {}
    for l in LANGS:
        w = monthly("user-mobile-web", TITLES[l])
        a = monthly("user-mobile-app", TITLES[l])
        mob[l] = to_quarters({k: w.get(k, 0) + a.get(k, 0) for k in set(w) | set(a)})
    qs = list(quarters())
    xs = [qx(k) for k in qs]
    total = [sum(q[l][k] for l in LANGS) for k in qs]
    mtotal = [sum(mob[l][k] for l in LANGS) for k in qs]

    print("quarter  " + " ".join(f"{l:>10}" for l in LANGS) + "      total  mobile")
    for k, t, mt in zip(qs, total, mtotal):
        print(f"{k[0]}Q{k[1]}   " + " ".join(f"{q[l][k]:10.0f}" for l in LANGS) + f" {t:10.0f} {mt:7.0f}")

    plt.rcParams["font.family"] = ["Segoe UI", "DejaVu Sans"]
    fig = plt.figure(figsize=(16, 15), dpi=100)
    fig.patch.set_facecolor("white")
    gs = fig.add_gridspec(2, 2, height_ratios=[1, 1], hspace=0.22, wspace=0.14)
    ax_a, ax_b, ax_c = fig.add_subplot(gs[0, 0]), fig.add_subplot(gs[0, 1]), fig.add_subplot(gs[1, :])

    # (a) raw views, log
    style_axes(ax_a)
    ends = []
    for l in LANGS:
        ys = [q[l][k] for k in qs]
        line(ax_a, xs, ys, COLORS[l], MARKERS[l])
        ends.append((l, xs[-1], ys[-1]))
    ax_a.set_yscale("log")
    ax_a.set_ylim(2e4, 4e6)
    ax_a.yaxis.set_major_formatter(FuncFormatter(compact))
    ax_a.yaxis.set_minor_formatter(FuncFormatter(lambda v, _: ""))
    place_end_labels(ax_a, ends, min_gap=0.09, key=math.log10)
    ax_a.set_title("(a) Views per quarter, log scale", loc="left", fontsize=14, color=INK, pad=10)

    # (b) share among the five
    style_axes(ax_b)
    ends = []
    for l in LANGS:
        ys = [100 * q[l][k] / t for k, t in zip(qs, total)]
        line(ax_b, xs, ys, COLORS[l], MARKERS[l])
        ends.append((l, xs[-1], ys[-1]))
    ax_b.set_ylim(0, 70)
    ax_b.yaxis.set_major_locator(MultipleLocator(10))
    ax_b.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:.0f}%"))
    place_end_labels(ax_b, ends, min_gap=3.0)
    ax_b.set_title("(b) Share among the five", loc="left", fontsize=14, color=INK, pad=10)

    # (c) total of the five
    style_axes(ax_c)
    line(ax_c, xs, total, INK2, "o")
    line(ax_c, xs, mtotal, COLORS["Python"], "s")
    ax_c.annotate("All access", (xs[-1], total[-1]), xytext=(10, 0), textcoords="offset points",
                  va="center", ha="left", fontsize=12, color=INK)
    ax_c.annotate("Mobile only\n(bot-resistant)", (xs[-1], mtotal[-1]), xytext=(10, 0),
                  textcoords="offset points", va="center", ha="left", fontsize=12, color=INK)
    ax_c.set_ylim(0, 6.5e6)
    ax_c.yaxis.set_major_locator(MultipleLocator(1e6))
    ax_c.yaxis.set_major_formatter(FuncFormatter(lambda v, _: "0" if v == 0 else compact(v)))
    ax_c.set_xlim(2015.3, 2027.6)
    i25, i26 = qs.index((2025, 3)), qs.index((2026, 3))
    yoy = 100 * (total[i26] / total[i25] - 1)
    myoy = 100 * (mtotal[i26] / mtotal[i25] - 1)
    ax_c.annotate(f"2025Q3 to 2026Q3: {yoy:+.0f}% all, {myoy:+.0f}% mobile", (xs[i26], 2.3e6),
                  ha="right", va="bottom",
                  fontsize=11, color=INK2, style="italic")
    ax_c.text(2018.4, 3.2e6,
              "Shaded quarters: unflagged bot traffic on desktop\n(JavaScript and C++ up to 6x normal)",
              ha="center", va="top", fontsize=11, color=INK2, style="italic")
    ax_c.set_title("(c) Total views per quarter, sum of the five", loc="left", fontsize=14,
                   color=INK, pad=10)

    handles = [Line2D([], [], color=COLORS[l], linewidth=LINE_W, marker=MARKERS[l],
                      markersize=MARKER, markeredgecolor="white", markeredgewidth=RING, label=l)
               for l in LANGS]
    fig.suptitle("English Wikipedia pageviews for five language articles, 2015Q3 to 2026Q3",
                 x=0.04, y=0.975, ha="left", fontsize=18, color=INK)
    fig.text(0.04, 0.945, "Wikimedia REST API, monthly, all access, agent=user, summed to finished "
             "quarters. Redirects (Golang, Javascript) excluded: under 5% of views.",
             ha="left", fontsize=12, color=INK2)
    fig.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.035, 0.935), ncol=5,
               frameon=False, fontsize=12, labelcolor=INK, handlelength=2.2, columnspacing=1.4)
    fig.subplots_adjust(left=0.06, right=0.95, top=0.885, bottom=0.04)
    fig.savefig(os.path.join(OUT, "wiki.png"), facecolor="white")


main()
