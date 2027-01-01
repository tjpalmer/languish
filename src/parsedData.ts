import data from "./data.json";
import colorChoice from "./colors.json";
import { murmur3 } from "murmurhash-js";
import { palette } from "./palette";

// Metrics by key, in the order listed. Only those in the data are offered.
// The new GitHub search counts come first. The old ones aren't updated any
// more, but stay selectable, with keys kept for old permalinks.
const metricInfo: { [key: string]: MetricInfo } = {
  issuesCommented: {
    label: "GitHub issues (commented)",
    short: "issues (commented)",
    info: "Issues created, with at least one comment",
  },
  prsCommented: {
    label: "GitHub PRs (commented)",
    short: "PRs (commented)",
    info: "Pull requests created, with at least one comment",
  },
  issuesDiscussed: {
    label: "GitHub issues (3+ comments)",
    short: "issues (3+ comments)",
    extra: true,
  },
  prsDiscussed: {
    label: "GitHub PRs (3+ comments)",
    short: "PRs (3+ comments)",
    extra: true,
  },
  issuesAll: {
    label: "GitHub issues (all)",
    short: "issues (all)",
    extra: true,
  },
  prsAll: { label: "GitHub PRs (all)", short: "PRs (all)", extra: true },
  igDevelopers: {
    label: "GitHub developers (Innovation Graph)",
    short: "IG developers",
    info:
      "Developers who pushed code, summed over economies, from the GitHub " +
      "Innovation Graph. Lags about a quarter; undercounts small languages.",
  },
  ghStars5: {
    label: "GitHub repos, 5+ stars, active",
    short: "active repos",
    info:
      "Repositories with 5+ stars whose last push was in the quarter, " +
      "snapshotted just after each quarter ends.",
    snapshot: true,
  },
  issues: { label: "GH Archive issues", short: "GH Archive issues", old: true },
  pulls: { label: "GH Archive PRs", short: "GH Archive PRs", old: true },
  stars: { label: "GH Archive stars", short: "GH Archive stars", old: true },
  soQuestions: {
    label: "Stack Overflow questions",
    short: "SO questions",
    old: true,
  },
};

export interface MetricInfo {
  label: string;
  // For notes on the chart.
  short: string;
  info?: string;
  // Listed only on request.
  extra?: boolean;
  // No longer updated.
  old?: boolean;
  // Taken quarterly from then on, not fetchable for past quarters.
  snapshot?: boolean;
}

export interface MetricRange {
  start: string;
  end: string;
  zero?: 1;
}

type Value = number | null;

export type Keyed<Item> = {
  [key: string]: Item;
};

// Percent shares for each date, or null where missing.
export type Series = Keyed<Value[]>;

// Weights as typed, by metric key.
export type WeightTexts = Keyed<string>;
export type Weights = Keyed<number>;

export interface Translation {
  key: string;
  reddit: string;
  stackoverflow: string;
  wikipedia: string;
}

interface Data {
  dates: string[];
  metrics: Keyed<MetricRange>;
  values: Keyed<Keyed<Value[]>>;
  translations: { keys: string[]; rows: string[][] };
}

const tables = data as unknown as Data;

export const dates = tables.dates;

// Available metrics, in display order.
export const metricKeys = Object.keys(metricInfo).filter(
  (key) => tables.metrics[key],
);
export const metrics = Object.fromEntries(
  metricKeys.map((key) => [
    key,
    { ...metricInfo[key], ...tables.metrics[key] },
  ]),
) as Keyed<MetricInfo & MetricRange>;

// Each metric starts at weight 1, with only commented issues switched on.
export const defaultWeights: Weights = Object.fromEntries(
  metricKeys.map((key) => [key, 1]),
);
export const defaultOn = new Set(["issuesCommented"]);

// Weights as typed, with metrics switched off counted as 0.
export function weightsOn(texts: WeightTexts, on: Set<string>): Weights {
  const parsed = parseWeights(texts);
  return Object.fromEntries(
    metricKeys.map((key) => [key, on.has(key) ? parsed[key] : 0]),
  );
}

// Shares by metric, and whether each metric has data for each date.
const shares = {} as Keyed<Series>;
const hasData = {} as Keyed<boolean[]>;
export const names = new Set<string>();

function makeShares() {
  for (const key of metricKeys) {
    for (const name of Object.keys(tables.values[key])) names.add(name);
  }
  for (const key of metricKeys) {
    const range = tables.metrics[key];
    const offset = dates.indexOf(range.start);
    const byName = tables.values[key];
    const sums = dates.map(() => 0);
    const seen = dates.map(() => false);
    for (const values of Object.values(byName)) {
      values.forEach((value, index) => {
        if (value != null) {
          sums[offset + index] += value;
          seen[offset + index] = true;
        }
      });
    }
    // Missing is zero inside the range for old data, but missing for new.
    const fill = range.zero ? 0 : null;
    const inRange = (index: number) =>
      dates[index] >= range.start && dates[index] <= range.end;
    hasData[key] = dates.map(
      (_, index) =>
        (range.zero ? inRange(index) : seen[index]) && !!sums[index],
    );
    const series: Series = {};
    for (const name of names) {
      const values = byName[name];
      if (!values && !range.zero) continue;
      series[name] = dates.map((_, index) => {
        if (!hasData[key][index]) return null;
        const value = values?.[index - offset] ?? fill;
        return value == null ? null : (100 * value) / sums[index];
      });
    }
    shares[key] = series;
  }
}

// The weighted metrics with data for each date.
export function activeMetrics(weights: Weights) {
  const weighted = metricKeys.filter((key) => weights[key] > 0);
  return dates.map((_, index) => weighted.filter((key) => hasData[key][index]));
}

// One metric's shares, or for "mean" the weighted mean of shares. Each date
// averages only the metrics with data there, with their weights scaled to
// add to 1, so a metric starting or stopping doesn't pull others down.
export function seriesFor(metric: string, weights: Weights): Series {
  if (metric !== "mean") return shares[metric] ?? {};
  const active = activeMetrics(weights);
  const result: Series = {};
  for (const name of names) {
    let any = false;
    const values = dates.map((_, index) => {
      let sum = 0;
      let total = 0;
      for (const key of active[index]) {
        const share = shares[key][name]?.[index];
        if (share != null) {
          sum += weights[key] * share;
          total += weights[key];
        }
      }
      if (!total) return null;
      any = true;
      return sum / total;
    });
    if (any) result[name] = values;
  }
  return result;
}

export function parseWeights(texts: WeightTexts): Weights {
  return Object.fromEntries(
    metricKeys.map((key) => {
      let parsed = parseFloat(texts[key]);
      if (isNaN(parsed)) {
        parsed = 0;
      }
      return [key, parsed];
    }),
  );
}

export function stringifyWeights(numbers: Weights): WeightTexts {
  return Object.fromEntries(
    Object.entries(numbers).map(([key, value]) => [key, value.toString()]),
  );
}

// A palette slot by name, with the seed scripts/src/colors.ts picked.
function chooseSlot(name: string) {
  return palette[murmur3(name, colorChoice.seed) % palette.length];
}

makeShares();

const colors = Object.fromEntries(
  [...names].map((name) => [name, chooseSlot(name).color]),
) as Keyed<string>;

// Text color on each language's color.
const inks = Object.fromEntries(
  [...names].map((name) => [name, chooseSlot(name).ink]),
) as Keyed<string>;

const translations = Object.fromEntries(
  tables.translations.rows.map((row) => [
    row[0],
    Object.fromEntries(
      tables.translations.keys.map((key, index) => [key, row[index]]),
    ) as unknown as Translation,
  ]),
) as Keyed<Translation>;

export { colors, inks, translations };
