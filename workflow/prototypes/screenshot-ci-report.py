"""Trial: puts the machines' results together. usage: screenshot-ci-report.py <folder with machine-*>"""
import collections, glob, json, os, sys
folder = sys.argv[1]
rows = []
for file in sorted(glob.glob(f"{folder}/machine-*/rows.jsonl")):
    machine = file.replace("\\", "/").split("machine-")[1].split("/")[0]
    for line in open(file, encoding="utf-8"):
        rows.append({**json.loads(line), "machine": machine})
for file in sorted(glob.glob(f"{folder}/machine-*/passes.jsonl")):
    for line in open(file, encoding="utf-8"):
        item = json.loads(line)
        print(file.split("machine-")[1][:2], item["name"], "status", item["status"], item["seconds"], "s", len(item["cases"]), "cases")
seen = collections.defaultdict(dict)
for row in rows:
    if row["original"]:
        seen[row["case"], row["capture"]].setdefault(row["original"], set()).add((row["machine"], row["app"]))
twice = {key: value for key, value in seen.items() if len(set().union(*value.values())) > 1}
print("original pictures", len(seen), "- taken on more than one machine", len(twice), "- of these all the same", sum(len(v) == 1 for v in twice.values()))
for key, value in twice.items():
    if len(value) > 1: print("  VARIES", key, value)
stored = {e["case"]: e for e in json.load(open("parity/discovery/registry.json", encoding="utf-8"))["entries"]}
found = collections.defaultdict(set)
planned = collections.defaultdict(int)
missing = set()
for row in rows:
    planned[row["app"], row["case"]] += 1
    if row["original"] is None or row["candidate"] is None: missing.add((row["app"], row["case"]))
    elif not row["passed"]: found[row["app"], row["case"]].add(row["capture"])
print("cases without every picture", len(missing), sorted(missing))
for app in ("master", "nofix"):
    cases = [case for kind, case in planned if kind == app]
    want = {case: set(stored[case]["visual"]["differing"]) if app == "nofix" and case in stored else set() for case in cases}
    wrong = [case for case in cases if found[app, case] != want[case]]
    print(app, len(cases), "cases,", sum(planned[app, c] for c in cases), "pictures, as the PC stored:", len(cases) - len(wrong))
    for case in wrong: print("  OTHER", case, "PC", sorted(want[case]), "CI", [(r["capture"], r["difference"]) for r in rows if r["app"] == app and r["case"] == case and not r["passed"]])
size = collections.Counter()
for path, _, files in os.walk(folder):
    for name in files: size[os.path.splitext(name)[1]] += os.path.getsize(os.path.join(path, name))
print("bytes by kind", dict(size))
for file in sorted(glob.glob(f"{folder}/machine-*/*/coverage.json")):
    data = json.load(open(file, encoding="utf-8"))
    if not data["valid"]: print(file, json.dumps(data["invalidReasons"], ensure_ascii=False)[:1500])
lines = {tuple(l for l in json.load(open(f, encoding="utf-8"))["keyLines"] if not l.startswith(("character", "case", "mode", "action", "canonical", "capture"))) for f in glob.glob(f"{folder}/machine-*/cache/*/entry.json")}
print("environments", len(lines))
common = set.intersection(*map(set, lines)) if lines else set()
for index, item in enumerate(lines): print(index, [l for l in item if l not in common] or [l for l in item if not l.startswith(("system-colour", "window-metric", "runner"))])
