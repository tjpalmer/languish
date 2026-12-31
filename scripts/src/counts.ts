// Fetch per-language, per-quarter counts from GitHub search into
// scripts/data/counts.json. No dependencies; run with plain node:
//
//   node scripts/src/counts.ts [options]      (or: npm run counts -- [options])
//
// Options:
//   --langs Python,Go       languages to fetch (default: the keys in keys.csv
//                           whose collect column isn't "no")
//   --langs-file FILE       CSV whose first column lists languages, with a
//                           header row; default scripts/data/keys.csv
//   --years 2011-2026       years, as a range or list (default: 2011 on)
//   --quarters 1,3          quarters within each year (default: 1-4)
//   --metrics prs,issues    metrics to fetch, in this order (default:
//                           DEFAULT_METRICS); each is fetched for all its
//                           languages and quarters before the next
//   --out FILE              data file (default: scripts/data/counts.json)
//   --refetch               fetch the selected values again and replace them
//                           (after a query changes); a stopped refetch starts
//                           over, so narrow it with the options above
//   --check-active          instead of fetching counts, check which languages
//                           are active and write the collect, checked and
//                           yearIssues columns of the langs file (see
//                           checkActive)
//   --min-year-issues 5     commented issues a language needs in the checked
//                           year to be collected (default: 5)
//   --dry-run               list what would be fetched, then stop
//
// Set GITHUB_TOKEN for 30 search requests a minute instead of 10. Only
// finished quarters are fetched. Without --refetch, values already in the
// data file are kept and skipped, so a run can be stopped and restarted at
// any time.

import fs from "node:fs";

// Bots and bulk imports left out of every count (experiments/README.md,
// sections 4 and 10):
// - Dependabot and Renovate. Renovate also opens Dependency Dashboard
//   issues, so issues exclude them too.
// - GoogleCodeExporter filed millions of issues for projects moved from
//   Google Code in 2015-2016.
// - GitHub Learning Lab's bot opened about a million course issues in
//   students' copies of its template repos in 2018-2022, most in 2020-2021.
//   The main template counted as Ruby until 2021Q1, then as HTML.
// - numpy's Trac tickets, imported in 2012 by numpy-gitbot, after a trial
//   run in thouis/numpy-trac-migration, a test copy.
// - Also imports: DartBot (Dart's Google Code issues, 2015) and
//   mapserver-bot (MapServer's Trac, C, 2012); and doug-piranha-bot, a
//   private Renovate whose Dependency Dashboards were most of Dockerfile in
//   2023.
// - The github-actions app: issues opened by workflows (GitHub Skills
//   exercises, deploy approvals, reports), 2-6% of all from 2023 on.
// - Upptime status pages open "X is down" issues labelled status, from the
//   owner's own account, so they go by label: nearly all of JSON's and
//   Markdown's issues in 2020-2026.
const NO_BOTS = [
  "-author:app/dependabot",
  "-author:app/renovate",
  "-author:GoogleCodeExporter",
  "-author:app/github-learning-lab",
  "-author:numpy-gitbot",
  "-repo:thouis/numpy-trac-migration",
  "-author:DartBot",
  "-author:mapserver-bot",
  "-author:app/doug-piranha-bot",
  "-author:app/github-actions",
  "-label:status",
].join(" ");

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

// The user's priority: commented issues first, then commented PRs. The rest
// only when named with --metrics.
const DEFAULT_METRICS = ["issuesCommented", "prsCommented"];

const TOKEN = process.env.GITHUB_TOKEN;
const GAP_MS = TOKEN ? 2100 : 8000;
const RETRIES = 5;
const FIRST_YEAR = 2011;

interface Table {
  keys: string[];
  rows: (string | number | null)[][];
}

interface Options {
  langs: string[];
  langsFile: string;
  checkActive: boolean;
  years: number[];
  quarters: number[];
  metrics: typeof METRICS;
  minYearIssues: number;
  out: string;
  refetch: boolean;
  dryRun: boolean;
}

async function main() {
  let options = parseArgs(process.argv.slice(2));
  if (options.checkActive) return checkActive(options);
  let table = load(options.out);
  for (let metric of METRICS) {
    if (!table.keys.includes(metric.name)) {
      table.keys.push(metric.name);
      for (let row of table.rows) row.push(null);
    }
  }
  let index = new Map<string, (string | number | null)[]>();
  for (let row of table.rows) index.set(`${row[0]}\t${row[1]}`, row);
  // Metric-major, in the order asked, so the most wanted metric finishes
  // first. Within each, quarter-major, so a partial run still has whole
  // quarters to compare.
  let todo = [] as [string, number, number, (typeof METRICS)[number]][];
  for (let metric of options.metrics) {
    let before = todo.length;
    for (let year of options.years) {
      for (let quarter of options.quarters) {
        if (!isFinished(year, quarter)) continue;
        for (let lang of options.langs) {
          let row = index.get(`${lang}\t${year}Q${quarter}`);
          let value = row?.[table.keys.indexOf(metric.name)];
          if (value == null || options.refetch)
            todo.push([lang, year, quarter, metric]);
        }
      }
    }
    let count = todo.length - before;
    console.error(
      `${metric.name}: ${count} values, about` +
        ` ${formatTime((count * GAP_MS) / 1000)}`,
    );
  }
  let seconds = (todo.length * GAP_MS) / 1000;
  console.error(
    `${todo.length} values to fetch for ${options.langs.length} languages,` +
      ` about ${formatTime(seconds)}` +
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
  return fill(
    metric,
    lang,
    quarterStart(year, quarter),
    quarterEnd(year, quarter),
  );
}

function fill(
  metric: (typeof METRICS)[number],
  lang: string,
  from: string,
  to: string,
) {
  return metric.query
    .replaceAll("{lang}", JSON.stringify(lang))
    .replaceAll("{from}", from)
    .replaceAll("{to}", to);
}

function quarterStart(year: number, quarter: number) {
  return `${year}-${pad(3 * quarter - 2)}-01`;
}

function quarterEnd(year: number, quarter: number) {
  let month = 3 * quarter;
  let lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(lastDay)}`;
}

// The user's activity rule: collect a language if it had at least
// --min-year-issues commented issues (default 5) in the year through the
// latest finished quarter. One search over those 4 quarters decides it, and
// its count is kept in the yearIssues column. Every language in the langs
// file is checked (or those named by --langs), including collect=no ones, so
// a language that comes back is collected again. Languages already checked for
// this quarter are skipped unless --refetch, but the threshold is applied to
// their kept counts again, so a new --min-year-issues needs no refetch.
async function checkActive(options: Options) {
  let metric = METRICS.find((metric) => metric.name == "issuesCommented")!;
  let now = new Date();
  // Index of the latest finished quarter, counting year * 4 + (quarter - 1).
  let last = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3) - 1;
  let first = last - 3;
  let checked = `${Math.floor(last / 4)}Q${(last % 4) + 1}`;
  let from = quarterStart(Math.floor(first / 4), (first % 4) + 1);
  let to = quarterEnd(Math.floor(last / 4), (last % 4) + 1);
  let csv = readCsv(options.langsFile);
  for (let column of ["collect", "checked", "yearIssues"]) {
    if (!csv.header.includes(column)) {
      csv.header.push(column);
      for (let row of csv.rows) row.push("");
    }
  }
  let collectColumn = csv.header.indexOf("collect");
  let checkedColumn = csv.header.indexOf("checked");
  let yearColumn = csv.header.indexOf("yearIssues");
  let rows = new Map(csv.rows.map((row) => [row[0], row]));
  let missing = options.langs.filter((lang) => !rows.has(lang));
  if (missing.length)
    fail(`not in ${options.langsFile}: ${missing.join(", ")}`);
  let isChecked = (row: string[]) =>
    row[checkedColumn] == checked && row[yearColumn] != "";
  let todo = options.langs.filter(
    (lang) => options.refetch || !isChecked(rows.get(lang)!),
  );
  console.error(
    `${todo.length} languages to check for ${from}..${to},` +
      ` about ${formatTime((todo.length * GAP_MS) / 1000)}` +
      ` (${TOKEN ? "with" : "without"} a token)`,
  );
  if (options.dryRun) {
    for (let lang of todo) console.log(fill(metric, lang, from, to));
    return;
  }
  // GitHub ignores a language it doesn't know, matching every issue instead.
  // So compare with the count for all languages to catch such names.
  let all = await fetchCount(
    fill(metric, "", from, to).replace('language:"" ', ""),
  );
  if (all == null) fail("couldn't count issues for all languages");
  console.error(`all languages: ${all}`);
  let collect = (count: number) =>
    count >= options.minYearIssues && count <= all / 2 ? "yes" : "no";
  let changed = 0;
  for (let lang of options.langs) {
    let row = rows.get(lang)!;
    if (todo.includes(lang) || !isChecked(row)) continue;
    let value = collect(Number(row[yearColumn]));
    if (row[collectColumn] != value) changed += 1;
    row[collectColumn] = value;
  }
  if (changed) {
    writeCsv(options.langsFile, csv);
    console.error(`${changed} checked languages changed collect`);
  }
  let done = 0;
  for (let lang of todo) {
    let count = await fetchCount(fill(metric, lang, from, to));
    done += 1;
    if (count == null) {
      console.error(`${done}/${todo.length} ${lang}: skipped`);
      continue;
    }
    let unknown = count > all / 2;
    let row = rows.get(lang)!;
    row[collectColumn] = collect(count);
    row[checkedColumn] = checked;
    row[yearColumn] = String(count);
    writeCsv(options.langsFile, csv);
    console.error(
      `${done}/${todo.length} ${lang}: ${count}` +
        (unknown ? " (not a GitHub language)" : ""),
    );
  }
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
    langsFile: "scripts/data/keys.csv",
    checkActive: false,
    years: range(FIRST_YEAR, now),
    quarters: [1, 2, 3, 4],
    metrics: DEFAULT_METRICS.map((name) =>
      METRICS.find((metric) => metric.name == name)!,
    ),
    minYearIssues: 5,
    out: "scripts/data/counts.json",
    refetch: false,
    dryRun: false,
  };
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
      options.langsFile = value();
    } else if (arg == "--years") {
      options.years = parseNumbers(value());
    } else if (arg == "--quarters") {
      options.quarters = parseNumbers(value());
      if (options.quarters.some((q) => q < 1 || q > 4)) fail("bad quarter");
    } else if (arg == "--metrics") {
      let names = value().split(",");
      let unknown = names.filter(
        (name) => !METRICS.some((m) => m.name == name),
      );
      if (unknown.length) fail(`unknown metric: ${unknown.join(", ")}`);
      options.metrics = names.map((name) =>
        METRICS.find((metric) => metric.name == name)!,
      );
    } else if (arg == "--out") {
      options.out = value();
    } else if (arg == "--check-active") {
      options.checkActive = true;
    } else if (arg == "--min-year-issues") {
      options.minYearIssues = Number(value());
      if (!Number.isInteger(options.minYearIssues))
        fail("bad --min-year-issues");
    } else if (arg == "--refetch") {
      options.refetch = true;
    } else if (arg == "--dry-run") {
      options.dryRun = true;
    } else {
      fail(`unknown option: ${arg}`);
    }
  }
  if (!options.langs.length) {
    // Counts skip languages marked collect=no; activity checks cover all.
    let csv = readCsv(options.langsFile);
    let collect = csv.header.indexOf("collect");
    options.langs = csv.rows
      .filter((row) => options.checkActive || row[collect] != "no")
      .map((row) => row[0]);
  }
  return options;
}

interface Csv {
  header: string[];
  rows: string[][];
}

// Reads a CSV file with a header row. Blank lines are skipped, and short rows
// are padded to the header's length.
function readCsv(path: string): Csv {
  let text = fs.readFileSync(path, "utf8");
  let records = [] as string[][];
  let record = [] as string[];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    let char = text[i];
    if (quoted) {
      if (char == '"' && text[i + 1] == '"') {
        field += '"';
        i += 1;
      } else if (char == '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char == '"') {
      quoted = true;
    } else if (char == ",") {
      record.push(field);
      field = "";
    } else if (char == "\n" || char == "\r") {
      if (char == "\r" && text[i + 1] == "\n") i += 1;
      record.push(field);
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
      field = "";
    } else {
      field += char;
    }
  }
  record.push(field);
  if (record.some((value) => value.trim())) records.push(record);
  let [header, ...rows] = records;
  for (let row of rows) while (row.length < header.length) row.push("");
  return { header, rows };
}

// Writes every value quoted, with LF line ends, as keys.csv has them.
function writeCsv(path: string, csv: Csv) {
  let line = (values: string[]) =>
    values.map((value) => `"${value.replaceAll('"', '""')}"`).join(",");
  let text = [csv.header, ...csv.rows].map(line).join("\n") + "\n";
  let temp = `${path}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, path);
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
