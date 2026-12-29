// Fetch per-language, per-quarter counts from GitHub search into
// scripts/data/counts.json. No dependencies; run with plain node:
//
//   node scripts/src/counts.ts [options]      (or: npm run counts -- [options])
//
// Options:
//   --langs Python,Go       languages to fetch (default: every key in keys.csv)
//   --langs-file FILE       CSV whose first column lists languages (header row
//                           skipped); default scripts/data/keys.csv
//   --years 2008-2026       years, as a range or list (default: 2008 on)
//   --quarters 1,3          quarters within each year (default: 1-4)
//   --metrics prs,issues    metrics to fetch (default: all in METRICS)
//   --out FILE              data file (default: scripts/data/counts.json)
//   --refetch               fetch the selected values again and replace them
//                           (after a query changes); a stopped refetch starts
//                           over, so narrow it with the options above
//   --dry-run               list what would be fetched, then stop
//
// Set GITHUB_TOKEN for 30 search requests a minute instead of 10. Only
// finished quarters are fetched. Without --refetch, values already in the
// data file are kept and skipped, so a run can be stopped and restarted at
// any time.

import fs from "node:fs";

// Bot accounts left out of every count. Renovate also opens Dependency
// Dashboard issues, so issues exclude them too. GoogleCodeExporter filed
// millions of issues for projects moved from Google Code in 2015-2016.
const NO_BOTS =
  "-author:app/dependabot -author:app/renovate -author:GoogleCodeExporter";

// One entry per count. {lang}, {from} and {to} are filled in per value.
const METRICS = [
  {
    name: "prs",
    query: `is:pr language:{lang} created:{from}..{to} ${NO_BOTS}`,
  },
  {
    name: "issues",
    query: `is:issue language:{lang} created:{from}..{to} ${NO_BOTS}`,
  },
  // The same, counting only those with at least one comment.
  {
    name: "prsCommented",
    query: `is:pr language:{lang} created:{from}..{to} comments:>0 ${NO_BOTS}`,
  },
  {
    name: "issuesCommented",
    query: `is:issue language:{lang} created:{from}..{to} comments:>0 ${NO_BOTS}`,
  },
  // And with at least three comments: some discussion, not just a reply.
  {
    name: "prsDiscussed",
    query: `is:pr language:{lang} created:{from}..{to} comments:>2 ${NO_BOTS}`,
  },
  {
    name: "issuesDiscussed",
    query: `is:issue language:{lang} created:{from}..{to} comments:>2 ${NO_BOTS}`,
  },
];

const TOKEN = process.env.GITHUB_TOKEN;
const GAP_MS = TOKEN ? 2100 : 8000;
const RETRIES = 5;
const FIRST_YEAR = 2008;

interface Table {
  keys: string[];
  rows: (string | number | null)[][];
}

interface Options {
  langs: string[];
  years: number[];
  quarters: number[];
  metrics: typeof METRICS;
  out: string;
  refetch: boolean;
  dryRun: boolean;
}

async function main() {
  let options = parseArgs(process.argv.slice(2));
  let table = load(options.out);
  for (let metric of METRICS) {
    if (!table.keys.includes(metric.name)) {
      table.keys.push(metric.name);
      for (let row of table.rows) row.push(null);
    }
  }
  let index = new Map<string, (string | number | null)[]>();
  for (let row of table.rows) index.set(`${row[0]}\t${row[1]}`, row);
  // Quarter-major order, so a partial run still has whole quarters to compare.
  let todo = [] as [string, number, number, (typeof METRICS)[number]][];
  for (let year of options.years) {
    for (let quarter of options.quarters) {
      if (!isFinished(year, quarter)) continue;
      for (let lang of options.langs) {
        let row = index.get(`${lang}\t${year}Q${quarter}`);
        for (let metric of options.metrics) {
          let value = row?.[table.keys.indexOf(metric.name)];
          if (value == null || options.refetch) todo.push([lang, year, quarter, metric]);
        }
      }
    }
  }
  let seconds = (todo.length * GAP_MS) / 1000;
  console.error(
    `${todo.length} values to fetch, about ${formatTime(seconds)}` +
      ` (${TOKEN ? "with" : "without"} a token)`,
  );
  if (options.dryRun) {
    for (let [lang, year, quarter, metric] of todo) {
      console.log(query(metric, lang, year, quarter));
    }
    return;
  }
  let done = 0;
  for (let [lang, year, quarter, metric] of todo) {
    let date = `${year}Q${quarter}`;
    let count = await fetchCount(query(metric, lang, year, quarter));
    done += 1;
    if (count == null) {
      console.error(
        `${done}/${todo.length} ${metric.name} ${lang} ${date}: skipped`,
      );
      continue;
    }
    let row = index.get(`${lang}\t${date}`);
    if (!row) {
      row = [lang, date, ...table.keys.slice(2).map(() => null)];
      index.set(`${lang}\t${date}`, row);
      table.rows.push(row);
    }
    let column = table.keys.indexOf(metric.name);
    // Never overwrite unless asked: history stays as first fetched.
    if (row[column] == null || options.refetch) row[column] = count;
    save(options.out, table);
    console.error(
      `${done}/${todo.length} ${metric.name} ${lang} ${date}: ${count}`,
    );
  }
}

function query(
  metric: (typeof METRICS)[number],
  lang: string,
  year: number,
  quarter: number,
) {
  let month = 3 * quarter - 2;
  let from = `${year}-${pad(month)}-01`;
  let lastDay = new Date(Date.UTC(year, month + 2, 0)).getUTCDate();
  let to = `${year}-${pad(month + 2)}-${pad(lastDay)}`;
  return metric.query
    .replaceAll("{lang}", JSON.stringify(lang))
    .replaceAll("{from}", from)
    .replaceAll("{to}", to);
}

let nextRequest = 0;

// Returns the search total_count, or null after repeated failures.
async function fetchCount(q: string): Promise<number | null> {
  let url =
    "https://api.github.com/search/issues?per_page=1&q=" +
    encodeURIComponent(q);
  let headers: Record<string, string> = {
    "User-Agent": "languish",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    await sleep(nextRequest - Date.now());
    nextRequest = Date.now() + GAP_MS;
    let wait = 0;
    let problem = "";
    try {
      let response = await fetch(url, { headers });
      let remaining = response.headers.get("x-ratelimit-remaining");
      let reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      let retryAfter = Number(response.headers.get("retry-after")) * 1000;
      if (remaining === "0" && reset) {
        // Out of requests for this window: wait for it to reset.
        nextRequest = Math.max(nextRequest, reset + 1000);
      }
      if (response.ok) {
        let body = (await response.json()) as {
          total_count: number;
          incomplete_results: boolean;
        };
        if (!body.incomplete_results) return body.total_count;
        problem = "incomplete results";
      } else {
        problem = `HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`;
        if (response.status == 422) break; // Bad query; retrying won't help.
        if (retryAfter) {
          wait = retryAfter;
        } else if (remaining === "0" && reset) {
          wait = reset - Date.now();
        }
      }
    } catch (error) {
      problem = String(error);
    }
    // Back off: at least a minute, doubling, unless the server says otherwise.
    wait = Math.max(wait, 60000 * 2 ** attempt) + 1000;
    if (attempt < RETRIES) {
      console.error(`${problem}; retrying in ${formatTime(wait / 1000)}`);
      nextRequest = Math.max(nextRequest, Date.now() + wait);
    } else {
      console.error(problem);
    }
  }
  return null;
}

function isFinished(year: number, quarter: number) {
  let now = new Date();
  let current = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
  return year * 4 + quarter - 1 < current;
}

function load(path: string): Table {
  if (!fs.existsSync(path)) return { keys: ["name", "date"], rows: [] };
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

function save(path: string, table: Table) {
  table.rows.sort(
    (a, b) =>
      compare(String(a[0]), String(b[0])) ||
      compare(String(a[1]), String(b[1])),
  );
  // One row per line, for readable diffs.
  let text =
    `{"keys":${JSON.stringify(table.keys)},"rows":[\n` +
    table.rows.map((row) => JSON.stringify(row)).join(",\n") +
    "\n]}\n";
  let temp = `${path}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, path);
}

function parseArgs(args: string[]): Options {
  let now = new Date().getUTCFullYear();
  let options: Options = {
    langs: [],
    years: range(FIRST_YEAR, now),
    quarters: [1, 2, 3, 4],
    metrics: METRICS,
    out: "scripts/data/counts.json",
    refetch: false,
    dryRun: false,
  };
  let langsFile = "scripts/data/keys.csv";
  for (let i = 0; i < args.length; i++) {
    let arg = args[i];
    let value = () => {
      if (i + 1 >= args.length) fail(`${arg} needs a value`);
      return args[++i];
    };
    if (arg == "--langs") {
      options.langs = value()
        .split(",")
        .map((lang) => lang.trim());
    } else if (arg == "--langs-file") {
      langsFile = value();
    } else if (arg == "--years") {
      options.years = parseNumbers(value());
    } else if (arg == "--quarters") {
      options.quarters = parseNumbers(value());
      if (options.quarters.some((q) => q < 1 || q > 4)) fail("bad quarter");
    } else if (arg == "--metrics") {
      let names = value().split(",");
      options.metrics = METRICS.filter((metric) => names.includes(metric.name));
      let unknown = names.filter(
        (name) => !METRICS.some((m) => m.name == name),
      );
      if (unknown.length) fail(`unknown metric: ${unknown.join(", ")}`);
    } else if (arg == "--out") {
      options.out = value();
    } else if (arg == "--refetch") {
      options.refetch = true;
    } else if (arg == "--dry-run") {
      options.dryRun = true;
    } else {
      fail(`unknown option: ${arg}`);
    }
  }
  if (!options.langs.length) {
    options.langs = readFirstColumn(langsFile);
  }
  return options;
}

function readFirstColumn(path: string) {
  let lines = fs.readFileSync(path, "utf8").split(/\r?\n/).slice(1);
  return lines
    .map((line) => {
      let match = line.match(/^"((?:[^"]|"")*)"|^([^,]*)/)!;
      return match[1] != null ? match[1].replaceAll('""', '"') : match[2];
    })
    .filter((name) => name.trim());
}

function parseNumbers(text: string) {
  return text.split(",").flatMap((part) => {
    let [a, b] = part.split("-").map(Number);
    if (!Number.isInteger(a) || (b != null && !Number.isInteger(b))) {
      fail(`bad number list: ${text}`);
    }
    return b == null ? [a] : range(a, b);
  });
}

function range(a: number, b: number) {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function formatTime(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(ms, 0)));
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

main();
