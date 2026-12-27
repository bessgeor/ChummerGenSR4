"""Prototype, not for merging: times GSD Path 1.7.1's build driver with stand-in coders.

bench.py <package folder> <case> <work folder>. Cases: independent, shared, shared-patched, stopped.
"""
import json, os, pathlib, re, shutil, subprocess, sys, time

here = pathlib.Path(__file__).resolve().parent
package, case, work = pathlib.Path(sys.argv[1]).resolve(), sys.argv[2], pathlib.Path(sys.argv[3]).resolve()
work.mkdir(parents=True)
home = work / "home"; home.mkdir()
env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1",
           GIT_CONFIG_GLOBAL=str(home / ".gitconfig"), BENCH=str(work), CODE_S="10")
(home / ".gitconfig").write_text("[user]\n\tname = trial\n\temail = trial@example.invalid\n[core]\n\tautocrlf = false\n\tlongpaths = true\n[init]\n\tdefaultBranch = main\n")

if case == "shared-patched":
    copy = work / "package"; shutil.copytree(package, copy); package = copy
    changes = {"build_state.py": ("        if task in started or not sources[task.task_id] & claimed:\n", "        if True:\n"),
               "dispatch_driver.py": ("    regressions = build_state.regression_verifies(primary, task_id, command)\n", "    regressions = []\n")}
    for name, (old, new) in changes.items():
        for path in package.rglob(name):
            text = path.read_bytes().decode("utf-8"); assert old in text
            path.write_bytes(text.replace(old, new).encode("utf-8"))
skill = package / "skills/gsd-path-build/scripts"

def run(*a, cwd=None, check=True):
    done = subprocess.run([str(x) for x in a], cwd=cwd, env=env, capture_output=True, encoding="utf-8", errors="replace")
    if check and done.returncode: sys.exit(f"{a}\n{done.stdout[-3000:]}\n{done.stderr[-3000:]}")
    return done

def tasks_of(kind):
    if kind == "independent": return [[(f"T00{i}", [f"src/t{i}.txt"], []) for i in range(1, 9)]]
    if kind == "stopped": return [[("T001", ["src/a.txt"], [])], [("T002", ["src/b.txt"], ["T001"]), ("T003", ["src/c.txt"], ["T001"])]]
    names = "abcd"
    return [[("T001", [f"src/{n}.txt" for n in names], [])],
            [(f"T00{i + 2}", [f"src/{n}.txt", f"src/t{i}.txt"], ["T001"]) for i, n in enumerate(names)]]

repo = work / "repo"; repo.mkdir()
run("git", "init", "-q", "--bare", "-b", "main", work / "origin.git")
run("git", "init", "-q", "-b", "main", cwd=repo); run("git", "remote", "add", "origin", work / "origin.git", cwd=repo)
(repo / "README.md").write_text("bench\n")
run(shutil.which("node"), package / "scripts/install.mjs", "--project", repo, "--claude", cwd=repo)
run("git", "add", "-A", cwd=repo); run("git", "commit", "-qm", "base", cwd=repo); run("git", "push", "-q", "-u", "origin", "main", cwd=repo)
run("git", "remote", "set-head", "origin", "--auto", cwd=repo); run("git", "checkout", "-q", "-b", "gsd-path/M001", cwd=repo)
project = repo / ".project"
def write(path, text): path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(text.encode("utf-8"))
write(project / "STATE.md", """---
pipeline: gsd-path/v2
project: bench
milestone: m1
phase: plan
status: active
branch: gsd-path/M001
archive: null
integration_default: direct
integration: direct
integration_source: default
default_branch: main
---

# Project State

## Log

- 2026-12-27 — plan — planning started
""")
for name in ("intent/INTENT.md", "research/SYNTHESIS.md", "research/RESEARCH.md"):
    write(project / name, (here / "fixture" / pathlib.Path(name).name).read_text(encoding="utf-8"))
waves = tasks_of(case)
plan = "# Plan — bench\n\nProject verify: `true`\n\n## Config\n\n- max_review_cycles: 3\n- wave_budget: none\n- review_panel: off\n- finding_skeptics: off\n\n"
for number, wave in enumerate(waves, 1):
    plan += f"## Wave {number} — w{number}\n\nGoal: files\nReview depth: full\n\n"
    for id, files, deps in wave:
        listed = "\n".join("  - " + f for f in files)
        write(project / f"tasks/{id}-file.md", f"""---
id: {id}
title: Write {id.lower()}
wave: {number}
deps: [{', '.join(deps)}]
status: pending
agent: null
base: null
worktree: null
task_branch: null
files:
{listed}
---

# {id} — Write {id.lower()}

## Context

Write the files.

## Approach

- Append one line to each file.

## Interface contract

- None

## Intent coverage

- {'SC1' if id == 'T001' else 'None'}

## Acceptance criteria

1. The file exists.

## Verify

```bash
set -e
grep -q {id} {files[-1]}
echo {id} >> "$BENCH/verifies"
sleep 3
```

Heavy: no

## Log

- 2026-12-27 — created by planner
""")
plan += "## Intent coverage\n\n| Criterion | Task | Acceptance |\n|-----------|------|------------|\n| SC1 | T001 | AC1 |\n\n## Dependency notes\n\n"
plan += "\n".join(f"- {id} needs {d}: the file it extends is landed." for w in waves for id, _, deps in w for d in deps) + "\n"
write(project / "plan/PLAN.md", plan)
head = lambda: run("git", "rev-parse", "HEAD", cwd=repo).stdout.strip()
run(sys.executable, "-B", package / "skills/gsd-path/scripts/workflow_run.py", "approve-plan", "--repo", repo, "--kind", "plan", "--expected-head", head(), cwd=repo)

child = f'"{sys.executable}" "{here / "coder.py"}"'
def round_(wave, wait=300):
    start = time.time()
    done = run(sys.executable, "-B", skill / "dispatch_driver.py", "round", "--repo", repo, "--wave", wave, "--child-command", child, "--wait", wait, "--max-attempts", 3, cwd=repo, check=False)
    r = json.loads(done.stdout) if done.stdout.strip() else sys.exit(done.stderr)
    print(f"{case}: wave {wave}: {r['status']}, landed {[x['task'] for x in r['landed']]}, blocked {[(b.get('task_id'), b.get('reason')) for b in r['blocked']]}, {time.time() - start:.0f} s", flush=True)
    return r
if case != "stopped":
    for number in range(1, len(waves) + 1): round_(number)
    print(f"{case}: checks run {len((work / 'verifies').read_text().split())}")
    sys.exit()
round_(1)
env["HANG"] = "T003"
round_(2, 25)
state = json.loads(next((repo / ".git/gsd-path/dispatch").glob("*/T003/attempt-1/state.json")).read_text(encoding="utf-8"))
if os.name == "nt": subprocess.run(["taskkill", "/T", "/F", "/PID", str(state["pid"])], capture_output=True)
else:
    subprocess.run(["pkill", "-9", "-P", str(state["pid"])]); os.kill(state["pid"], 9)
time.sleep(1); env["HANG"] = ""
round_(2)
isolation = skill / "isolation.py"
run(sys.executable, "-B", isolation, "deactivate-task", "--repo", state["worktree"], "--task-id", "T003", "--task-branch", state["task_branch"], cwd=repo)
run(sys.executable, "-B", isolation, "retire", "--repo", repo, "--worktree", state["worktree"], "--branch", state["task_branch"], "--force", cwd=repo)
round_(2)
