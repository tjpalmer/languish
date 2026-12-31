"""Summarize raw pageviews. Usage: python summarize.py [rawdir] (default: raw/ next to this script)"""
import json, os, sys
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
def load(agent, fname):
    with open(os.path.join(RAW, agent, fname), encoding="utf-8") as f:
        d = json.load(f)
    if "items" not in d:
        return None, d
    return {i["timestamp"][:6]: i["views"] for i in d["items"]}, d["items"][0]["article"]
def yr(m, y): return sum(v for k, v in m.items() if k.startswith(str(y)))
MAIN = ["Python_(programming_language)", "TypeScript", "JavaScript", "Go_(programming_language)", "C++"]
print("article check / yearly user views 2016, 2020, 2025:")
for t in MAIN:
    m, art = load("user", t + ".json")
    print(f"  {t:32} art={art:32} months={len(m)} first={min(m)} last={max(m)}", [yr(m, y) for y in (2016, 2020, 2025)])
print("agent split 2016 / 2025 (share of all-agents):")
for t in MAIN:
    row = []
    for y in (2016, 2020, 2025):
        alla = yr(load("all-agents", t + ".json")[0], y)
        row.append(" ".join(f"{a[:4]}={yr(load(a, t + '.json')[0], y)/alla:.0%}" for a in ("user", "automated", "spider")))
    print(f"  {t:32}", " | ".join(row))
print("redirect titles (user views) 2016, 2020, 2025:")
for f in sorted(os.listdir(os.path.join(RAW, "user"))):
    if f.endswith("~redir.json"):
        m, art = load("user", f)
        print(f"  {f:40}", "ERR " + str(art)[:80] if m is None else [yr(m, y) for y in (2016, 2020, 2025)])
