// Spike probe. node spike.mjs sample "<q>" ...  (tally repos in 100 results)
//              node spike.mjs count "<q>" ...   (total_count only)
const [mode, ...queries] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = {
  "User-Agent": "languish",
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};
for (const q of queries) {
  await sleep(8000);
  const per = mode == "sample" ? 100 : 1;
  const url = `https://api.github.com/search/issues?per_page=${per}&sort=created&order=asc&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    console.log(q, "HTTP", res.status, (await res.text()).slice(0, 200));
    continue;
  }
  const body = await res.json();
  console.log(`${body.total_count}\t${q}`);
  if (mode != "sample") continue;
  const tally = new Map();
  const users = new Map();
  for (const item of body.items) {
    const repo = item.repository_url.replace("https://api.github.com/repos/", "");
    tally.set(repo, (tally.get(repo) || 0) + 1);
    const key = `${repo} ${item.user.login}`;
    users.set(key, (users.get(key) || 0) + 1);
  }
  const top = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log("  repos:", top.map(([r, n]) => `${r}=${n}`).join(", "));
  const topUsers = [...users].sort((a, b) => b[1] - a[1]).slice(0, 4);
  console.log("  repo+author:", topUsers.map(([r, n]) => `${r}=${n}`).join(", "));
  const commented = body.items.filter((i) => i.comments > 0).length;
  console.log(`  with comments: ${commented}/${body.items.length}; e.g. ${body.items[0]?.html_url} "${body.items[0]?.title?.slice(0, 60)}"`);
}
