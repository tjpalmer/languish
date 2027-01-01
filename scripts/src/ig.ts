// Fetches the GitHub Innovation Graph's developers per language, summed over
// economies, into scripts/data/ig.json (npm run ig). merge.ts adds it as a
// metric. Pass a path to read an already downloaded languages.csv instead.
//
// The source (CC0-1.0) counts, per economy and quarter, the unique developers
// who pushed code in each language, leaving out cells under 100. Summing the
// economies undercounts small languages, whose cells are often left out, and
// the "EU" row, an aggregate of other rows, is skipped. Values aren't scaled
// by population. It lags about a quarter behind the GitHub search counts.

import { readFileSync, writeFileSync } from "fs";

const URL =
  "https://raw.githubusercontent.com/github/innovationgraph/main/data/languages.csv";
const OUT = "scripts/data/ig.json";

async function main() {
  let path = process.argv[2];
  let text = path
    ? readFileSync(path).toString()
    : await (await fetch(URL)).text();
  let lines = text.split(/\r?\n/).filter((line) => line.trim());
  let head = lines[0].split(",");
  let col = (name: string) => {
    let index = head.indexOf(name);
    if (index < 0) throw new Error(`no ${name} column`);
    return index;
  };
  let [pushers, language, economy, year, quarter] = [
    "num_pushers",
    "language",
    "iso2_code",
    "year",
    "quarter",
  ].map(col);
  let sums = new Map<string, number>();
  for (let line of lines.slice(1)) {
    // Fields have no quotes or commas, but check in case that changes.
    let row = line.split(",");
    if (row.length !== head.length) throw new Error(`bad row: ${line}`);
    if (row[economy] === "EU") continue;
    let key = `${row[language]}\t${row[year]}Q${row[quarter]}`;
    sums.set(key, (sums.get(key) ?? 0) + Number(row[pushers]));
  }
  let rows = [...sums]
    .map(([key, value]) => [...key.split("\t"), value])
    .sort((a, b) => String(a[0] + a[1]).localeCompare(String(b[0] + b[1])));
  let out = { keys: ["name", "date", "pushers"], rows };
  writeFileSync(OUT, "{\n" + jsonBody(out) + "\n}\n");
  console.error(`${rows.length} rows to ${OUT}`);
}

// One row per line, for readable diffs.
function jsonBody(out: { keys: string[]; rows: unknown[][] }) {
  let rows = out.rows.map((row) => "    " + JSON.stringify(row)).join(",\n");
  return `  "keys": ${JSON.stringify(out.keys)},\n  "rows": [\n${rows}\n  ]`;
}

main();
