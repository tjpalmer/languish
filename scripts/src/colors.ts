// Picks the seed that hashes languages to color slots, and writes it to
// src/colors.json. Run after each data update (npm run colors, which merges
// first). Each language's slot is murmur3(name, seed) % slots, so colors
// follow the language, not its rank.
//
// The current seed is kept while the default view's languages (the top ones
// by the default metric at the latest quarter, one per slot) still all have
// different slots. Otherwise, or with --search, seeds are tried in order and
// the best kept: first, all top languages on different slots; then, among
// pairs of their lines that come within CLOSE points of each other at some
// quarter, the least distinct pair as distinct as can be. Distinct means the
// worst OKLab ΔE of normal, protan and deutan vision. Other languages may
// share slots.

import { readFileSync, writeFileSync } from "fs";
import murmur from "murmurhash-js";
import { palette } from "../../src/palette.ts";

const DATA = "src/data.json";
const OUT = "src/colors.json";
const METRIC = "issuesCommented";
// Percentage points.
const CLOSE = 1;
const SEEDS = 200000;

interface Data {
  dates: string[];
  metrics: { [key: string]: { start: string; end: string } };
  values: { [key: string]: { [name: string]: (number | null)[] } };
}

function main() {
  let search = process.argv.includes("--search");
  let data = JSON.parse(readFileSync(DATA).toString()) as Data;
  let shares = sharesOf(data.values[METRIC]);
  let top = topNames(shares, palette.length);
  let distances = palette.map((a) =>
    palette.map((b) => distance(a.color, b.color)),
  );
  // Pairs of top languages whose lines come close.
  let close = [] as [string, string][];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      let [a, b] = [shares[top[i]], shares[top[j]]];
      let gap = Math.min(
        ...a.map((value, k) =>
          value == null || b[k] == null ? Infinity : Math.abs(value - b[k]),
        ),
      );
      if (gap < CLOSE) close.push([top[i], top[j]]);
    }
  }
  // The worst close pair's distance, or -1 if top languages share a slot.
  let score = (seed: number) => {
    let slots = new Map(top.map((name) => [name, slot(name, seed)]));
    if (new Set(slots.values()).size < top.length) return -1;
    let worst = Infinity;
    for (let [a, b] of close) {
      worst = Math.min(worst, distances[slots.get(a)!][slots.get(b)!]);
    }
    return worst;
  };
  let old = JSON.parse(readFileSync(OUT).toString()) as { seed: number };
  let seed = old.seed;
  if (search || score(seed) < 0) {
    let best = -1;
    for (let candidate = 0; candidate < SEEDS; candidate++) {
      let value = score(candidate);
      if (value > best) [best, seed] = [value, candidate];
    }
    if (best < 0) throw new Error(`no seed below ${SEEDS} fits`);
  }
  // The top languages' colors, to review in diffs.
  let colors = top.map((name) => [name, palette[slot(name, seed)].color]);
  let out = { seed, top: Object.fromEntries(colors) };
  writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.error(
    `seed ${seed} (was ${old.seed}): ${close.length} close pairs,` +
      ` worst ΔE ${score(seed).toFixed(1)}`,
  );
}

function slot(name: string, seed: number) {
  return murmur.murmur3(name, seed) % palette.length;
}

// Percent shares by language, as the site computes them.
function sharesOf(values: { [name: string]: (number | null)[] }) {
  let length = Object.values(values)[0].length;
  let sums = Array.from({ length }, (_, index) =>
    Object.values(values).reduce((sum, list) => sum + (list[index] ?? 0), 0),
  );
  return Object.fromEntries(
    Object.entries(values).map(([name, list]) => [
      name,
      list.map((value, index) =>
        value == null || !sums[index] ? null : (100 * value) / sums[index],
      ),
    ]),
  );
}

// The top languages at the last quarter with data.
function topNames(
  shares: { [name: string]: (number | null)[] },
  count: number,
) {
  let lists = Object.values(shares);
  let last = lists[0].length - 1;
  while (last > 0 && lists.every((list) => list[last] == null)) last -= 1;
  return Object.keys(shares)
    .sort((a, b) => (shares[b][last] ?? 0) - (shares[a][last] ?? 0))
    .slice(0, count);
}

// Color distance: the smallest OKLab ΔE (×100) of normal, protan and deutan
// vision, with Machado et al. (2009) simulation at full severity, as in the
// dataviz palette validator.
function distance(a: string, b: string) {
  return Math.min(
    ...[undefined, PROTAN, DEUTAN].map((matrix) => {
      let [x, y] = [oklab(linear(a), matrix), oklab(linear(b), matrix)];
      return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    }),
  );
}

const PROTAN = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];
const DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

function linear(hex: string) {
  return [1, 3, 5].map((index) => {
    let value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
}

function oklab(rgb: number[], matrix?: number[][]) {
  if (matrix) {
    rgb = matrix.map((row) =>
      Math.max(
        0,
        Math.min(1, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]),
      ),
    );
  }
  let [r, g, b] = rgb;
  let l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  let m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  let s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

main();
