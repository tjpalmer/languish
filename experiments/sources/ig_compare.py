"""Compare Innovation Graph languages.csv releases: revisions, top languages, double counting hints."""
import csv, sys, collections


def load(path):
    rows = {}
    for r in csv.DictReader(open(path, newline="", encoding="utf-8")):
        rows[(r["language"], r["iso2_code"], int(r["year"]), int(r["quarter"]))] = int(r["num_pushers"])
    return rows


new = load(sys.argv[1])
old = load(sys.argv[2])
same = changed = gone = 0
diffs = []
for k, v in old.items():
    if k not in new:
        gone += 1
    elif new[k] == v:
        same += 1
    else:
        changed += 1
        diffs.append((k, v, new[k]))
old_last = max((k2[2], k2[3]) for k2 in old)
added_old_q = sum(1 for k in new if k not in old and (k[2], k[3]) <= old_last)
print("old rows", len(old), "same", same, "changed", changed, "gone", gone, "new rows in old quarters", added_old_q)
for d in diffs[:8]:
    print("  ", d)

tot = collections.defaultdict(int)
for (lang, cc, y, q), v in new.items():
    tot[(lang, y, q)] += v
last = max((y, q) for (_, y, q) in tot)
top = sorted(((v, l) for (l, y, q), v in tot.items() if (y, q) == last), reverse=True)[:25]
print("top", last, top)
