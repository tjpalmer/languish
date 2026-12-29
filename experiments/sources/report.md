# Quarterly per-language activity data for languish: what's available (tested 2026-12-29)

All numbers below come from small live queries made on 2026-12-29. None used a token, and every request sent the User-Agent `languish-research`. The raw responses (about 17 MB) aren't kept here; the sources are linked in the experiments README. The two Innovation Graph helper scripts are next to this report.

## Recommendation

| # | Metric | Source | Measures | From | Freshness | Full backfill (440 langs x ~60 q) | Each new quarter | Exact? | Licence |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **PRs created per quarter** (`is:pr language:X created:A..B`) | GitHub search API | activity during the quarter | 2008 | live | ~15 h per metric at 30/min with a token. Pruning tiny languages cuts this a lot. | ~15 min | `total_count` was exact and repeatable, with `incomplete_results:false` even for 14.8M hits | GitHub API ToS |
| 2 | **Issues created per quarter** (`is:issue ...`) | GitHub search API | same | 2008 | live | same as row 1 | same | same | same |
| 3 | **Pushers per language** (`languages.csv`) | GitHub Innovation Graph | unique human pushers during the quarter | 2020Q1 | quarterly, about 4 months late (Q2 2026 came out 2026-10-28) | one 6 MB CSV | one CSV | exact, but the global figure is a lower bound (see below) | CC0 |
| 4 | **Wikipedia pageviews** (monthly, then summed to quarters) | Wikimedia REST | interest, not coding | 2015-07 | daily | 440 requests, about 8 min at 1/s | 440 requests | exact, `agent=user` | CC0 data |

Keep **Stack Overflow questions** only as a legacy series. The API still works, but the site's activity has collapsed (see section 6). Drop **ClickHouse / GH Archive** for ongoing data (see sections 3 and 4).

Rows 1 and 2 are the main replacement for the old GH Archive pipeline. You don't need BigQuery or local storage, and the counts are correct for the time they cover. Row 3 is an independent check from GitHub's own internal data, but it only starts in 2020 and lags. Languish plots shares, so raw growth from AI agents (see section 1) cancels out for the most part.

## 1. GitHub search API (tested)

- **`language:` works in issue and PR search.** It filters on the repository's language. Rust PRs created in 2024Q1 returned 381,071, and Zig issues returned 2,750. `language:"c#"` and `language:csharp` gave the same count (481,664).
- **The counts look exact.** The same query twice gave identical totals (JS PRs 2024Q1: 1,786,348 both times), and `incomplete_results` was false for every issue, PR and repo query, up to 56.7M hits. Only `total_count` is needed, so `per_page=1` is enough. The 1000-result cap applies only to items you page through, not to the count.
- **Rate limits.** Without a token the search limit is 10 requests a minute (headers: `X-RateLimit-Limit: 10`, resource `search`). With a token it's 30 a minute (documented), plus secondary limits, so space requests about 2.5 s apart and back off on 403/429 using `Retry-After` and `X-RateLimit-Reset`. Any account's token gets the same 30 a minute, and a classic token with no scopes is enough. GraphQL `search { issueCount }` with aliases might batch several counts in one call, but I couldn't test it without a token.
- **Bot noise.**
  - Leaving out `-author:app/dependabot -author:app/renovate` cut JS PRs in 2024Q1 by 21% (1,786,348 to 1,404,072).
  - In 2026Q3, all PRs went from 56.7M to 47.6M after also leaving out `app/copilot-swe-agent` and `app/github-actions`.
  - Agent-made PRs and issues sent from ordinary user accounts can't be filtered out. TypeScript PRs grew 2.56M (2024Q3) to 14.8M (2026Q3), and all issues grew 3.9M (2024Q1) to 15.1M (2026Q3). Plotted as shares, this matters much less.
  - Optional filters that make the counts stricter: `comments:>0` (Rust issues 2026Q3: 1.12M down to 607k) and `is:merged` for PRs.
- **Caveats.**
  - The language is the repo's *current* primary language.
  - Issues in repos that were later deleted or made private disappear, so history drifts slightly. Re-fetching an old quarter can give a slightly different number, so keep the first value you fetched or refresh everything on purpose.
  - Forks seldom have issues, so they barely matter here.
- **Repos created per quarter with `stars:>=N`** (`language:rust created:... stars:>=10`: 2,043 in 2024Q1, 360 in 2015Q1). This works and is exact. It measures "new notable repos", but older quarters have had more years to collect stars, so the series is biased toward the past. It's usable as a share, but it's the weakest of the GitHub counts. Without a star filter the counts are spam-heavy (1.54M JS repos in 2024Q1).
- **Commit search has no language qualifier.** `language:rust committer-date:...` returned 4,839 with `incomplete_results:true`, so the qualifier is ignored or matched as text. Commit counts are also flagged incomplete. Don't use it.

## 2. GitHub Innovation Graph (tested; definitions quoted)

- **Files.** The repo is `github/innovationgraph`, and the data is `data/languages.csv` (6.2 MB). Columns are `num_pushers,language,language_type,iso2_code,year,quarter`. It covers 2020Q1 to 2026Q2 (26 quarters), 405 languages in all (365 in the last quarter) and 188 economies. Licence: CC0. Releases are quarterly, about 4 months late.
- **Definition, from `docs/datasheet.md`:** "the number of unique developers in each economy who made at least one git push to a repository with a given programming language during each quarter." It points to GitHub's repository-languages docs (Linguist) for detection.
- **Vague: which languages a repo counts for.** The docs don't say whether a repo counts only for its primary language or for every language Linguist finds in it. The data suggests every language. In 2026Q2 the top entries include Dockerfile (2.14M), Makefile (0.97M), Batchfile (0.82M) and CMake (0.61M), and HTML (8.3M) is above JavaScript (7.0M). Primary-language attribution couldn't produce numbers like those. Read it as "people who pushed to a repo containing X", not "people who write X".
- **Privacy threshold.** "Metrics for economies are only reported when there are 100 or more unique developers performing the relevant activity within the time period." The smallest value in the file is 101. A small language can be missing from every country and so disappear completely (Gleam has no 2020Q1 row, and only 321 in total for 2026Q2).
- **No global totals.** You have to sum across economies. Each developer is placed in one economy per quarter: "the location for all user-relevant activity would be determined by the mode of location sampled daily in the period". So the sum doesn't double count, but it does leave out every suppressed cell under 100. For niche languages it's a lower bound, sometimes a big undercount.
- **Bots.** "we excluded developers whose activity volume exceeded a threshold that could be reasonably attributed to human activity and developers who were classified by our automated systems as inauthentic." The datasheet only mentions repositories in a general sentence about public data ("For metrics related to repositories, we only report on numbers and activity related to those that are public"). It doesn't say directly that pushes to private repos are excluded.
- **Revisions.** The datasheet says "updated quarterly, with previous files deleted but their contents carried over". I compared the current file with the Q1 2026 and Q1 2025 releases, and all 180,338 and 144,629 old rows matched exactly, with no new rows in old quarters. In practice there have been no revisions or backfills. One exception: an earlier commit was "add non-programming languages back in". The docs don't say how the human-activity threshold works or whether it has changed.

## 3. ClickHouse public `github_events` (play.clickhouse.com) (tested)

- **Fast and open.** You POST SQL over HTTP to `https://play.clickhouse.com/?user=play`. A per-quarter join over 6 years took 1.7 s. Limits: 600 s execution, 18.6 GB memory (I hit this once), read-only. There are 12.8 billion events from 2008 up to today (latest was 2026-12-29 09:59).
- **No current language.** `github_events` has no language column. The only table to join for one is `default.repos` (13M repos, 7.9M with a language, 500 languages), and it's a snapshot from **2022-07-20**. Repos created after that can't be matched: the share of opened PRs with a language fell from 29% (2021Q1) to 4% (2026Q4).
- **The time series breaks in 2026.** Monthly WatchEvents from the `gharchive` source fell from 2.96M (2026-01) to 69k (2026-08) and 4k (2026-12). A new `opendigger` source (from 2026-09) and a `firehose` source (from 2026-10) then took over at a much higher volume (Dec 2026: 14.7M stars and 41M opened PRs). On one sample day (2026-12-10), firehose plus opendigger gave 1.34M opened PRs, against 1.47M from GitHub search, so the new sources look nearly complete. But the source mix shifts from month to month, so the series has a break in it.
- **Verdict:** good for one-off history up to 2025 if you supply your own repo-to-language map. It's not suited to ongoing per-language counts.

## 4. GH Archive itself and other mirrors

- **GH Archive has shrunk sharply.** The hourly file for 2026-03-15 12:00 was 31.6 MB, for 2026-09-15 it was 23.9 MB, and for 2026-12-27 only 3.9 MB, which fits the ClickHouse `gharchive` collapse. That's my reading of file sizes and source counts; I didn't confirm the cause. Either way, GH Archive is no longer a reliable ongoing source.
- **OpenDigger.** ClickHouse's new source looks like OpenDigger / X-lab, which publishes per-repo metrics rather than per-language counts. I didn't explore it further.
- **BigQuery `githubarchive` tables** have the same upstream problem, plus the BigQuery cost and complexity.

## 5. Wikipedia pageviews (tested)

- **Endpoint:** `/metrics/pageviews/per-article/en.wikipedia.org/all-access/user/{title}/monthly/20150701/{YYYYMM01}`. One request returns the whole history (138 months), in about 0.5 s.
- **Partial months.** The current month comes back partial (Rust Dec 2026: 4,815 against 117,453 in Nov), so drop it.
- **Redirects aren't followed.** `Golang` gives the redirect page's own views (12 a month). Use the canonical titles (`keys.csv` already has them). When an article is renamed, its history stays under the old title, so sum the old and new titles for the months around the move. Checking redirects once a year with `action=query&redirects` catches renames.
- **Etiquette.** The old documented limit was 100 requests/s for the REST API, but use 1–5 a second. Wikimedia's User-Agent policy asks for a contact (a URL or email). I left one out on purpose, but Tom should add his project URL.
- **Caveats.** It measures interest, not development activity. English Wikipedia views are falling overall (AI summaries), so plot shares.

## 6. Stack Exchange API: why it "stopped responding"

- **The API is alive and fast.** Calls returned HTTP 200 in 0.2–0.35 s, with `api_revision` 2026.11.17. `/questions?site=stackoverflow&tagged=T&fromdate&todate&filter=total` returns `{"total":N}` for one call each.
- **Quota.**
  - Without a key: **300 requests a day per IP** (`quota_max:300`).
  - With a free app key: 10,000 a day.
  - More than about 30 requests a second gets a `throttle_violation` ban. `backoff` appears in a response when you must pause a method.
  - A backfill of 440 tags x 60 quarters is 26,400 calls: 88 days without a key, about 3 days with one. So an unkeyed run stalls almost at once. That fits "stopped responding" as quota and backoff, not a dead API.
- **The site has collapsed.**
  - All questions: 138,183 in 2024Q1, 3,109 in 2026Q3.
  - Python: 59,103 (2022Q1), 18,056 (2024Q1), 1,139 (2026Q1), 380 (2026Q3).
  - Totals count only questions that still exist, so deleted questions lower the recent numbers. `/info` claims 2.5 questions a minute, which doesn't fit these totals, and I didn't resolve why.
  - For most of 440 languages the recent quarters are near zero, so the metric is noise from 2025 on.
- **SEDE** (data.stackexchange.com) returned HTTP 403 to a script. The free data dumps have been restricted since 2024.
- **Plainly:** it's throttling or quota plus a dying site. Keep the history to about 2024, and stop or freeze it.

## 7. Others (brief)

- **Hacker News (Algolia).** `search_by_date?query=rust&tags=story&hitsPerPage=0&numericFilters=created_at_i>=A,created_at_i<B` gives `nbHits` (1,181 Rust stories in 2026Q3). It's free, needs no key and is fast. But the count is flagged non-exhaustive, and keyword matching is ambiguous for names like Go, C, R, Swift and Dart. A possible fifth metric for well-named languages only.
- **Reddit.** The JSON API returns 403 to a script and has needed OAuth since 2023. There are no historical subscriber or post counts, so skip it.
- **Package registries** (crates.io summary API works; npm downloads API; PyPI only through BigQuery). They cover one ecosystem each, so they can't be compared across 440 languages. Skip.

## Script sketch (Node 20+, no dependencies)

```js
// fetch-counts.mjs  -- node fetch-counts.mjs [--from 2010Q1] [--to 2026Q3] [--only gh-prs]
import fs from "node:fs";
const TOKEN = process.env.GITHUB_TOKEN;          // optional; 10/min without, 30/min with
const UA = "languish (https://github.com/tjpalmer/languish)";
const OUT = "data/counts.json";                   // { metric: { lang: { "2024Q1": n } } }

// One entry per count. Adding a metric = adding one object here.
const METRICS = [
  { id: "gh-prs",    kind: "ghsearch", path: "issues",
    q: (l, a, b) => `is:pr language:"${l}" created:${a}..${b} -author:app/dependabot -author:app/renovate` },
  { id: "gh-issues", kind: "ghsearch", path: "issues",
    q: (l, a, b) => `is:issue language:"${l}" created:${a}..${b}` },
  { id: "gh-repos10", kind: "ghsearch", path: "repositories",
    q: (l, a, b) => `language:"${l}" created:${a}..${b} stars:>=10` },
  // { id: "so-questions", kind: "sequestions", tag: (k) => k.stackoverflow },
];

const KINDS = {
  ghsearch: {
    gapMs: TOKEN ? 2100 : 6500,
    async fetch(m, key, a, b) {
      const url = `https://api.github.com/search/${m.path}?per_page=1&q=${encodeURIComponent(m.q(key.github, a, b))}`;
      const r = await getJson(url, { Authorization: TOKEN && `Bearer ${TOKEN}`, Accept: "application/vnd.github+json" });
      if (r.incomplete_results) throw new Error("incomplete");
      return r.total_count;
    },
  },
};

const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
const save = () => { fs.writeFileSync(OUT + ".tmp", JSON.stringify(store)); fs.renameSync(OUT + ".tmp", OUT); };

for (const m of METRICS) {
  const kind = KINDS[m.kind];
  for (const key of loadKeys()) {                 // from scripts/data/keys.csv
    // Prune: one all-time query first; skip languages below a floor.
    for (const [q, a, b] of quarters(from, lastCompleteQuarter())) {
      if (store[m.id]?.[key.name]?.[q] != null) continue;    // resumable
      const n = await kind.fetch(m, key, a, b);
      ((store[m.id] ??= {})[key.name] ??= {})[q] = n;
      save();                                       // save as it goes (or every N)
      await sleep(kind.gapMs);
    }
  }
}

async function getJson(url, headers) {              // retries with backoff
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: clean({ "User-Agent": UA, ...headers }) });
    if (res.ok) return res.json();
    if ([403, 429, 502, 503].includes(res.status) && attempt < 8) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000 - Date.now();
      const wait = Number(res.headers.get("retry-after")) * 1000 || Math.max(reset, 0) || 60000 * 2 ** attempt;
      await sleep(Math.min(wait + 1000, 3600000)); continue;
    }
    throw new Error(`${res.status} ${url}`);
  }
}
```

Design points:
- Only completed quarters are fetched.
- Values already fetched are never refetched, so history stays stable.
- `--refresh 2026Q3` reruns one quarter deliberately.
- Innovation Graph and Wikipedia are bulk sources: one file, or one request per language. They fit as `kind`s whose fetch returns many quarters at once and fills the same store.
- Run it with `GITHUB_TOKEN=... node fetch-counts.mjs`. For ongoing use, run it once after each quarter ends; that takes about 15–45 minutes with a token.
