import csv, sys, collections

path = sys.argv[1]
rows = list(csv.DictReader(open(path, newline="", encoding="utf-8")))
quarters = sorted({(int(r["year"]), int(r["quarter"])) for r in rows})
langs = {r["language"] for r in rows}
types = collections.Counter(r["language_type"] for r in rows)
print("quarters", quarters[0], "..", quarters[-1], len(quarters))
print("languages", len(langs), "types", dict(types))
print("min num_pushers", min(int(r["num_pushers"]) for r in rows))
print("countries", len({r["iso2_code"] for r in rows}))
tot = collections.defaultdict(int)
for r in rows:
    tot[(r["language"], int(r["year"]), int(r["quarter"]))] += int(r["num_pushers"])
last = quarters[-1]
for name in ["Python", "JavaScript", "Rust", "Zig", "Go", "Odin", "Nim", "Haskell", "COBOL", "Gleam"]:
    print(name, tot.get((name, *last)), tot.get((name, *quarters[0])))
# per-country thresholds: how many languages appear globally in last quarter
print("langs last quarter", len({k[0] for k in tot if k[1:] == last}))
