"""Prototype, not for merging: times GSD Path 1.7.1's build with and without the wrapper.

bench.py <package folder> <case> <work folder>, with stand-in coders of 10 s.
  shared          the unchanged driver: four tasks that each change a file of the same earlier task
  wrapped         the same through the wrapper, up to `complete`
  wrapped-pinned  the same in a project that has GSD Path installed, so the driver loads its copy
  clash           two changes that pass alone and break the earlier task's check together
  refusal         the wrapper with another version and with a changed file
"""
import json, os, pathlib, shutil, subprocess, sys, time

here = pathlib.Path(__file__).resolve().parent
package, case, work = pathlib.Path(sys.argv[1]).resolve(), sys.argv[2], pathlib.Path(sys.argv[3]).resolve()
work.mkdir(parents=True)
home = work / "home"; home.mkdir(); (work / "tmp").mkdir()
env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1",
           GIT_CONFIG_GLOBAL=str(home / ".gitconfig"), BENCH=str(work), CODE_S="3" if case == "clash" else "10", TMP=str(work / "tmp"), TEMP=str(work / "tmp"), TMPDIR=str(work / "tmp"))
(home / ".gitconfig").write_text("[user]\n\tname = trial\n\temail = trial@example.invalid\n[core]\n\tautocrlf = false\n\tlongpaths = true\n[init]\n\tdefaultBranch = main\n")
failures = []
def expect(what, ok): print(f"{case}: {'ok  ' if ok else 'FAIL'} {what}", flush=True); failures.append(what) if not ok else None
def digest(): import hashlib; return hashlib.sha256(b"".join(p.relative_to(package).as_posix().encode() + p.read_bytes() for p in sorted(package.rglob("*")) if p.is_file())).hexdigest()
def run(*a, cwd=None, check=True):
    done = subprocess.run([str(x) for x in a], cwd=cwd, env=env, capture_output=True, encoding="utf-8", errors="replace")
    if check and done.returncode: sys.exit(f"{a}\n{done.stdout[-3000:]}\n{done.stderr[-3000:]}")
    return done

if case == "refusal":
    for name, change in {"another version": lambda p: (p / "package.json").write_text((p / "package.json").read_text(encoding="utf-8").replace('"1.7.1"', '"1.7.2"'), encoding="utf-8"),
                         "a changed file": lambda p: (p / "skills/gsd-path-build/scripts/build_state.py").open("a").write("\n# changed\n")}.items():
        copy = work / name.replace(" ", "-"); shutil.copytree(package, copy); change(copy)
        done = run(sys.executable, "-B", here / "gsd_path.py", copy, "status", "--repo", work, check=False)
        expect(f"refuses {name}", done.returncode == 3 and '"refused"' in done.stdout)
    sys.exit(1 if failures else 0)

before = digest()
names = "ab" if case == "clash" else "abcd"
waves = [[("T001", [f"src/{n}.txt" for n in names], [])],
         [(f"T00{i + 2}", [f"src/{n}.txt", f"src/t{i}.txt"], ["T001"]) for i, n in enumerate(names)]]
repo = work / "repo"; repo.mkdir()
run("git", "init", "-q", "--bare", "-b", "main", work / "origin.git")
run("git", "init", "-q", "-b", "main", cwd=repo); run("git", "remote", "add", "origin", work / "origin.git", cwd=repo)
(repo / "README.md").write_text("bench\n")
if case == "wrapped-pinned": run(shutil.which("node"), package / "scripts/install.mjs", "--project", repo, "--claude", cwd=repo)
run("git", "add", "-A", cwd=repo); run("git", "commit", "-qm", "base", cwd=repo); run("git", "push", "-q", "-u", "origin", "main", cwd=repo)
run("git", "remote", "set-head", "origin", "--auto", cwd=repo); run("git", "checkout", "-q", "-b", "gsd-path/M001", cwd=repo)
project = repo / ".project"
def write(path, text): path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(text.encode("utf-8"))
write(project / "STATE.md", "---\npipeline: gsd-path/v2\nproject: bench\nmilestone: m1\nphase: plan\nstatus: active\nbranch: gsd-path/M001\narchive: null\nintegration_default: direct\nintegration: direct\nintegration_source: default\ndefault_branch: main\n---\n\n# Project State\n\n## Log\n\n- 2026-12-27 — plan — planning started\n")
for name in ("intent/INTENT.md", "research/SYNTHESIS.md", "research/RESEARCH.md"):
    write(project / name, (here / "fixture" / pathlib.Path(name).name).read_text(encoding="utf-8").replace("src/t001.txt", "src/a.txt"))
plan = "# Plan — bench\n\nProject verify: `true`\n\n## Config\n\n- max_review_cycles: 3\n- wave_budget: none\n- review_panel: off\n- finding_skeptics: off\n\n"
for number, wave in enumerate(waves, 1):
    plan += f"## Wave {number} — w{number}\n\nGoal: files\nReview depth: full\n\n"
    for id, files, deps in wave:
        listed = "\n".join("  - " + f for f in files)
        # In `clash` the first task's check allows one more line in its files, and both later tasks add one.
        verify = "test $(cat src/a.txt src/b.txt | wc -l) -le 3" if case == "clash" and id == "T001" else f"grep -q {id} {files[-1]}"
        write(project / f"tasks/{id}-file.md", f"---\nid: {id}\ntitle: Write {id.lower()}\nwave: {number}\ndeps: [{', '.join(deps)}]\nstatus: pending\nagent: null\nbase: null\nworktree: null\ntask_branch: null\nfiles:\n{listed}\n---\n\n# {id} — Write {id.lower()}\n\n## Context\n\nWrite the files.\n\n## Approach\n\n- Append one line to each file.\n\n## Interface contract\n\n- None\n\n## Intent coverage\n\n- {'SC1' if id == 'T001' else 'None'}\n\n## Acceptance criteria\n\n1. The file exists.\n\n## Verify\n\n```bash\nset -e\n{verify}\necho {id} >> \"$BENCH/verifies\"\nsleep {1 if case == 'clash' else 3}\n```\n\nHeavy: no\n\n## Log\n\n- 2026-12-27 — created by planner\n")
plan += "## Intent coverage\n\n| Criterion | Task | Acceptance |\n|-----------|------|------------|\n| SC1 | T001 | AC1 |\n\n## Dependency notes\n\n"
plan += "\n".join(f"- {id} needs {d}: the file it extends is landed." for w in waves for id, _, deps in w for d in deps) + "\n"
write(project / "plan/PLAN.md", plan)
run(sys.executable, "-B", package / "skills/gsd-path/scripts/workflow_run.py", "approve-plan", "--repo", repo, "--kind", "plan", "--expected-head", run("git", "rev-parse", "HEAD", cwd=repo).stdout.strip(), cwd=repo)

start = [sys.executable, "-B", here / "gsd_path.py", package] if case != "shared" else [sys.executable, "-B", package / "skills/gsd-path-build/scripts/dispatch_driver.py"]
def driver(*a):
    began = time.time()
    done = run(*start, *a, cwd=repo, check=False)
    receipt = json.loads(done.stdout) if done.stdout.strip() else sys.exit(done.stderr)
    receipt["seconds"] = round(time.time() - began)
    return receipt
child = lambda name: f'"{sys.executable}" "{here / name}"'
def round_(wave):
    r = driver("round", "--repo", repo, "--wave", wave, "--child-command", child("coder.py"), "--wait", 300, "--max-attempts", 3)
    checks = len((work / "verifies").read_text().split())
    print(f"{case}: wave {wave}: {r['status']}, landed {[x['task'] for x in r['landed']]}, {r['seconds']} s, checks run so far {checks}, combined {(r.get('combined') or {}).get('status')}", flush=True)
    return r
def review(wave, cycle=1): return driver("review", "--repo", repo, "--wave", wave, "--cycle", cycle, "--child-command", child("wave_reviewer.py"), "--wait", 300)

expect("wave 1 is done", round_(1)["status"] == "done")
if case == "clash":
    expect("wave 1 is reviewed", review(1)["status"] == "pass")
    second = round_(2)
    expect("both changes landed", len(second["landed"]) == 2)
    expect("the check of the combined result names the first task", second["status"] == "blocked" and second["combined"]["failed"][0]["tasks"] == ["T001"])
    expect("complete is refused", driver("complete", "--repo", repo)["status"] == "blocked")
    # GSD Path's own way to repair: a blocked review, its fix task in a new wave, and the next review.
    env["BLOCK"] = "T003"
    expect("a review blocks wave 2", review(2)["status"] == "blocked")
    env["BLOCK"] = ""
    fixes = driver("fix-tasks", "--repo", repo, "--wave", 2, "--cycle", 1)
    expect("GSD Path writes a fix task", fixes["status"] == "created")
    if fixes["status"] != "created": print(json.dumps(fixes)[:1500])
    third = round_(3)
    expect("the fix lands and the checks pass", third["status"] == "done")
    if third["status"] != "done": print(json.dumps({k: v for k, v in third.items() if k != "steps"})[:1500])
    for wave, cycle in ((2, 2),):
        again = review(wave, cycle)
        expect(f"wave {wave} is reviewed", again["status"] == "pass")
        if again["status"] != "pass": print(json.dumps({k: v for k, v in again.items() if k != "steps"})[:1500])
    finished = driver("complete", "--repo", repo)
    expect("the goal is complete", finished["status"] == "done")
    if finished["status"] != "done": print(json.dumps(finished)[:1500])
else:
    expect("wave 1 is reviewed", review(1)["status"] == "pass")
    expect("wave 2 is done", round_(2)["status"] == "done")
    expect("wave 2 is reviewed", review(2)["status"] == "pass")
    finished = driver("complete", "--repo", repo)
    expect("the goal is complete", finished["status"] == "done")
    if finished["status"] != "done": print(json.dumps(finished)[:1500])
expect("no file of the package changed", digest() == before)
expect("no worktree is left", len(run("git", "worktree", "list", cwd=repo).stdout.strip().splitlines()) == 1)
sys.exit(1 if failures else 0)
