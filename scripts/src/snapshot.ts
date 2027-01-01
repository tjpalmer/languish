// Records a per-language snapshot of recently active repositories for one
// quarter, saved to scripts/data/snapshots/YYYYQN.json:
//
// - ghStars5: GitHub repositories with at least 5 stars whose last push was
//   in the quarter (search/repositories total_count).
// - ghAll: the same without the stars filter (only with --all, or by default
//   when GITHUB_TOKEN is set, since it doubles the GitHub time).
// - gitlabActive: gitlab.com projects whose last activity was in the quarter.
//   GitLab has no star filter, so this counts every project.
//
// Both sites filter on the *latest* push or activity, not on any push in the
// quarter, so a repository active again after the quarter drops out. The
// counts are only right as a snapshot taken just after the quarter ends,
// which is why .github/workflows/snapshot.yml runs this on the 1st of each
// quarter. Old quarters can't be recovered later.
//
// Usage: node scripts/src/snapshot.ts [--quarter 2026Q4] [--all] [--no-all]
//   [--sources github,gitlab] (default gitlab only with GITLAB_TOKEN) [--langs A,B] [--limit N] [--refetch]
//
// Resumable: values already in the file are kept unless --refetch. Languages
// come from scripts/data/keys.csv (collect=yes), ordered by commented issues
// for the quarter in scripts/data/counts.json, so a run cut short still has
// the biggest languages. GitHub and GitLab run side by side.

import fs from "node:fs";

const KEYS = "scripts/data/keys.csv";
const COUNTS = "scripts/data/counts.json";
const TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_GAP_MS = TOKEN ? 2100 : 8000;
// gitlab.com allows a guest only about 500 requests an hour per IP, too few
// for this crawl, so GitLab runs only with GITLAB_TOKEN (any personal access
// token with read_api; 2,000 requests a minute) unless named in --sources.
const GITLAB_TOKEN = process.env.GITLAB_TOKEN;
const GITLAB_GAP_MS = GITLAB_TOKEN ? 100 : 7500;
const RETRIES = 5;
// gitlab.com times out (HTTP 500) on a language filter over all projects, and
// omits x-total above 10,000. So count by ranges of project ids, halving any
// range that fails, starting from ranges of this size.
const GITLAB_CHUNK = 10_000_000;
const GITLAB_MIN_CHUNK = 1000;

interface Entry {
  ghStars5?: number | null;
  ghAll?: number | null;
  ghFetched?: string;
  gitlabActive?: number | null;
  gitlabFetched?: string;
  // Set when GitHub ignored the name (it counted most repositories).
  ghUnknown?: boolean;
}

interface Snapshot {
  quarter: string;
  from: string;
  to: string;
  notes: string;
  ghTotalStars5?: number;
  ghTotalAll?: number;
  languages: Record<string, Entry>;
}

async function main() {
  let args = parseArgs(process.argv.slice(2));
  let { quarter, from, to } = args;
  let path = `scripts/data/snapshots/${quarter}.json`;
  fs.mkdirSync("scripts/data/snapshots", { recursive: true });
  let snapshot: Snapshot = fs.existsSync(path)
    ? JSON.parse(fs.readFileSync(path, "utf8"))
    : { quarter, from, to, notes: "", languages: {} };
  snapshot.notes =
    "Last push (GitHub) or last activity (GitLab) in the quarter, as of " +
    "the fetch time; only valid as a snapshot taken right after the quarter.";
  let langs = args.langs.length ? args.langs : orderedLanguages(quarter);
  if (args.limit) langs = langs.slice(0, args.limit);
  for (let lang of langs) snapshot.languages[lang] ??= {};
  let save = () => writeJson(path, snapshot);
  save();
  let jobs = [];
  if (args.sources.includes("github"))
    jobs.push(github(snapshot, langs, args, save));
  if (args.sources.includes("gitlab"))
    jobs.push(gitlab(snapshot, langs, args, save));
  await Promise.all(jobs);
  console.error(`saved ${path}`);
}

async function github(
  snapshot: Snapshot,
  langs: string[],
  args: Args,
  save: () => void,
) {
  let pushed = `pushed:${args.from}..${args.to}`;
  let todo = langs.filter(
    (lang) =>
      args.refetch ||
      snapshot.languages[lang].ghStars5 === undefined ||
      (args.all && snapshot.languages[lang].ghAll === undefined),
  );
  let per = args.all ? 2 : 1;
  console.error(
    `github: ${todo.length} languages, about ` +
      formatTime((todo.length * per * GITHUB_GAP_MS) / 1000),
  );
  // GitHub ignores a language it doesn't know, matching everything instead,
  // so compare with the count for all languages to catch such names.
  if (args.refetch || snapshot.ghTotalStars5 == null) {
    let total = await githubCount(`stars:>=5 ${pushed}`);
    if (total == null) fail("github: couldn't count all repositories");
    snapshot.ghTotalStars5 = total;
  }
  if (args.all && (args.refetch || snapshot.ghTotalAll == null)) {
    let total = await githubCount(pushed);
    if (total != null) snapshot.ghTotalAll = total;
  }
  save();
  let done = 0;
  for (let lang of todo) {
    let entry = snapshot.languages[lang];
    let q = `language:"${lang}" ${pushed}`;
    let stars5 = await githubCount(`${q} stars:>=5`);
    let unknown = stars5 != null && stars5 > snapshot.ghTotalStars5! / 2;
    entry.ghStars5 = unknown ? null : stars5;
    if (unknown) entry.ghUnknown = true;
    if (args.all && !unknown) entry.ghAll = await githubCount(q);
    entry.ghFetched = new Date().toISOString();
    save();
    done += 1;
    console.error(
      `github ${done}/${todo.length} ${lang}: ${stars5}` +
        (args.all ? ` / ${entry.ghAll}` : "") +
        (unknown ? " (not a GitHub language)" : ""),
    );
  }
}

let githubNext = 0;

// Returns the repository search total_count, or null after repeated failures.
async function githubCount(q: string): Promise<number | null> {
  let url =
    "https://api.github.com/search/repositories?per_page=1&q=" +
    encodeURIComponent(q);
  let headers: Record<string, string> = {
    "User-Agent": "languish",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    await sleep(githubNext - Date.now());
    githubNext = Date.now() + GITHUB_GAP_MS;
    let wait = 0;
    let problem = "";
    try {
      let response = await fetch(url, { headers });
      let remaining = response.headers.get("x-ratelimit-remaining");
      let reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      let retryAfter = Number(response.headers.get("retry-after")) * 1000;
      if (remaining === "0" && reset)
        githubNext = Math.max(githubNext, reset + 1000);
      if (response.ok) {
        let body = (await response.json()) as {
          total_count: number;
          incomplete_results: boolean;
        };
        if (!body.incomplete_results) return body.total_count;
        problem = "incomplete results";
      } else {
        problem = `HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`;
        if (response.status == 422) break;
        if (retryAfter) wait = retryAfter;
        else if (remaining === "0" && reset) wait = reset - Date.now();
      }
    } catch (error) {
      problem = String(error);
    }
    wait = Math.max(wait, 60000 * 2 ** attempt) + 1000;
    if (attempt < RETRIES) {
      console.error(
        `github: ${problem}; retrying in ${formatTime(wait / 1000)}`,
      );
      githubNext = Math.max(githubNext, Date.now() + wait);
    } else {
      console.error(`github: ${problem}`);
    }
  }
  return null;
}

async function gitlab(
  snapshot: Snapshot,
  langs: string[],
  args: Args,
  save: () => void,
) {
  let todo = langs.filter(
    (lang) =>
      args.refetch || snapshot.languages[lang].gitlabActive === undefined,
  );
  console.error(`gitlab: ${todo.length} languages`);
  // Newest project id, with room for projects made during the run.
  let newest = await gitlabRequest("order_by=id&sort=desc");
  if (newest == "timeout" || !newest.firstId) fail("gitlab: no newest project");
  let maxId = newest.firstId + GITLAB_CHUNK;
  let activity =
    `last_activity_after=${args.from}T00:00:00Z` +
    `&last_activity_before=${nextDay(args.to)}T00:00:00Z`;
  let done = 0;
  try {
    for (let lang of todo) {
      let base = `with_programming_language=${encodeURIComponent(lang)}&${activity}`;
      let total: number | null = 0;
      for (let a = 0; a < maxId && total != null; a += GITLAB_CHUNK) {
        let count = await gitlabRange(
          base,
          a,
          Math.min(a + GITLAB_CHUNK, maxId),
        );
        total = count == null ? null : total + count;
      }
      let entry = snapshot.languages[lang];
      entry.gitlabActive = total;
      entry.gitlabFetched = new Date().toISOString();
      save();
      done += 1;
      console.error(`gitlab ${done}/${todo.length} ${lang}: ${total}`);
    }
  } catch (error) {
    console.error(`gitlab: stopped after ${done} languages: ${error}`);
  }
}

// Counts projects with ids in [a, b), halving the range while gitlab.com
// times out or leaves out x-total (above 10,000 results).
async function gitlabRange(
  base: string,
  a: number,
  b: number,
): Promise<number | null> {
  let result = await gitlabRequest(`${base}&id_after=${a - 1}&id_before=${b}`);
  if (result != "timeout" && result.total != null) return result.total;
  if (b - a <= GITLAB_MIN_CHUNK) return null;
  let middle = Math.floor((a + b) / 2);
  let left = await gitlabRange(base, a, middle);
  if (left == null) return null;
  let right = await gitlabRange(base, middle, b);
  return right == null ? null : left + right;
}

let gitlabNext = 0;

// Returns x-total (undefined when gitlab.com omits it) and the first id, or
// "timeout" after HTTP 500, which for these queries means a timeout. Throws
// after repeated other failures, such as rate limits.
async function gitlabRequest(
  query: string,
): Promise<{ total?: number; firstId?: number } | "timeout"> {
  let headers: Record<string, string> = { "User-Agent": "languish" };
  if (GITLAB_TOKEN) headers["PRIVATE-TOKEN"] = GITLAB_TOKEN;
  let url = `https://gitlab.com/api/v4/projects?per_page=1&simple=true&${query}`;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    await sleep(gitlabNext - Date.now());
    gitlabNext = Date.now() + GITLAB_GAP_MS;
    let problem = "";
    let wait = 0;
    try {
      let response = await fetch(url, { headers });
      if (response.ok) {
        let body = (await response.json()) as { id: number }[];
        let header = response.headers.get("x-total");
        return {
          total: header == null ? undefined : Number(header),
          firstId: body[0]?.id,
        };
      }
      if (response.status == 500) return "timeout";
      problem = `HTTP ${response.status}`;
      wait = Number(response.headers.get("retry-after")) * 1000;
      let reset = Number(response.headers.get("ratelimit-reset")) * 1000;
      if (!wait && reset) wait = reset - Date.now();
    } catch (error) {
      problem = String(error);
    }
    wait = Math.max(wait, 30000 * 2 ** attempt) + 1000;
    if (attempt < RETRIES) {
      console.error(
        `gitlab: ${problem}; retrying in ${formatTime(wait / 1000)}`,
      );
      gitlabNext = Math.max(gitlabNext, Date.now() + wait);
    }
  }
  throw new Error(problem);
}

// Collected languages, biggest first by commented issues in the quarter (or
// the latest quarter counts.json has), then the rest by name.
function orderedLanguages(quarter: string) {
  let csv = fs.readFileSync(KEYS, "utf8").trim().split("\n");
  let header = parseCsvLine(csv[0]);
  let collect = header.indexOf("collect");
  let langs = csv
    .slice(1)
    .map(parseCsvLine)
    .filter((row) => row[collect] == "yes")
    .map((row) => row[0]);
  let counts = new Map<string, number>();
  if (fs.existsSync(COUNTS)) {
    let table = JSON.parse(fs.readFileSync(COUNTS, "utf8"));
    let column = table.keys.indexOf("issuesCommented");
    let dates = table.rows.map((row: any[]) => row[1]).sort();
    let date = dates.includes(quarter) ? quarter : dates.at(-1);
    for (let row of table.rows)
      if (row[1] == date && row[column] != null)
        counts.set(row[0], row[column]);
  }
  return langs.sort(
    (a, b) => (counts.get(b) ?? -1) - (counts.get(a) ?? -1) || (a < b ? -1 : 1),
  );
}

// keys.csv quotes every value.
function parseCsvLine(line: string) {
  return [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
    m[1].replaceAll('""', '"'),
  );
}

interface Args {
  quarter: string;
  from: string;
  to: string;
  all: boolean;
  sources: string[];
  langs: string[];
  limit: number;
  refetch: boolean;
}

function parseArgs(list: string[]): Args {
  // Default: the quarter just ended.
  let now = new Date();
  let last = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3) - 1;
  let quarter = `${Math.floor(last / 4)}Q${(last % 4) + 1}`;
  let all = Boolean(TOKEN);
  let sources = GITLAB_TOKEN ? ["github", "gitlab"] : ["github"];
  let langs: string[] = [];
  let limit = 0;
  let refetch = false;
  for (let i = 0; i < list.length; i++) {
    let arg = list[i];
    let value = () => list[++i] ?? fail(`${arg} needs a value`);
    if (arg == "--quarter") quarter = value();
    else if (arg == "--all") all = true;
    else if (arg == "--no-all") all = false;
    else if (arg == "--sources") sources = value().split(",");
    else if (arg == "--langs") langs = value().split(",");
    else if (arg == "--limit") limit = Number(value());
    else if (arg == "--refetch") refetch = true;
    else fail(`unknown option: ${arg}`);
  }
  let match = quarter.match(/^(\d{4})Q([1-4])$/);
  if (!match) fail(`bad quarter: ${quarter}`);
  let year = Number(match[1]);
  let q = Number(match[2]);
  let from = `${year}-${pad(q * 3 - 2)}-01`;
  let end = new Date(Date.UTC(year, q * 3, 0));
  let to = `${year}-${pad(q * 3)}-${pad(end.getUTCDate())}`;
  return { quarter, from, to, all, sources, langs, limit, refetch };
}

function nextDay(date: string) {
  let day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

// One language per line, for readable diffs; saved atomically.
function writeJson(path: string, snapshot: Snapshot) {
  let { languages, ...rest } = snapshot;
  let names = Object.keys(languages).sort();
  let text =
    JSON.stringify(rest, null, 1).slice(0, -2) +
    ',\n "languages": {\n' +
    names
      .map(
        (name) =>
          `  ${JSON.stringify(name)}: ${JSON.stringify(languages[name])}`,
      )
      .join(",\n") +
    "\n }\n}\n";
  let temp = `${path}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, path);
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
