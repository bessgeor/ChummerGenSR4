"""Prototype, not for merging: builds four small tasks through GSD Path 1.7.1 with real Claude coders.

run.py <unpacked package> <new work folder> [--claude <program>] [--stand-in]
Everything it writes is in the work folder. It runs no installer. T003 is stopped on purpose and
T004 pauses as if at a usage limit; both have to land in the end.
"""
import json, os, pathlib, shutil, subprocess, sys, time

here = pathlib.Path(__file__).resolve().parent
package, work = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve()
stand_in = "--stand-in" in sys.argv
node = shutil.which("node")
claude = sys.argv[sys.argv.index("--claude") + 1] if "--claude" in sys.argv else shutil.which("claude")
work.mkdir(parents=True)
home = work / "home"; home.mkdir()
(work / "tmp").mkdir(); (work / "state").mkdir()

rounds = work / "block/rounds"; rounds.mkdir(parents=True)
shutil.copy(here / "block.mts", work / "block/block.mts")
for name in ("develop-review", "open-findings"):
    text = (here.parents[1] / f"src/repair/{name}.ts").read_text(encoding="utf-8").replace('.js"', '.ts"')
    (rounds / f"{name}.ts").write_text(text, encoding="utf-8")

env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), KIT_HOME=os.environ.get("HOME", ""), KIT_USERPROFILE=os.environ.get("USERPROFILE", ""),
           TMP=str(work / "tmp"), TEMP=str(work / "tmp"), TMPDIR=str(work / "tmp"), GSD_PATH_WORKTREE_ROOT=str(work / "wt"),
           PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1", GIT_CONFIG_GLOBAL=str(home / ".gitconfig"),
           KIT_LOG=str(work / "log.jsonl"), KIT_STATE=str(work / "state"), KIT_STOP="T003", KIT_LIMIT="T004",
           KIT_CLAUDE=node if stand_in else str(claude), KIT_CLAUDE_ARGS=json.dumps([str(here / "stand-in.mjs")] if stand_in else []))
env.pop("GSD_PATH_JEV", None); env.pop("ANTHROPIC_API_KEY", None)
(home / ".gitconfig").write_text("[user]\n\tname = trial\n\temail = trial@example.invalid\n[core]\n\tautocrlf = false\n\tlongpaths = true\n[init]\n\tdefaultBranch = main\n")
scripts = package / "skills/gsd-path-build/scripts"

def run(*a, check=True):
    done = subprocess.run([str(x) for x in a], cwd=repo, env=env, capture_output=True, encoding="utf-8", errors="replace")
    if check and done.returncode: sys.exit(f"{a}\n{done.stdout[-3000:]}\n{done.stderr[-3000:]}")
    return done
def helper(name, *a, **k): return run(sys.executable, "-B", scripts / name, *a, **k)
def write(path, text): path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(text.encode("utf-8"))

# id: wave, waits for, file, what it is, what must hold, the given test.
TASKS = {
    "T001": (1, [], "duration", "Export parseDuration(text). It turns text such as `1h 30m` into minutes.",
             ["`2h` is 120, `45m` is 45 and `1h 30m` is 90; spaces between the parts are optional.", "Empty text, an unknown unit, a repeated unit or a negative number throws a RangeError."],
             "assert.equal(m.parseDuration('2h'), 120); assert.equal(m.parseDuration('45m'), 45); assert.equal(m.parseDuration('1h 30m'), 90); assert.equal(m.parseDuration('1h30m'), 90);\n  for (const bad of ['', '3x', '1h 2h', '-1h']) assert.throws(() => m.parseDuration(bad), RangeError);"),
    "T002": (1, [], "csv", "Export parseLine(line). It splits one CSV line into its fields.",
             ["Fields are split at commas, and an empty field is an empty string.", "A field in double quotes may hold commas, and two double quotes inside it mean one.", "A quote that is never closed throws a SyntaxError."],
             "assert.deepEqual(m.parseLine('a,,b'), ['a', '', 'b']); assert.deepEqual(m.parseLine('\"a,b\",\"c\"\"d\"'), ['a,b', 'c\"d']);\n  assert.throws(() => m.parseLine('\"a'), SyntaxError);"),
    "T003": (2, ["T001"], "total", "Export totalMinutes(entries). It adds the `time` of all entries, read with parseDuration from src/duration.mjs.",
             ["The sum of no entries is 0.", "An entry that cannot be read throws a RangeError whose message holds the entry's number, counted from 1."],
             "assert.equal(m.totalMinutes([]), 0); assert.equal(m.totalMinutes([{ time: '1h' }, { time: '30m' }]), 90);\n  assert.throws(() => m.totalMinutes([{ time: '1h' }, { time: 'x' }]), (e) => e instanceof RangeError && /2/.test(e.message));"),
    "T004": (2, ["T002"], "table", "Export readTable(text). It reads CSV text with a header line into objects, with parseLine from src/csv.mjs.",
             ["Lines end with LF or CRLF, and a last empty line is ignored.", "A line with another number of fields than the header throws a SyntaxError that names the line's number, where the header is line 1."],
             "assert.deepEqual(m.readTable('a,b\\r\\n1,2\\n'), [{ a: '1', b: '2' }]); assert.deepEqual(m.readTable('a\\n'), []);\n  assert.throws(() => m.readTable('a,b\\n1,2\\n3\\n'), (e) => e instanceof SyntaxError && /3/.test(e.message));"),
}
repo = work / "repo"; repo.mkdir()
run("git", "init", "-q", "--bare", "-b", "main", work / "origin.git")
run("git", "init", "-q", "-b", "main"); run("git", "remote", "add", "origin", work / "origin.git")
write(repo / "README.md", "# Small time helpers\n\nPlain JavaScript modules in src, tests in test, no dependencies.\n")
for _, (_, _, name, _, _, test) in TASKS.items():
    write(repo / f"test/{name}.mjs", f"import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport * as m from '../src/{name}.mjs';\n\ntest('{name}', () => {{\n  {test}\n}});\n")
run("git", "add", "-A"); run("git", "commit", "-qm", "base"); run("git", "push", "-q", "-u", "origin", "main")
run("git", "remote", "set-head", "origin", "--auto"); run("git", "checkout", "-q", "-b", "gsd-path/M001")
project = repo / ".project"
write(project / "STATE.md", "---\npipeline: gsd-path/v2\nproject: helpers\nmilestone: m1\nphase: plan\nstatus: active\nbranch: gsd-path/M001\narchive: null\nintegration_default: direct\nintegration: direct\nintegration_source: default\ndefault_branch: main\n---\n\n# Project State\n\n## Log\n\n- 2026-12-27 — plan — planning started\n")
for name in ("intent/INTENT.md", "research/SYNTHESIS.md", "research/RESEARCH.md"):
    write(project / name, (here / "fixture" / pathlib.Path(name).name).read_text(encoding="utf-8").replace("src/t001.txt", "src/duration.mjs"))
plan = "# Plan — helpers\n\nProject verify: `node --test test/`\n\n## Config\n\n- max_review_cycles: 3\n- wave_budget: none\n- review_panel: off\n- finding_skeptics: off\n\n"
for wave in (1, 2):
    plan += f"## Wave {wave} — w{wave}\n\nGoal: helpers\nReview depth: full\n\n"
for id, (wave, deps, name, what, holds, _) in TASKS.items():
    criteria = "\n".join(f"{n}. {line}" for n, line in enumerate(holds, 1))
    write(project / f"tasks/{id}-{name}.md", f"---\nid: {id}\ntitle: Write {name}\nwave: {wave}\ndeps: [{', '.join(deps)}]\nstatus: pending\nagent: null\nbase: null\nworktree: null\ntask_branch: null\nfiles:\n  - src/{name}.mjs\n---\n\n"
          f"# {id} — Write {name}\n\n## Context\n\n{what}\n\n## Approach\n\n- Write src/{name}.mjs.\n\n## Interface contract\n\n- None\n\n## Intent coverage\n\n- {'SC1' if id == 'T001' else 'None'}\n\n"
          f"## Acceptance criteria\n\n{criteria}\n\n## Verify\n\n```bash\nset -e\ntest -f src/{name}.mjs\nnode --test test/{name}.mjs\n```\n\nHeavy: no\n\n## Log\n\n- 2026-12-27 — created by planner\n")
plan += "## Intent coverage\n\n| Criterion | Task | Acceptance |\n|-----------|------|------------|\n| SC1 | T001 | AC1 |\n\n## Dependency notes\n\n- T003 needs T001: it calls parseDuration.\n- T004 needs T002: it calls parseLine.\n"
write(project / "plan/PLAN.md", plan)
head = run("git", "rev-parse", "HEAD").stdout.strip()
run(sys.executable, "-B", package / "skills/gsd-path/scripts/workflow_run.py", "approve-plan", "--repo", repo, "--kind", "plan", "--expected-head", head)

child = f'"{node}" --no-warnings --experimental-strip-types "{work / "block/block.mts"}"'
begun = time.time()
def say(text): print(f"{time.time() - begun:5.0f} s  {text}", flush=True)
def round_(wave, wait):
    done = helper("dispatch_driver.py", "round", "--repo", repo, "--wave", wave, "--child-command", child, "--capacity", 2, "--wait", wait, "--max-attempts", 3, check=False)
    r = json.loads(done.stdout) if done.stdout.strip() else sys.exit(done.stderr)
    say(f"wave {wave}: {r['status']}, landed {[x['task'] for x in r['landed']]}, blocked {[(b.get('task_id'), b.get('reason')) for b in r['blocked']]}")
    return r
def events(): return [json.loads(l) for l in (work / "log.jsonl").read_text(encoding="utf-8").splitlines()] if (work / "log.jsonl").exists() else []
def until(id, *names, limit=1500):
    end = time.time() + limit
    while time.time() < end:
        found = [e for e in events() if e["id"] == id and (e["event"] in names or e["event"].startswith("end-"))]
        if found: return found[-1]["event"]
        time.sleep(1)
    sys.exit(f"{id} never came to {names}")

if round_(1, 1500)["status"] != "done": sys.exit("wave 1 did not land")
round_(2, 2)
if until("T003", "waits-to-be-stopped") == "waits-to-be-stopped":
    state = json.loads(next((repo / ".git/gsd-path/dispatch").glob("*/T003/attempt-1/state.json")).read_text(encoding="utf-8"))
    until("T004", "paused")
    if os.name == "nt": subprocess.run(["taskkill", "/T", "/F", "/PID", str(state["pid"])], capture_output=True)
    else:
        tree = [state["pid"]]
        for pid in tree: tree += [int(p) for p in subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, text=True).stdout.split()]
        for pid in tree: subprocess.run(["kill", "-9", str(pid)], capture_output=True)
    say("T003 stopped on purpose"); time.sleep(1)
    round_(2, 5)
    helper("isolation.py", "deactivate-task", "--repo", state["worktree"], "--task-id", "T003", "--task-branch", state["task_branch"])
    helper("isolation.py", "retire", "--repo", repo, "--worktree", state["worktree"], "--branch", state["task_branch"], "--force")
    say("T003 cleaned up")
if any(e["event"] == "paused" for e in events()):
    helper("dispatch_driver.py", "answer", "--repo", repo, "--task-id", "T004", "--answer", "the limit has passed, go on")
    say("T004 told to go on")
def pids():
    """Every attempt's process id, and what runs under it now."""
    for file in sorted((repo / ".git/gsd-path/dispatch").glob("*/T*/attempt-*/state.json")):
        s = json.loads(file.read_text(encoding="utf-8"))
        now = subprocess.run(["tasklist", "/FI", f"PID eq {s.get('pid')}", "/FO", "CSV", "/NH"], capture_output=True, text=True).stdout.strip() if os.name == "nt" else ""
        say(f"  {file.parent.parent.name} {file.parent.name} pid {s.get('pid')} finished {s.get('finished_at')} now {now}")
for _ in range(60):
    r = round_(2, 1500)
    if any("previous child is active" in str(b.get("reason")) for b in r["blocked"]): pids(); time.sleep(5)
    elif r["status"] != "in-flight": break
tests = run(node, "--test", *[f"test/{t[2]}.mjs" for t in TASKS.values()], check=False)
landed = run("git", "log", "--format=%s").stdout
say(f"all four tests together: {'pass' if tests.returncode == 0 else 'FAIL'}")
print("\n".join(json.dumps({k: (round(v - begun, 1) if k == "at" else v) for k, v in e.items()}) for e in events()))
print(landed)
print(f"model cost if it were billed: {sum(e.get('cost') or 0 for e in events()):.2f} USD")
