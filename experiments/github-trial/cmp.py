"""Compare the trial counts before and after leaving out GoogleCodeExporter, and print
shares among the five for raw, comments:>0 and comments:>2. Run: python cmp.py"""
import json
import os
HERE = os.path.dirname(os.path.abspath(__file__))
L=["Python","TypeScript","JavaScript","Go","C++"]
def ld(p):
    d=json.load(open(os.path.join(HERE, p), encoding="utf-8")); k=d["keys"]
    return {(r[0],r[1]):dict(zip(k,r)) for r in d["rows"] if r[0] in L and r[1].endswith("Q1")}
a=ld("counts-before.json"); b=ld("counts-top5.json")
for m in ["issues","issuesCommented","prs","prsCommented"]:
    print(m)
    for y in range(2008,2027):
        row=[]
        for l in L:
            o=a.get((l,f"{y}Q1"),{}).get(m); n=b[(l,f"{y}Q1")].get(m)
            if o!=n: row.append(f"{l} {o}->{n}")
        if row: print(" ",y,"; ".join(row))
def sh(m,y):
    t=sum(b[(l,f"{y}Q1")][m] for l in L); return t,[round(100*b[(l,f"{y}Q1")][m]/t,1) for l in L]
for kind in ["prs","issues"]:
  for y in [2011,2014,2016,2018,2020,2022,2024,2025,2026]:
    print(kind,y," | ".join(f"{s}: {sh(kind+s,y)}" for s in ["","Commented","Discussed"]))
