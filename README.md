# Languish &mdash; Programming Language Trends

## Links

- [Languish live site](https://tjpalmer.github.io/languish/)
  - Try it out!
- [Context Free video channel](https://www.youtube.com/channel/UCS4FAVeYW_IaZqAbqhlvxlA), for which this tool was originally designed
  - *Subscribe if you like programming languages!*


## Features

- Currently provides data from GitHub issue and pull request search, from 2011 on
- Measures current activity/velocity rather than total past mass
- Defaults to a simple "Mean Score" of other percentages, weighted by hand
  - By default, just GitHub issues with at least one comment
  - I don't want a fancy equation that allows me just to get the results I want
- Can change y axis metric without changing language selections
- Provides metrics for many languages
- Links to GitHub topics and trending repos by language
- Can permalink to Languish configured selections and metric
- Less than 275 KB (including data) and only 6 HTTP requests
- *Limitation:* Works on my phone, but not carefully tailored for mobile


## Data notes

- Each value is a language's share of a quarter, so overall growth cancels out
- Sources:
  - **GitHub search** (current): issues and pull requests created each quarter, per language, with bots and bulk imports left out. Fetched by `scripts/src/counts.ts` into `scripts/data/counts.json`. Commented issues and commented PRs are shown; raw and 3+ comment counts appear under "More metrics" once fetched.
  - **[GitHub Innovation Graph](https://github.com/github/innovationgraph)** (CC0-1.0, 2020Q1 on, about a quarter behind; off by default): developers who pushed code per language, summed over economies. Refresh with `npm run ig`, which fetches `data/languages.csv` into `scripts/data/ig.json` (or `npm run ig -- path/to/languages.csv` for a downloaded copy), then `npm run build`. It undercounts small languages ([section 12](experiments/README.md#12-innovation-graph-developers)).
  - **GitHub repos, 5+ stars, active** (2026Q4 on; off by default): repositories with 5+ stars whose last push was in the quarter, from `scripts/src/snapshot.ts` into `scripts/data/snapshots/YYYYQN.json` (`ghStars5`). Only measurable right after a quarter ends, so the snapshot workflow adds one file each quarter and earlier quarters stay missing ([snapshots](experiments/snapshots/README.md)).
  - **GH Archive** issues, PRs and stars, and **Stack Overflow** questions (old, to 2025Q2): still selectable, but no longer updated
- `scripts/src/merge.ts` merges these into the site's data. Values not fetched yet stay missing, not zero, and a quarter of a new metric shows only once nearly all collected languages have it.
- Each metric in the mean has a checkbox: unchecked counts as weight 0 but keeps its weight for when it's checked again.
- The mean averages, for each quarter, only the weighted metrics with data there, so a metric starting or stopping doesn't drag the rest down. Dashed lines on the chart mark where the mix changes.
- Counts rise sharply in 2026, with AI agents. Visible AI is only about 2% of commented issues, and taking it out barely moves shares ([section 11](experiments/README.md#11-visible-ai-in-2025-2026)).
- [Data experiments](experiments/README.md): why the new data comes from GitHub issue search, and what was tried and left out


## Credits

- Uses icons from [Feather Icons](https://feathericons.com/) and [Font Awesome](https://fontawesome.com/), via [IcoMoon](https://icomoon.io/)
- Uses dependencies as specified in the package.json file
- Please see their respective licenses
- Uses developer counts from the [GitHub Innovation Graph](https://github.com/github/innovationgraph) (CC0-1.0)
- Previously used data from [GitHut 2.0](https://madnight.github.io/githut/) and still bases some queries and analysis from here


## Additional notes

- [Adding a language to GitHub](https://github.com/github/linguist/blob/master/CONTRIBUTING.md#adding-a-language)
- Stack Overflow tag query:
  ```sql
  select
    tags,
    extract(year from creation_date) year,
    extract(quarter from creation_date) quarter,
    count(*) count
  from `bigquery-public-data.stackoverflow.posts_questions`
  group by tags, year, quarter
  order by count(*) desc
  ```
- Also: https://data.stackexchange.com/ (with 50k row limit but updates sooner)
  ```sql
  SELECT
    t.TagName,
    DatePart(quarter, p.LastActivityDate) AS q,
    Year(p.LastActivityDate) AS y, 
    COUNT(p.Id) As NumPosts
  FROM Posts p
  JOIN PostTags pt ON p.Id = pt.PostId
  JOIN Tags t ON t.Id = pt.TagId
  WHERE Year(p.LastActivityDate) = 2022 AND DatePart(quarter, p.LastActivityDate) = 4
  GROUP BY DatePart(quarter, p.LastActivityDate), Year(p.LastActivityDate), t.TagName
  ORDER BY y, q, NumPosts DESC
  ```
- https://subredditstats.com/api/subreddit?name=Python
- https://wikimedia.org/api/rest_v1/
