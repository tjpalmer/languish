// Merges the data files into the site's data, printed as JSON (npm run merge
// writes it to src/data.json). Two kinds of data go in:
//
// - counts.json, from counts.ts: GitHub issue and PR search counts per
//   language and quarter. A missing value (null, or no row) wasn't fetched
//   yet, so it stays missing rather than zero.
// - ig.json, from ig.ts: GitHub Innovation Graph developers per language and
//   quarter, summed over economies. Only languages in keys.csv are kept, and
//   a missing value stays missing.
// - snapshots/YYYYQN.json, from snapshot.ts: GitHub repos with 5+ stars
//   last pushed in the quarter, one file per quarter. A quarter without a
//   file stays missing.
// - The old GH Archive and Stack Overflow files, no longer updated. Those
//   list only nonzero counts, so a missing value there is zero.
//
// The output, with each metric's values aligned to its own range:
//
//   dates: every quarter shown, 2011Q1 to the last finished one with data
//   metrics: { key: { start, end, zero? } }, new metrics first; zero means
//     missing values count as zero
//   values: { metric: { language: (count | null)[] } }
//   translations: keys.csv's name and link columns, as a table

import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

const DIR = "./scripts/data";
const START = "2011Q1";

// Old files, by site metric key. The keys stay as they were, so old
// permalinks still name these.
const OLD_FILES = {
  issues: "gh-issue-event.json",
  pulls: "gh-pull-request.json",
  stars: "gh-star-event.json",
  soQuestions: "so-tags.json",
} as { [key: string]: string };

// counts.json columns by site metric key. The raw counts get new keys,
// since the old data already has "issues".
const NEW_COLUMNS = {
  issuesCommented: "issuesCommented",
  prsCommented: "prsCommented",
  issuesDiscussed: "issuesDiscussed",
  prsDiscussed: "prsDiscussed",
  issuesAll: "issues",
  prsAll: "prs",
} as { [key: string]: string };

// A quarter of a new metric counts only when at least this share of the
// collected languages in keys.csv have a value, so a quarter the fetch is
// still on, or a trial fetch of a few languages, doesn't show as shares.
const MIN_COVERAGE = 0.98;

// Old names in the old data mapped to keys in keys.csv, which are GitHub's
// current Linguist names. Sass and SCSS are separate keys but one line here.
let canonicalNames = {
  "AL Code": "AL",
  ASP: "Classic ASP",
  BlitzBasic: "BlitzMax",
  Bro: "Zeek",
  Coq: "Rocq Prover",
  "Csound Document": "Csound",
  "Csound Score": "Csound",
  Cucumber: "Gherkin",
  Delphi: "Pascal",
  DOT: "Graphviz (DOT)",
  FORTRAN: "Fortran",
  FreeBasic: "FreeBASIC",
  Groff: "Roff",
  Mathematica: "Wolfram Language",
  Matlab: "MATLAB",
  Nimrod: "Nim",
  PAWN: "Pawn",
  Perl6: "Raku",
  "Perl 6": "Raku",
  "Ragel in Ruby Host": "Ragel",
  REALbasic: "Xojo",
  SaltStack: "Salt",
  Sass: "Sass/SCSS",
  SCSS: "Sass/SCSS",
  "Vim Script": "Vim script",
  VimL: "Vim script",
  "Visual Basic": "Visual Basic .NET",
  wdl: "WDL",
} as { [name: string]: string };

type Value = number | null;
// Values by language, then by date.
type Series = Map<string, Map<string, Value>>;

interface MetricRange {
  start: string;
  end: string;
  zero?: 1;
}

function main() {
  let keys = readCsv(join(DIR, "keys.csv"));
  let collected = keys.rows.filter(
    (row) => row[keys.keys.indexOf("collect")] !== "no",
  ).length;
  let last = lastFinishedQuarter();
  let metrics = {} as { [key: string]: MetricRange };
  let values = {} as { [key: string]: { [name: string]: Value[] } };
  let add = (key: string, series: Series, dates: string[], zero: boolean) => {
    dates = dates.filter((date) => date >= START && date <= last).sort();
    if (!dates.length) return;
    let range = { start: dates[0], end: dates[dates.length - 1] };
    let all = quarters(range.start, range.end);
    let kept = new Set(dates);
    let out = {} as { [name: string]: Value[] };
    for (let [name, byDate] of series) {
      let list = all.map((date) =>
        kept.has(date) ? (byDate.get(date) ?? (zero ? 0 : null)) : null,
      );
      // Leave out languages with nothing here, to keep the data small.
      if (list.some((value) => value)) out[name] = list;
    }
    metrics[key] = zero ? { ...range, zero: 1 } : range;
    values[key] = out;
  };
  // New counts, with each quarter kept only when it's nearly complete.
  let counts = JSON.parse(readFileSync(join(DIR, "counts.json")).toString());
  for (let [key, column] of Object.entries(NEW_COLUMNS)) {
    let index = counts.keys.indexOf(column);
    if (index < 0) continue;
    let series = newSeries();
    let have = new Map<string, number>();
    for (let row of counts.rows) {
      let value = row[index] as Value;
      if (value == null) continue;
      have.set(row[1], (have.get(row[1]) ?? 0) + 1);
      addValue(series, row[0], row[1], value);
    }
    let dates = [...have]
      .filter(([, count]) => count >= MIN_COVERAGE * collected)
      .map(([date]) => date);
    // Shown names that merge keys, like Sass/SCSS, need every part.
    dropPartial(series, counts.rows, index);
    add(key, series, dates, false);
  }
  // Innovation Graph developers, for languages in keys.csv.
  let igFile = join(DIR, "ig.json");
  if (existsSync(igFile)) {
    let ig = JSON.parse(readFileSync(igFile).toString());
    let known = new Set(keys.rows.map((row) => row[0]));
    let series = newSeries();
    let dates = new Set<string>();
    for (let [name, date, value] of ig.rows) {
      if (!known.has(name) && !known.has(canonicalNames[name])) continue;
      dates.add(date);
      addValue(series, name, date, value);
    }
    add("igDevelopers", series, [...dates], false);
    // Three significant digits are plenty for shares and keep the data small.
    for (let list of Object.values(values.igDevelopers ?? {})) {
      list.forEach((value, index) => {
        if (value) list[index] = Number(value.toPrecision(3));
      });
    }
  }
  // Quarterly snapshots of active starred repos, one file per quarter.
  let snapDir = join(DIR, "snapshots");
  if (existsSync(snapDir)) {
    let series = newSeries();
    let dates = [] as string[];
    for (let file of readdirSync(snapDir)) {
      if (!/^\d{4}Q[1-4]\.json$/.test(file)) continue;
      let snap = JSON.parse(readFileSync(join(snapDir, file)).toString());
      let entries = Object.entries(snap.languages as { [name: string]: any });
      let have = entries.filter(([, item]) => item.ghStars5 != null);
      if (have.length < MIN_COVERAGE * collected) continue;
      dates.push(snap.quarter);
      for (let [name, item] of have) {
        addValue(series, name, snap.quarter, item.ghStars5);
      }
    }
    add("ghStars5", series, dates, false);
  }
  // Old data, where missing means zero.
  for (let [key, file] of Object.entries(OLD_FILES)) {
    let items = JSON.parse(
      readFileSync(join(DIR, file)).toString(),
    ) as CountString[];
    let series = newSeries();
    let dates = new Set<string>();
    for (let item of items) {
      let date = `${item.year}Q${item.quarter}`;
      dates.add(date);
      addValue(series, item.name, date, Number(item.count));
    }
    add(key, series, [...dates], true);
  }
  let end = Object.values(metrics)
    .map((range) => range.end)
    .sort()
    .pop()!;
  let tabled = {
    dates: quarters(START, end),
    metrics,
    values,
    translations: addCanonicalKeys(linkColumns(keys)),
  };
  console.log(JSON.stringify(tabled));
}

function newSeries(): Series {
  return new Map();
}

// Adds a value under its shown name, summing old names that share one.
function addValue(series: Series, name: string, date: string, value: number) {
  name = canonicalNames[name] || name;
  let byDate = series.get(name);
  if (!byDate) series.set(name, (byDate = new Map()));
  byDate.set(date, (byDate.get(date) ?? 0) + value);
}

// Clears a merged value when any of its parts is still missing, so a sum
// isn't shown short.
function dropPartial(series: Series, rows: Value[][], index: number) {
  for (let row of rows) {
    let name = row[0] as unknown as string;
    let shown = canonicalNames[name];
    if (shown && row[index] == null) {
      series.get(shown)?.set(row[1] as unknown as string, null);
    }
  }
}

// The quarter before the current one, like 2026Q3.
function lastFinishedQuarter() {
  let now = new Date();
  let quarter = Math.floor(now.getUTCMonth() / 3);
  let year = now.getUTCFullYear();
  return quarter ? `${year}Q${quarter}` : `${year - 1}Q4`;
}

function quarters(start: string, end: string) {
  let result = [];
  let [year, quarter] = start.split("Q").map(Number);
  for (let date = start; date <= end;) {
    result.push(date);
    quarter += 1;
    if (quarter > 4) {
      quarter = 1;
      year += 1;
    }
    date = `${year}Q${quarter}`;
  }
  return result;
}

// Gives a shown name that isn't a key, like Sass/SCSS, the row of the first
// key mapped to it, for its links.
function addCanonicalKeys(table: { keys: string[]; rows: string[][] }) {
  let rows = new Map(table.rows.map((row) => [row[0], row]));
  for (let [name, shown] of Object.entries(canonicalNames)) {
    let row = rows.get(name);
    if (row && !rows.has(shown)) {
      let copy = [shown, ...row.slice(1)];
      rows.set(shown, copy);
      table.rows.push(copy);
    }
  }
  return table;
}

// Only the columns the site uses.
function linkColumns(table: { keys: string[]; rows: string[][] }) {
  let names = ["key", "wikipedia", "reddit", "stackoverflow"];
  let indices = names.map((name) => table.keys.indexOf(name));
  return {
    keys: names,
    rows: table.rows.map((row) => indices.map((index) => row[index] ?? "")),
  };
}

interface CountString {
  name: string;
  year: string;
  quarter: string;
  count: string;
}

// Reads a CSV with optional double quotes, where "" in quotes is a quote.
function readCsv(name: string) {
  let content = readFileSync(name).toString();
  let rows = content
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      let values = [] as string[];
      let pattern = /\s*(?:"((?:[^"]|"")*)"|([^,]*))\s*(,|$)/y;
      while (pattern.lastIndex < line.length) {
        let match = pattern.exec(line);
        if (!match) break;
        values.push(match[1]?.replace(/""/g, '"') ?? match[2]);
        if (!match[3]) break;
      }
      return values;
    });
  return {
    keys: rows[0],
    rows: rows.slice(1),
  };
}

// Run main.
main();
