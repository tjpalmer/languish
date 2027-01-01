import {
  colors,
  dates,
  defaultOn,
  inks,
  defaultWeights,
  metricKeys,
  metrics,
  parseWeights,
  Series,
  seriesFor,
  stringifyWeights,
  WeightTexts,
  weightsOn,
} from "./parsedData";
import { createSignal } from "solid-js";

export type Scale = "linear" | "log";

// Inclusive date indices in view, or undefined for the full range.
export type Range = [number, number] | undefined;

// As "2015Q1-2020Q4" for links, or undefined for the full range.
export function rangeText(range: Range) {
  return range && `${dates[range[0]]}-${dates[range[1]]}`;
}

function parseRange(text: string | null): Range {
  const [start, end] = (text ?? "").split("-").map((d) => dates.indexOf(d));
  return start >= 0 && end > start ? [start, end] : undefined;
}

export interface Lang {
  name: string;
  rank: number;
  color: string;
  ink: string;
  diff: number;
}

// The last date with data in the series, or -1.
export function lastIndex(series: Series) {
  let last = -1;
  for (const values of Object.values(series)) {
    for (let index = values.length - 1; index > last; index -= 1) {
      if (values[index] != null) {
        last = index;
        break;
      }
    }
  }
  return last;
}

// The date indices ranks use: the window's last date with data, and a year
// (4 quarters) before it, or the window's start if that's later.
export function rankIndices(series: Series, range: Range) {
  const [lo, hi] = range ?? [0, dates.length - 1];
  const end = Math.min(hi, lastIndex(series));
  const old = end - 4 >= lo || lo >= end ? end - 4 : lo;
  return [end, old];
}

// Ranks languages at the view's last date with data, leaving out those with
// none anywhere.
function constructList(series: Series, range: Range): Lang[] {
  const [last, then] = rankIndices(series, range);
  const names = Object.keys(series).filter((name) =>
    series[name].some((value) => value),
  );
  const getRanks = (index: number) => {
    const counts = names
      .map((name) => ({ name, value: series[name][index] ?? 0 }))
      .sort((a, b) => b.value - a.value);

    let currRank: number;
    const ranks = counts.map(({ name, value }, i) => {
      let rank: number;

      // edge case for first element
      // if theres a tie, dont increment the rank
      if (i === 0) {
        rank = 1;
      } else if (counts[i - 1].value === value) {
        rank = currRank;
      } else {
        rank = currRank + 1;
      }
      currRank = rank;

      return {
        name,
        rank,
      };
    });

    return ranks;
  };

  const currentRanks = getRanks(last);
  if (!currentRanks.length) return [];
  const oldRanks = getRanks(then);
  const oldRanksMap: { [k: string]: number } = oldRanks.reduce(
    (prev, curr) => ({ ...prev, [curr.name]: curr.rank }),
    {},
  );

  const worstRank = Math.min(
    oldRanks[oldRanks.length - 1].rank,
    currentRanks[currentRanks.length - 1].rank,
  );

  return currentRanks.map((ele) => ({
    ...ele,
    color: colors[ele.name],
    ink: inks[ele.name],
    diff:
      Math.min(oldRanksMap[ele.name], worstRank) -
      Math.min(ele.rank, worstRank),
  }));
}

function topNames(langList: Lang[]) {
  // mark top 10 as selected
  return new Set(langList.slice(0, 10).map((lang) => lang.name));
}

function computeSeries(metric: string, weights: WeightTexts, on: Set<string>) {
  return seriesFor(metric, weightsOn(weights, on));
}

// Initial state, including any permalink settings from the url hash.
function initialState() {
  let metric = "mean";
  let weights = stringifyWeights(defaultWeights);
  let on = defaultOn;
  let scale: Scale = "linear";
  let trimmed = false;
  let range: Range;
  let series = computeSeries(metric, weights, on);
  let langList = constructList(series, range);
  let selected = topNames(langList);
  // do it only if theres any hash in uri
  if (window.location.hash) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    // set the url's metric only if it exists
    const y = params.get("y");
    if (y && (y === "mean" || metrics[y])) metric = y;
    const weightsText = params.get("weights");
    if (weightsText) {
      // Metrics a link doesn't name, such as new ones in an old link, get 0.
      weights = stringifyWeights(
        parseWeights(Object.fromEntries(new URLSearchParams(weightsText))),
      );
      // Old links have no on list: there, metrics weighted above 0 are on.
      const onText = params.get("on");
      on = new Set(
        onText != null
          ? onText.split(",").filter((key) => metricKeys.includes(key))
          : metricKeys.filter((key) => parseWeights(weights)[key] > 0),
      );
    }
    scale = (params.get("yscale") as Scale) || scale;
    range = parseRange(params.get("x"));
    series = computeSeries(metric, weights, on);
    langList = constructList(series, range);
    // set the names if they exist
    const names = new Set(params.get("names")?.split(","));
    if (names.size !== 0) {
      // the url stores the lower case version but the state requires the
      // original name
      selected = new Set(
        langList
          .filter((lang) => names.has(lang.name.toLowerCase()))
          .map((lang) => lang.name),
      );
    }
    trimmed = true;
  }
  return {
    metric,
    weights,
    on,
    scale,
    trimmed,
    range,
    series,
    langList,
    selected,
  };
}

const init = initialState();

export const [searchTerm, setSearchTerm] = createSignal("");
export const [trimmed, setTrimmed] = createSignal(init.trimmed);
export const [metricsAreExpanded, setMetricsAreExpanded] = createSignal(false);
export const [metric, setMetric] = createSignal(init.metric);
export const [scale, setScale] = createSignal(init.scale);
export const [series, setSeries] = createSignal(init.series);
export const [langList, setLangList] = createSignal(init.langList);
export const [selectedLangs, setSelectedLangs] = createSignal(init.selected);
export const [highlighted, setHighlighted] = createSignal<string>();
export const [weights, setWeights] = createSignal(init.weights);
// Metrics in the mean; those off count as weight 0 but keep their weights.
export const [metricsOn, setMetricsOn] = createSignal(init.on);
// The weights the mean uses.
export const usedWeights = () => weightsOn(weights(), metricsOn());
export const [range, setRange] = createSignal<Range>(init.range);
// Earlier ranges, for going back; a permalink's range starts with full.
let rangeStack: Range[] = init.range ? [undefined] : [];

// Ranks follow the view.
function view(next: Range) {
  setRange(next);
  setLangList(constructList(series(), next));
  wipeHash();
}

export function zoomTo(next: [number, number]) {
  rangeStack.push(range());
  view(next);
}

export function zoomBack() {
  if (!range()) return;
  view(rangeStack.pop());
}

export function zoomFull() {
  rangeStack = [];
  view(undefined);
}

export function updateSearchTerm(term: string) {
  setSearchTerm(term);
  setTrimmed(false);
}

export function toggleTrimmed() {
  setSearchTerm("");
  setTrimmed(!trimmed());
}

export function toggleMetricsAreExpanded() {
  setMetricsAreExpanded(!metricsAreExpanded());
}

export function emptyList() {
  setSelectedLangs(new Set<string>());
  wipeHash();
}

export function resetList() {
  setSelectedLangs(topNames(langList()));
  setSearchTerm("");
  wipeHash();
}

// Takes the new values, since signal reads see writes only after a flush.
function updateSeries(metric: string, weights: WeightTexts, on: Set<string>) {
  const next = computeSeries(metric, weights, on);
  setSeries(() => next);
  setLangList(constructList(next, range()));
}

export function changeMetric(next: string) {
  setMetric(next);
  updateSeries(next, weights(), metricsOn());
  wipeHash();
}

export function changeScale(next: Scale) {
  setScale(next);
  wipeHash();
}

export function changeWeight(key: string, value: string) {
  const next = { ...weights(), [key]: value };
  // Typing a weight above 0 switches the metric on.
  let on = metricsOn();
  if (!on.has(key) && parseFloat(value) > 0) on = new Set([...on, key]);
  setWeights(next);
  setMetricsOn(on);
  updateSeries(metric(), next, on);
  wipeHash();
}

export function toggleMetricOn(key: string) {
  const on = new Set(metricsOn());
  let next = weights();
  if (on.has(key)) {
    on.delete(key);
  } else {
    on.add(key);
    // A weight of 0, as old links give, would leave it doing nothing.
    if (!(parseFloat(next[key]) > 0)) next = { ...next, [key]: "1" };
  }
  setWeights(next);
  setMetricsOn(on);
  updateSeries(metric(), next, on);
  wipeHash();
}

export function toggleSelected(name: string) {
  const next = new Set(selectedLangs());
  if (next.has(name)) {
    next.delete(name);
  } else {
    next.add(name);
  }
  setSelectedLangs(next);
  wipeHash();
}

function wipeHash() {
  window.history.replaceState(null, "", " ");
}
