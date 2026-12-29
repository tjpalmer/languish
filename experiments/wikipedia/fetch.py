"""Fetch monthly en.wikipedia pageviews into raw/<agent>/<title>.json. Usage: python fetch.py [rawdir]
(default: raw/ next to this script)"""
import json, os, sys, time, urllib.parse, urllib.request
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
UA = "languish (https://tjpalmer.github.io/languish)"
MAIN = ["Python_(programming_language)", "TypeScript", "JavaScript", "Go_(programming_language)", "C++"]
EXTRA = ["Golang", "Go_programming_language", "Python_programming_language", "Javascript", "Typescript",
         "C_plus_plus", "CPlusPlus", "Python_(language)", "Go_(language)"]
jobs = [(a, t) for a in ("user", "automated", "spider", "all-agents") for t in MAIN] + [("user", t) for t in EXTRA]
for agent, title in jobs:
    d = os.path.join(RAW, agent); os.makedirs(d, exist_ok=True)
    out = os.path.join(d, title.replace("/", "_") + ("" if title in MAIN else "~redir") + ".json")
    if os.path.exists(out):
        continue
    url = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/"
           f"{agent}/{urllib.parse.quote(title, safe='')}/monthly/2015070100/2026113000")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        body = json.dumps({"error": e.code, "detail": e.read().decode("utf-8", "replace")[:300]}).encode()
    with open(out, "wb") as f:
        f.write(body)
    print(agent, title, len(body), flush=True)
    time.sleep(1.1)
