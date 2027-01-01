# Data experiments

These are the experiments behind Languish's new data, all run on 2026-12-29. Each section gives the question, the method, the result and the decision. The numbers come from live queries that day, so a rerun can differ slightly.

## Contents

| Folder | What it holds |
|---|---|
| `sources/` | `report.md`, the research on data sources, and two Innovation Graph helper scripts |
| `github-trial/` | The top-5 trial: plots, the plot script, the trial data, and the spike probe |
| `wikipedia/` | The Wikipedia pageviews sample: fetch, summary and plot scripts, and `wiki.png` |
| `linguist/` | Summaries from the Linguist review: `add.json` and `compare.json` |
| `ai/` | `ai-share.mjs`, the visible-AI counter, and its first results |

The fetch script for the site's data is `scripts/src/counts.ts`, not here.

## Running the scripts

- **Python:** 3.10 or later, with matplotlib for the plots (`pip install -r experiments/requirements.txt`, ideally in `experiments/venv/`). The fetch scripts need only the standard library.
- **Node:** 26 (or 22.18 and later) for `scripts/src/counts.ts`, which Node runs directly as TypeScript. `github-trial/spike.mjs` runs on any recent Node.
- Every script finds its files relative to its own folder, so it can run from anywhere:
  - `python experiments/github-trial/plot.py` redraws the six PNGs from `counts-top5.json` and the old GH Archive data in `scripts/data/`.
  - `python experiments/github-trial/cmp.py` prints the before and after of the GoogleCodeExporter change and the shares for each comment filter.
  - `python experiments/wikipedia/fetch.py`, then `fetch_access.py`, refetch the raw pageviews into `wikipedia/raw/` (about 45 requests at 1 a second). `summarize.py` and `plot.py` then read them.
  - `node experiments/ai/ai-share.mjs --quarters 2025Q1,2026Q3` counts visible AI (section 11).
  - `python experiments/sources/ig_summary.py languages.csv` and `ig_compare.py new.csv old.csv` read Innovation Graph CSVs.
- Without a token, GitHub search allows 10 requests a minute. Set `GITHUB_TOKEN` for 30.

## Left out, and where to get it

- **The raw research downloads** (about 17 MB). The sources are:
  - GitHub search API: <https://docs.github.com/en/rest/search/search>
  - GitHub Innovation Graph: <https://github.com/github/innovationgraph> (`data/languages.csv`; older releases are in its git history)
  - ClickHouse public GitHub events: <https://play.clickhouse.com/> (table `github_events`)
  - GH Archive: <https://www.gharchive.org/>
  - Wikimedia pageviews API: <https://wikimedia.org/api/rest_v1/> (`metrics/pageviews/per-article`)
  - Stack Exchange API: <https://api.stackexchange.com/docs>
- **The raw Wikipedia pageviews** (51 files, 1.1 MB). Refetch them with the two fetch scripts.
- **Linguist's `languages.yml`:** <https://github.com/github-linguist/linguist/blob/main/lib/linguist/languages.yml>
- **Fetch logs and one-off patch scripts.** Every value in the logs is in the data files.

## 1. GitHub `pushed:` is the last push

- **Question:** can a count of repos "pushed" in each quarter measure activity? A trial in another folder had fetched it: repos with at least 5 stars, by language, pushed in each quarter from 2010 to 2026 (29,812 rows, 438 languages).
- **Method:** compare a busy repo's counts for an old and a new quarter.
- **Result:** `pushed:` matches a repo's *last* push, not any push in the range.
  - `repo:torvalds/linux pushed:2015-01-01..2015-03-31` gives **0**.
  - `repo:torvalds/linux pushed:2026-10-01..2026-12-31` gives 1.
  - So a quarter counts repos that went quiet then. Recent quarters count every repo still active. That's why the totals climbed from about 125k (2025Q1) to about 698k (2026Q4).
  - Counts can still dip between quarters, because a repo that comes back to life moves to a newer quarter.
- **Decision:** that data was dropped. Old quarters lean toward languages whose repos were abandoned then, and shares can't fix that.

## 2. Data sources compared

Details are in `sources/report.md`. In short:

| Source | Measures | From | Verdict |
|---|---|---|---|
| GitHub search: issues and PRs created per quarter | activity during the quarter | 2008 (PRs from 2011) | **chosen** |
| GitHub Innovation Graph | unique pushers per quarter | 2020Q1 | a check at most |
| ClickHouse / GH Archive | events (the old site's source) | 2012 in the old data | no longer usable |
| Wikipedia pageviews | interest | 2015Q3 | left out for now (section 8) |
| Stack Overflow questions | questions per tag | 2008 | frozen as a legacy series |
| Hacker News, Reddit, package registries | various | – | not usable across languages |

- **GitHub search** (`is:issue language:X created:A..B`):
  - `language:` works in issue and PR search. It filters on the repo's current primary language.
  - The counts are exact and repeatable. The same query twice gave the same total, and `incomplete_results` was false up to 56.7M hits. Only `total_count` is needed, so one small request gives each value.
  - It needs no BigQuery and no local storage, and it is live.
  - Bot apps can be excluded. Leaving out Dependabot and Renovate cut JavaScript PRs in 2024Q1 by 21%.
  - Limits: issues in deleted or private repos vanish, so history drifts a little. The script keeps each value as first fetched.
- **GH Archive is shrinking in 2026.** One hourly file was 31.6 MB in March 2026 and 3.9 MB on 2026-12-27. In ClickHouse, monthly stars from the `gharchive` source fell from 2.96M (2026-01) to 4k (2026-12), and new sources took over from September. ClickHouse's only repo-to-language table is a snapshot from 2022-07-20, which matches 4% of PRs opened in 2026Q4. The cause wasn't confirmed, but neither is a reliable ongoing source.
- **Stack Overflow has collapsed.** All questions went from 138,183 (2024Q1) to 3,109 (2026Q3). Python went from 59,103 (2022Q1) to 380 (2026Q3). The API itself works. The stalls were its quota: 300 requests a day without a key, 10,000 with one. For most languages recent quarters are near zero, so it's noise from 2025 on.
- **Innovation Graph** counts "the number of unique developers in each economy who made at least one git push to a repository with a given programming language during each quarter" (from its datasheet). Its limits:
  - It starts in 2020Q1 and comes out about 4 months late.
  - A repo seems to count for every language in it. In 2026Q2 Dockerfile has 2.14M pushers, and HTML (8.3M) is above JavaScript (7.0M). So it means "pushed to a repo containing X".
  - Countries with under 100 developers for a language are left out. Small languages shrink or vanish (Gleam: 321 in all for 2026Q2).
  - There are no global totals. Summing the countries gives a lower bound.
  - Old quarters have never been revised: all 180,338 rows of the Q1 2026 release matched the current file.
- **Decision:** GitHub issue and PR search is the main source. It is the only one that measures activity during each quarter, for most languages, cheaply and live, with history back to 2011.

## 3. The top-5 trial and the 2011Q1 start

- **Question:** do the new search counts look sane next to the old GH Archive data?
- **Method:** fetch PRs and issues, bots excluded, for the top 5 languages by the site's recent stars share: Python, TypeScript, JavaScript, Go and C++. Q1 of each year, 2008-2026, no token: 190 requests in about 26 minutes. The plots show shares among the five and the summed totals.
- **Plots:** `github-trial/shares.png` and `totals.png`.
- **Result:**
  - PR shares track the old data closely. JavaScript held 45-51% in 2015-2017 and fell to 22% in 2025. TypeScript passes JavaScript around 2023-2024. Go holds about 10% from 2020. C++ falls from about 15% to 6%.
  - Python sits a few points higher in the new data (25-27% against 20-22% in 2024-2025), plausibly from bot reduction.
  - From 2021 the old GH Archive PR totals are 2-3 times the new ones (9.9M against 3.6M in 2021). Before about 2019 the two agree well.
  - **PR search returns 0 before 2011.** Issues before 2011 are few and odd: mostly imports from other trackers, with original dates. Python has 3,224 issues in 2008Q1, before GitHub's public launch.
  - The old data starts in 2012, and its first year is thin.
- **Decision:** the site starts at 2011Q1.

## 4. The 2015-2016 issue spike: GoogleCodeExporter

- **Question:** why did issues jump in 2015 and 2016 (823k and 1.55M for the five in Q1, against 790k in 2017), with C++ at 25% in 2015 and Python at 39% in 2016?
- **Method:** sample the issues from spike days with `github-trial/spike.mjs`, tally repos and authors, then count by author (24 requests).
- **Result:** Google Code shut down, and projects moved to GitHub with their issues. All the imported issues have one author, `GoogleCodeExporter`. It wrote 69% of C++ issues in 2015Q1 and 74% of Python issues in 2016Q1. It is an ordinary account, not an app, so the bot filter missed it. `comments:>0` removed 93% of the 2015 imports, but kept about 75% of 2016's, which came with their comments.
- **Decision:** every query now has `-author:GoogleCodeExporter`, and the values were refetched. The five's issue totals now climb smoothly: 299k (2014), 445k, 626k, 952k (2018). Nothing else moved by more than about 0.01%. `github-trial/counts-before.json` is the data before this change, and `cmp.py` compares the two.

## 5. Raw, `comments:>0` and `comments:>2`

- **Question:** does counting only issues and PRs with comments clean out noise without bending the trends?
- **Method:** the same queries with `comments:>0` and with `comments:>2`, for the five languages, Q1 2011-2026.
- **Plots:** `github-trial/shares-commented.png` and `totals-commented.png` (raw, >0 and old); `shares-discussed.png` and `totals-discussed.png` (raw, >0, >2 and old).
- **Result:**
  - `comments:>0` keeps about 40-50% of PRs and 45-65% of issues. Trends steepen a little but don't bend. JavaScript's 2016 PR hump goes away (51% to 38%), and commented PR shares look more like issue shares. Many uncommented PRs are likely self-merged or automated.
  - `comments:>2` keeps only about 13-20%. It reshuffles PR shares: Go in 2022 is 11% raw, 13% at >0 and 18% at >2. JavaScript in 2024 is 28%, 21% and 13%. Issues bend much less, and in 2026 all three issue views nearly agree (TypeScript about 38%, Python 32-34%).
  - So `>2` on PRs partly measures review culture: Go and C++ projects review heavily, and JavaScript has many small, quickly merged PRs. That's a real difference, but not the question "how much is each language used".
- **Decision:**
  - The default metric is **commented issues** (`issuesCommented`). Issues seem more trustworthy than PRs, where many tiny PRs can weigh too much.
  - **Commented PRs** (`prsCommented`) are collected second.
  - Raw counts and `>2` are deferred. The script can still fetch them by name.
  - The old metrics (GH Archive issues, PRs and stars, and Stack Overflow) stay selectable, labelled as no longer updated.

## 6. Stars can't filter issue or PR search

- **Question:** can counts be limited to repos with some stars, as the old pushed data was, to cut spam?
- **Result:** no. `stars:` is a repository-search qualifier. In issue and PR search it is read as free text: Rust PRs in 2024Q1 gave 381,070 without it, 7 with `stars:>=100` (obscure repos), and 0 with `stars:>=100000`. Listing popular repos with `repo:` doesn't scale, since a query allows only 5 boolean operators.
- **Decision:** per-item filters such as `comments:>0` do this job instead. Repo search does support stars, but "repos created with 10+ stars" favours old quarters, which have had longer to collect stars, so it was left out.

## 7. Language names and which languages to collect

- **Unknown names match everything.** If GitHub doesn't know a `language:` value, it ignores the filter and counts every issue, about 16.3M a year. Nine old keys did this: Arduino, DCPU-16 ASM, DOT, Interface Description Language, KiCad, Logo Language, Ragel in Ruby Host, Visual Basic and Sass/SCSS. No bad values were stored. **The guard:** the activity check also counts all issues, and flags any language whose count is over half of that.
- **Linguist review:** keys were compared with Linguist's current `languages.yml` (869 entries).
  - 297 languages were added: 218 programming, 33 markup, 10 prose, and 36 language-like data formats such as GraphQL, TOML and Prisma. Lockfiles and configs were left out. The list is `linguist/add.json`.
  - `linguist/compare.json` lists the case-only differences, old names that search still takes as aliases, keys missing from Linguist, and the missing languages by type.
- **Renames:** the keys use GitHub's current names, since the queries need them. Old names map onto them in `merge.ts`, so old data still lines up. Examples: DOT to `Graphviz (DOT)`, Visual Basic to `Visual Basic .NET`, Coq to `Rocq Prover`, Mathematica to `Wolfram Language`. Aliases such as Bro and Zeek count the same repos, so keeping both would double count.
- **Activity rule:** a language is collected if it had **at least 5 commented issues** in the year through the latest finished quarter (2025Q4-2026Q3 for this check). That is one search per language. Over all 733 valid languages, 218 had none and 280 had fewer than 5, so 453 are collected (the count is stored as `yearIssues` in `keys.csv`). Cut languages stay in `keys.csv`, marked as not collected, and are rechecked each time, so one that picks up comes back. Adding languages is welcome; pruning is kept light.

## 8. Wikipedia pageviews

- **Question:** is Wikipedia worth adding as an "interest" metric?
- **Method:** monthly English Wikipedia views for the five articles, 2015-07 to 2026-11, by agent type and access method, summed to finished quarters (2015Q3-2026Q3).
- **Plot:** `wikipedia/wiki.png`.
- **Result:**
  - **Bot leakage:** in 2020Q4-2021Q1 and 2021Q3-2023Q3, desktop views counted as human readers run up to 6 times normal for JavaScript and C++. Mobile stays flat. Shares in those quarters are meaningless unless only mobile views are used.
  - **Curiosity, not use:** in 2026Q1 TypeScript has 7% of the five's views against 38% of GitHub issues. Go and C++ come out high. The direction agrees (TypeScript up, JavaScript down), but damped.
  - **Falling traffic:** the five held at about 1.52M views a quarter through 2019. Then 1.13M in 2024Q3, 957k in 2025Q3 and 739k in 2026Q3: down 23% in a year and about half the 2016 level. The fall starts in 2024, likely from AI answers. Some may be better bot detection.
  - Redirect titles such as Golang carry only 1-4% of views.
- **Decision:** left out for now. If it comes back, it would use mobile views only, labelled as interest. Scripts send the User-Agent `languish (https://tjpalmer.github.io/languish)`, as Wikimedia asks.

## 9. Agent-era growth in 2026

- **Result:** from 2025Q1 to 2026Q1 the five's totals jumped: PRs 6.1M to 13.8M (×2.25), issues 1.93M to 3.61M (×1.87). The research saw the same for all languages: issues 3.9M (2024Q1) to 15.1M (2026Q3). Filters don't remove it. For PRs the jump grows with the filter (×2.6 at >0, ×2.8 at >2), probably from bot review comments. For issues it shrinks (×1.74 at >0, ×1.33 at >2). Agent work from ordinary accounts can't be filtered out.
- **Decision:** accepted as real activity. Languish plots each language's share of a quarter, which cancels most of the growth. Shares still move somewhat toward languages agents favour: TypeScript's raw PR share went from 33% to 39%.

## 10. Learning Lab, numpy's Trac import, and a spike audit

- **Question:** why is Ruby high through 2020, HTML triple in 2021Q2, and Python high in 2012Q3-Q4? And are there other spikes like them?
- **Method:** as in section 4, with `github-trial/spike.mjs` and plain counts. For the audit, the top 42 languages by commented issues were scanned for quarters over 1.4 times both neighbours' share, and for steps that reverse, then sampled (about 60 requests).
- **Result:**
  - GitHub Learning Lab's bot opened course issues in students' copies of its template: 105,146 of Ruby's 130,290 commented issues in 2020Q2, and 115,630 of HTML's 164,329 in 2021Q2, when the template's language changed. It opened 1.44M issues and PRs in 2018-2022: 462k in Ruby repos, 425k HTML, 109k JavaScript, 43k Python, 23k each Dockerfile and CSS, 9k CodeQL, and small amounts in 70 other languages.
  - numpy's Trac tickets were imported in 2012, first into a test copy (`thouis/numpy-trac-migration`, 5,423), then by `numpy-gitbot` (3,208).
  - Java's 2015Q2 bump is Google Code projects moving their own issues, spread over many accounts, so it stays.
  - The audit found four more automations or imports, now left out:
    - Upptime status pages open an issue whenever a monitored site goes down ("🛑 X is down", label `status`), from the owner's own account (in a sample of 200, `github-actions` opened 35, the rest mostly one or a few each), so only the label catches them: 163k commented issues in 2025Q1 in all languages, 2.42M in 2020-2026Q3. They are 52,287 of JSON's 53,950 in 2025Q1, so JSON's whole curve is mostly status alerts. Markdown too: 111,910 of its 113,915 in 2025Q1. `-label:status` drops them (165,756 in 2025Q1, so about 2% other issues; 151 in YAML, none in the big languages).
    - `app/doug-piranha-bot`, a private Renovate instance: 20,544 Renovate Dashboard issues in 2023, 9,390 of Dockerfile's 12,999 in 2023Q3 (the Dockerfile step of 2023Q2-Q4). Other Renovate Dashboard issues in 2023 are only 231.
    - `DartBot`, Dart's Google Code import: 11,237 in all, 2,653 of Dart's 4,411 in 2015Q2.
    - `mapserver-bot`, MapServer's Trac import: 4,191, all in C in the first days of April 2012 (C at 6.2% in 2012Q2 against 3.4% and 3.8%; about 3.6% without it).
  - A sweep of 1,500 newest commented issues on 15 days in 2019Q2, 2023Q3, 2024Q4, 2025Q4 and 2026Q2, in all languages, found one more big automation: the `github-actions` app, issues opened by workflows (GitHub Skills exercises, Learning Lab's successor; deploy approvals; generated task lists). It's 5,402 of 1.70M in 2021Q2 (0.3%), 34,291 of 1.91M in 2023Q3 (1.8%), 93,417 of 2.10M in 2025Q4 (4.4%) and 235,554 of 4.30M in 2026Q2 (5.5%). In 2025Q4: JavaScript 10.7%, Markdown 10.4%, HTML 6.0%, TypeScript 3.5%, Python 3.1%, Go 1.6%, C++ 1.5%, Java 0.8%. Left out too.
  - Smaller bots seen, left in: `webcompat-bot`, `adguard-bot`, `greenkeeper`, `net-helix`, `gopherbot`, `pulumi-bot`, `jenkins-infra-bot`, `termux-pacman-bot`, `ror-curator-bot`, `shopwareBot`, `linear` and `code423n4`/`c4-submissions` audit findings, each 1-2 in a sample of 100 or less.
  - GitHub search has no wildcard for bots: `-author:app/*` and `-author:*bot` fail (422), and `-is:bot` is ignored. Queries with all exclusions are 360 characters for "Mathematical Programming System", over the 256 limit, but it doesn't count qualifiers: the full query works, and its last exclusion, `-label:status`, takes JSON's 2025Q1 from 53,950 to 266.
  - Real, so left: MDX 2012Q1 and 2013Q3 are `twbs/bootstrap` (now counted as MDX) at Bootstrap 2 and 3; LLVM 2024Q3 is `llvm/llvm-project`; Jupyter Notebook 2023Q2 is the LLM boom and GirlScript Summer of Code; TeX 2013Q2, Vue 2015Q3 and OCaml 2013 (Real World OCaml's beta) are single real projects in small languages. Old imports with original dates, such as `p5pRT` (Perl's RT, about 200 a quarter), `gopherbot` and `sf-issues` (389 in all), are smooth or tiny.
  - Unexplained: Scala has 3,016 in 2023-05-21..25 (about 100 a day otherwise) and PowerShell 4,258 in 2020-01-21..28 (about 50 a day). Samples show many ordinary repos and authors, so there's no account to leave out.
- **Decision:** queries also have `-author:app/github-learning-lab -author:numpy-gitbot -repo:thouis/numpy-trac-migration`, and the affected values were refetched: Python 2012, and commented issues in 2018-2022 for the 50 languages where the bot's count was at least 5% of the language's smallest quarter. Also `-author:DartBot -author:mapserver-bot -author:app/doug-piranha-bot -author:app/github-actions -label:status`. Those values were refetched too: commented issues for the Learning Lab languages and JSON and Markdown in 2018-2022, Dart and C in 2012-2015, and all collected languages from 2023 on. Line colours were then recomputed (`npm run colors`).

## 11. Visible AI in 2025-2026

- **Question:** how much of the 2026 growth (section 9) is visible AI? And does it move language shares?
- **Method:** run on 2026-12-30. Counts of commented issues and PRs (`comments:>0`, with the same exclusions as `counts.ts`), and the part of them that shows AI:
  - **Agent authors:** opened by an agent account, such as `app/copilot-swe-agent`, `app/google-labs-jules`, `app/devin-ai-integration`, `app/claude`, `app/cursor` or `app/coderabbitai`.
  - **AI commenters:** an AI app commented, via `commenter:app/<slug>`: `claude`, `coderabbitai`, `dosubot`, `copilot-swe-agent`, `chatgpt-codex-connector`, `gemini-code-assist` and others.
  - **Markers:** text that tools add to the body from the user's own account: "Generated with Claude Code", "Codex Task", "Open in Cursor".
  - Each group is one OR group, with `advanced_search=true`. A group can't be negated: `NOT (...)` gives 0 and `-(...)` gives 422. Negating each term works, so only positive counts are used. Qualifiers don't count toward the 256-character limit.
- **Result, all languages:**

  | Quarter | Commented issues | Visibly AI | Commented PRs | AI-made | AI-commented |
  |---|---|---|---|---|---|
  | 2024Q3 | 1.75M | 0.3% | | | |
  | 2025Q1 | 1.80M | 0.5% | 3.98M | 0.2% | 4.1% |
  | 2025Q3 | 1.79M | 1.4% | | | |
  | 2026Q1 | 2.66M | 2.0% | 9.94M | 14.1% | 24.6% |
  | 2026Q3 | 6.34M | 2.4% | 19.9M | 19.7% | 26.4% |

  AI-made PRs are agent authors or markers.
- **Result, per language** (share of all commented issues, with and without visible AI in both counts):

  | Language | 2025Q1 | 2026Q1 | 2026Q3 | Visibly AI, 2026Q3 |
  |---|---|---|---|---|
  | Python | 19.0 / 18.9% | 18.7 / 18.6% | 20.2 / 20.2% | 2.4% |
  | TypeScript | 14.4 / 14.2% | 21.7 / 21.5% | 24.9 / 24.8% | 2.8% |
  | JavaScript | 6.7 / 6.7% | 6.3 / 6.3% | 8.1 / 8.1% | 2.1% |
  | Rust | 4.0 / 4.0% | 6.6 / 6.6% | 9.4 / 9.4% | 3.1% |
  | Java | 6.0 / 6.0% | 4.0 / 4.0% | 2.8 / 2.8% | 1.3% |

  Taking visible AI out moves no share by more than 0.2 points. Full counts are in `ai/results-2026-12-30.md`.
- **Verdict:**
  - Visible AI explains little of the issue growth. Commented issues grew by 4.5M from 2025Q1 to 2026Q3, and visible AI by 145k, about 3% of it.
  - PRs are clearly agent-driven. One in five commented PRs in 2026Q3 was made by an agent, and one in four had an AI reviewer.
  - Most agent use is invisible to search. Agents mostly work through users' own accounts, and many tools leave no marker. So the true AI share is higher, by an unknown amount.
- **Caveats:** the lists are a sample of known tools, not all of them. Markers can be edited out, and a few appear in quoted text. `commenter:` counts any comment, so an AI review on a human PR counts as AI-commented. Counts are of live data and drift a little.
- **Decision:** none needed. Languish plots shares, and visible AI doesn't move them. Rerun with `node experiments/ai/ai-share.mjs --quarters 2025Q1,2026Q3 [--langs Python,Rust] [--kind issues|prs|both] [--dry-run]`. It reads the exclusions from `scripts/src/counts.ts`, takes 5 requests per quarter, language and kind, and prints a Markdown table. `--dry-run` prints the queries only.

## 12. Innovation Graph developers

- **What:** the optional metric "GitHub developers (Innovation Graph)" sums, per language and quarter, the Innovation Graph's unique developers who pushed code, over all economies (`scripts/src/ig.ts`). The "EU" row is an aggregate of other rows and is skipped. No population scaling.
- **Undercount:** the source leaves out cells under 100 developers per economy. A big language loses little, but a small one spread over many economies can lose most of its count, or vanish. In 2026Q2, 363 of the site's languages have a value (the smallest sum is 104), against 433 with commented issues. So small languages' shares here run low, and this metric is best for comparing large ones.
- **Lag:** data starts in 2020Q1 and runs about a quarter behind GitHub search, so it's off by default. Switched on, the mean leaves it out of the quarters it hasn't reached yet, with a dashed line where it stops.
