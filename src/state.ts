import { objectEntries } from "./helpers";
import {
  colors,
  CoreMetricTexts,
  defaultWeights,
  entries,
  Metrics,
  parseWeights,
  putMean,
  stringifyWeights,
  sums,
} from "./parsedData";
import { createSignal } from "solid-js";

export type Scale = "linear" | "log";

export interface Lang {
  name: string;
  rank: number;
  color: string;
  diff: number;
}

function constructList(metric: keyof Metrics): Lang[] {
  const getRanks = (offset = 1) => {
    const counts = objectEntries(entries)
      .map(([name, stats]) => ({
        name,
        value: stats.slice(-offset)[0][metric],
      }))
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

  // Offset 1 vs offset 5 quarters is 1 year back.
  const currentRanks = getRanks();
  const oldRanks = getRanks(5);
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
    diff:
      Math.min(oldRanksMap[ele.name], worstRank) -
      Math.min(ele.rank, worstRank),
  }));
}

function topNames(langList: Lang[]) {
  // mark top 10 as selected
  return new Set(langList.slice(0, 10).map((lang) => lang.name));
}

// Initial state, including any permalink settings from the url hash.
function initialState() {
  let metric: keyof Metrics = "mean";
  let weights = stringifyWeights(defaultWeights);
  let scale: Scale = "linear";
  let trimmed = false;
  let langList = constructList(metric);
  let selected = topNames(langList);
  // do it only if theres any hash in uri
  if (window.location.hash) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    // set the url's metric only if it exists
    metric = (params.get("y") as keyof Metrics) || metric;
    const weightsText = params.get("weights");
    if (weightsText) {
      weights = Object.fromEntries(
        new URLSearchParams(weightsText),
      ) as CoreMetricTexts;
      putMean({ entries, sums, weights: parseWeights(weights) });
    }
    scale = (params.get("yscale") as Scale) || scale;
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
    langList = constructList(metric);
    trimmed = true;
  }
  return { metric, weights, scale, trimmed, langList, selected };
}

const init = initialState();

export const [searchTerm, setSearchTerm] = createSignal("");
export const [trimmed, setTrimmed] = createSignal(init.trimmed);
export const [metricsAreExpanded, setMetricsAreExpanded] = createSignal(false);
export const [metric, setMetric] = createSignal(init.metric);
export const [scale, setScale] = createSignal(init.scale);
export const [langList, setLangList] = createSignal(init.langList);
export const [selectedLangs, setSelectedLangs] = createSignal(init.selected);
export const [highlighted, setHighlighted] = createSignal<string>();
export const [weights, setWeights] = createSignal(init.weights);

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

export function changeMetric(next: keyof Metrics) {
  setMetric(next);
  setLangList(constructList(next));
  wipeHash();
}

export function changeScale(next: Scale) {
  setScale(next);
  wipeHash();
}

export function changeWeight(key: keyof Metrics, value: string) {
  const next = { ...weights(), [key]: value };
  setWeights(next);
  putMean({ entries, sums, weights: parseWeights(next) });
  setLangList(constructList(metric()));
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
