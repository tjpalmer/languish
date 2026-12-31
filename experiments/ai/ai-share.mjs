// Visible AI in GitHub issues and PRs: how many commented ones show an AI
// agent author, an AI app commenter, or an AI tool's marker in the body.
//
//   node experiments/ai/ai-share.mjs --quarters 2025Q1,2026Q3 [--langs Python,Rust]
//     [--kind issues|prs|both] [--measures total,authors,commenters,markers,any]
//     [--dry-run]
//
// Without --langs it counts all languages. Set GITHUB_TOKEN for 30 requests a
// minute; without it, requests are spaced about 8 s apart.
import fs from "node:fs";

// What counts as visible AI. Edit these to change the probe.
const AI = {
  // Agent accounts that open issues or PRs themselves.
  authors: ["copilot-swe-agent", "google-labs-jules", "devin-ai-integration", "claude", "cursor", "coderabbitai"],
  // AI apps that comment or review.
  commenters: [
    "coderabbitai", "claude", "copilot-swe-agent", "chatgpt-codex-connector", "dosubot",
    "gemini-code-assist", "devin-ai-integration", "cursor", "google-labs-jules",
  ],
  // Text that AI tools add to bodies from the user's own account.
  markers: ["Generated with Claude Code", "Codex Task", "Open in Cursor"],
};

// The bot and import exclusions, read from the site's fetch script.
function readNoBots() {
  const src = fs.readFileSync(new URL("../../scripts/src/counts.ts", import.meta.url), "utf8");
  const block = src.match(/const NO_BOTS = \[([\s\S]*?)\]/);
  if (!block) throw new Error("NO_BOTS not found in scripts/src/counts.ts");
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).join(" ");
}

function parseArgs(argv) {
  const opts = { quarters: [], langs: [""], kind: "both", measures: ["total", "authors", "commenters", "markers", "any"], dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const list = () => argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    if (arg == "--quarters") opts.quarters = list();
    else if (arg == "--langs") opts.langs = list();
    else if (arg == "--kind") opts.kind = argv[++i];
    else if (arg == "--measures") opts.measures = list();
    else if (arg == "--dry-run") opts.dryRun = true;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!opts.quarters.length) throw new Error("--quarters is required, e.g. --quarters 2025Q1,2026Q3");
  if (!["issues", "prs", "both"].includes(opts.kind)) throw new Error("--kind is issues, prs or both");
  if (!opts.measures.includes("total")) opts.measures.unshift("total");
  const bad = opts.measures.find((m) => !["total", "authors", "commenters", "markers", "any"].includes(m));
  if (bad) throw new Error(`unknown measure ${bad}`);
  return opts;
}

function quarterRange(quarter) {
  const m = quarter.match(/^(\d{4})Q([1-4])$/);
  if (!m) throw new Error(`bad quarter ${quarter}`);
  const year = +m[1], first = (+m[2] - 1) * 3;
  const iso = (d) => d.toISOString().slice(0, 10);
  return `${iso(new Date(Date.UTC(year, first, 1)))}..${iso(new Date(Date.UTC(year, first + 3, 0)))}`;
}

// One OR group per measure. GitHub can't negate a group, so only positive
// counts are taken; qualifiers don't count toward the 256-character limit.
function groups() {
  const authors = AI.authors.map((a) => `author:app/${a}`);
  const commenters = AI.commenters.map((a) => `commenter:app/${a}`);
  const markers = AI.markers.map((m) => `"${m}" in:body`);
  const or = (terms) => `(${terms.join(" OR ")})`;
  return { total: "", authors: or(authors), commenters: or(commenters), markers: or(markers), any: or([...authors, ...commenters, ...markers]) };
}

const token = process.env.GITHUB_TOKEN;
const spacing = token ? 2100 : 8000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;

async function count(q) {
  const headers = { "User-Agent": "languish", Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const url = `https://api.github.com/search/issues?per_page=1&advanced_search=true&q=${encodeURIComponent(q)}`;
  for (let tries = 0; ; tries++) {
    await sleep(Math.max(0, last + spacing - Date.now()));
    last = Date.now();
    const res = await fetch(url, { headers });
    if ((res.status == 403 || res.status == 429) && tries < 3) {
      const reset = +res.headers.get("x-ratelimit-reset") * 1000;
      await sleep(Math.max(10000, reset - Date.now() + 1000));
      continue;
    }
    const body = await res.json();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.message} for ${q}`);
    if (body.incomplete_results) console.error(`incomplete results: ${q}`);
    return body.total_count;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const noBots = readNoBots();
  const ors = groups();
  const kinds = opts.kind == "both" ? ["issues", "prs"] : [opts.kind];
  const ai = opts.measures.filter((m) => m != "total");
  const head = ["kind", "quarter", "language", "total", ...ai.flatMap((m) => [m, "%"])];
  const rows = [];
  for (const kind of kinds) {
    for (const quarter of opts.quarters) {
      for (const lang of opts.langs) {
        const base = [
          kind == "issues" ? "is:issue" : "is:pr",
          lang ? `language:"${lang}"` : "",
          `created:${quarterRange(quarter)}`,
          "comments:>0",
          noBots,
        ].filter(Boolean).join(" ");
        const row = [kind, quarter, lang || "all"];
        let total = 0;
        for (const measure of opts.measures) {
          const q = `${base} ${ors[measure]}`.trim();
          if (opts.dryRun) { console.log(`${measure}\t${q}`); continue; }
          const n = await count(q);
          if (measure == "total") { total = n; row.push(n); }
          else row.push(n, total ? `${((100 * n) / total).toFixed(1)}%` : "-");
        }
        if (!opts.dryRun) { rows.push(row); console.error(row.join(" ")); }
      }
    }
  }
  if (opts.dryRun) return;
  console.log(`| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
  for (const row of rows) console.log(`| ${row.join(" | ")} |`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
