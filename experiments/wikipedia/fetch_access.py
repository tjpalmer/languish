"""Fetch user monthly views by access method into raw/user-<access>/. Usage: python fetch_access.py [rawdir]
(default: raw/ next to this script)"""
import os, sys, time, urllib.parse, urllib.request
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
UA = "languish (https://tjpalmer.github.io/languish)"
MAIN = ["Python_(programming_language)", "TypeScript", "JavaScript", "Go_(programming_language)", "C++"]
for access in ("desktop", "mobile-web", "mobile-app"):
    d = os.path.join(RAW, "user-" + access); os.makedirs(d, exist_ok=True)
    for t in MAIN:
        out = os.path.join(d, t + ".json")
        if os.path.exists(out): continue
        url = (f"https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/{access}/user/"
               f"{urllib.parse.quote(t, safe='')}/monthly/2015070100/2026113000")
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
            body = r.read()
        open(out, "wb").write(body); print(access, t, len(body), flush=True); time.sleep(1.1)
