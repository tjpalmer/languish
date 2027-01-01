# Activity snapshots

`scripts/src/snapshot.ts` records, per collected language (`collect=yes` in
`scripts/data/keys.csv`), how many repositories were active in a quarter.
Results go to `scripts/data/snapshots/YYYYQN.json`.

- `ghStars5`: GitHub repositories with 5 or more stars whose last push was in
  the quarter (`language:"X" stars:>=5 pushed:FROM..TO`, search total_count).
- `ghAll`: the same without the stars filter. Fetched only with `--all`, or by
  default when `GITHUB_TOKEN` is set, since it doubles the GitHub time.
- `gitlabActive`: gitlab.com projects whose last activity was in the quarter
  (`with_programming_language=X&last_activity_after=..&last_activity_before=..`).
  GitLab has no star filter (only `order_by=star_count`), so this counts every
  project. GitLab uses Linguist names too.

## Snapshot only

Both filters use the latest push or activity, not any push in the quarter. A
repository pushed in the quarter and again later drops out of the count. So a
quarter can only be measured right after it ends, and missed quarters can't be
filled in later. `.github/workflows/snapshot.yml` runs on the 1st of January,
April, July and October and opens a pull request with the new file.

## gitlab.com limits

- A language filter over all projects times out (HTTP 500, also in GraphQL
  with `programmingLanguageName`). The script therefore counts ranges of
  project ids (10 million at a time) and halves any range that times out.
- `x-total` is left out above 10,000 results. Such ranges are halved too.
- Guests get about 500 requests an hour per IP (HTTP 429, then a 1-hour
  `Retry-After`). A big language needs tens of requests, so GitLab runs only
  with `GITLAB_TOKEN` (a personal access token with `read_api`), unless named
  with `--sources gitlab`. The workflow passes an optional `GITLAB_TOKEN`
  repository secret.

For 2026Q4, GitLab was fetched only for TypeScript (43,096), Zig (397) and Ada
(148). The run for the top 25 was stopped after TypeScript because the local
machine ran low on memory.

## 2026Q4 comparison

`python compare.py [2026Q4]` prints shares (%) of the 453 collected languages
and writes `2026Q4-compare.png`. The top 10 by commented issues:

| # | Language | Commented issues | GitHub repos, 5+ stars, pushed |
|---|---|---:|---:|
| 1 | TypeScript | 24.0 | 12.7 |
| 2 | Python | 20.4 | 23.0 |
| 3 | Rust | 14.0 | 6.0 |
| 4 | JavaScript | 7.7 | 9.3 |
| 5 | Go | 5.8 | 4.8 |
| 6 | C++ | 3.7 | 5.3 |
| 7 | C# | 3.2 | 3.4 |
| 8 | Java | 2.6 | 3.7 |
| 9 | Shell | 2.2 | 3.1 |
| 10 | C | 2.2 | 3.9 |

Active starred repositories spread more evenly than commented issues. Python
leads instead of TypeScript. Rust, Lean and GDScript are much smaller by
repositories (a few busy projects with a lot of discussion). C, C++, Java,
HTML, PHP, Ruby, R and Jupyter Notebook are bigger by repositories (many
quieter projects).

## Caveats

- GitHub's language is the repository's main language, not every file's.
- 5 stars is an arbitrary bar against throwaway repositories, and pushes
  include bots and mirrors.
- Without a token, GitHub search allows 10 requests a minute. The 2026Q4 run
  took 1 h 18 min at 8 s spacing with 16 rate-limit retries. With a token
  (2.1 s spacing), both GitHub queries for every language take about 30 min.
- Counts are as of each entry's fetch time (`ghFetched`, `gitlabFetched`).
