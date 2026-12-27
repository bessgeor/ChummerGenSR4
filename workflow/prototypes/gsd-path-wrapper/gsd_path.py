"""Prototype, not for merging: starts GSD Path 1.7.1's build driver with two of its rules replaced.

gsd_path.py <unpacked package> <arguments of dispatch_driver.py>

No file of GSD Path is changed. The two rules are functions that the driver calls in its own
process, so they are wrapped after the import, and again when the driver loads a project's copy:

1. ready: tasks that share a file with the same earlier task no longer wait for each other.
2. regression_verifies: the checks of earlier tasks are noted instead of run at each landing.

In their place, all noted checks and the checks of the wave's own tasks run once on the combined
result when the wave is done. Until they passed, a review cannot pass the wave, and a later wave and
`complete` are refused. Only the fix tasks that GSD Path makes from a blocked review may run.
"""
import contextlib, functools, hashlib, io, json, pathlib, shutil, subprocess, sys, tempfile

VERSION = "1.7.1"
EXPECTED = {
    "_common.py": "82429845fdb742dcdef925f968590cf9bb3bca0cbb84ad8e876ba6974a2ab2fd",
    "build_state.py": "8da4f69d120446c7016adecfc44840bfa22886f04713e7884a6d78292d18085c",
    "dispatch_driver.py": "6f4b9143d77fc9dd6b2b1a96f29d8264f1c73595ee860656571ca3cc48540a9c",
}


def refuse(reason):
    print(json.dumps({"status": "refused", "reason": reason}))
    raise SystemExit(3)


def check_files(folder, names):
    for name in names:
        found = hashlib.sha256((folder / name).read_bytes()).hexdigest()
        if found != EXPECTED[name]:
            refuse(f"{folder / name} is not the file of GSD Path {VERSION} that the wrapper was made for")


package = pathlib.Path(sys.argv[1]).resolve()
if json.loads((package / "package.json").read_text(encoding="utf-8"))["version"] != VERSION:
    refuse(f"the package is not GSD Path {VERSION}")
scripts = package / "skills/gsd-path-build/scripts"
check_files(scripts, EXPECTED)
sys.path.insert(0, str(scripts))
import dispatch_driver as driver  # noqa: E402


class Notes:
    """What was skipped and which waves passed, beside the driver's own records of the milestone."""

    def __init__(self, repo):
        self.repo = pathlib.Path(repo).resolve()
        self.path = driver.records_root(self.repo).parent.parent / "harness" / driver.records_root(self.repo).name / "checks.json"

    def read(self):
        return json.loads(self.path.read_text(encoding="utf-8")) if self.path.is_file() else {"skipped": {}, "waves": {}}

    def write(self, value):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        driver._common.atomic_write(self.path, json.dumps(value, indent=2, sort_keys=True) + "\n")


def tasks(repo):
    return [driver.build_state._parse_task(p, p.relative_to(repo).as_posix()) for p in sorted((repo / ".project/tasks").glob("*.md"))]


def decorate():
    """Wraps the two rules in the modules the driver uses now."""
    state = driver.build_state
    check_files(pathlib.Path(state.__file__).resolve().parent, ["build_state.py", "_common.py"])
    ready, sources, verifies = state.ready, state._regression_sources, state.regression_verifies

    @functools.wraps(ready)
    def ready_side_by_side(*args, **kwargs):
        # Only the waiting that a plan's `supersedes` asks for is left.
        state._regression_sources = lambda all_tasks, task: [s for s in sources(all_tasks, task) if s[1] or s[2]]
        try:
            return ready(*args, **kwargs)
        finally:
            state._regression_sources = sources

    @functools.wraps(verifies)
    def note_verifies(repo, task_id, own, *args, **kwargs):
        notes = Notes(repo)
        value = notes.read()
        for item in verifies(repo, task_id, own, *args, **kwargs):
            value["skipped"].setdefault(item["command"], sorted(item["tasks"]))
        notes.write(value)
        return []

    state.ready, state.regression_verifies = ready_side_by_side, note_verifies


reload_pinned = driver._reload_pinned_modules


@functools.wraps(reload_pinned)
def reload_and_decorate(*args, **kwargs):
    reload_pinned(*args, **kwargs)
    decorate()


driver._reload_pinned_modules = reload_and_decorate
decorate()


def check_wave(notes, wave):
    """Runs the noted checks and those of the wave's tasks on the combined result, in a folder of its own."""
    value = notes.read()
    head = driver.isolation.git_output(notes.repo, "rev-parse", "HEAD")
    known = value["waves"].get(str(wave))
    if known and known["head"] == head:
        return known
    commands = {command: list(names) for command, names in value["skipped"].items()}
    for task in tasks(notes.repo):
        if task.wave == wave and task.status == "done" and task.verify:
            commands.setdefault(task.verify, []).append(task.task_id)
    parent = pathlib.Path(tempfile.mkdtemp(prefix="gp-"))
    tree = parent / "w"
    git = lambda *a: subprocess.run(["git", "-C", str(notes.repo), *a], check=True, capture_output=True)
    git("worktree", "add", "--detach", str(tree), head)
    try:
        failed = [{"tasks": names, "exit_code": run["exit_code"], "output": (run["stdout"] + run["stderr"])[-2000:]}
                  for command, names in commands.items() for run in [driver.run_verify(command, tree)] if run["exit_code"]]
    finally:
        git("worktree", "remove", "--force", str(tree))
        shutil.rmtree(parent, ignore_errors=True)
    result = {"head": head, "status": "fail" if failed else "pass", "checks": len(commands), "failed": failed}
    value["waves"][str(wave)] = result
    if not failed:
        value["skipped"] = {}
    notes.write(value)
    return result


def is_repaired(notes, wave):
    """Whether a review blocked the wave and GSD Path's own fix tasks for it are not done yet."""
    try:
        return driver.build_state.ready(str(notes.repo)).get("repair_for_wave") == wave
    except driver.STOP_ERRORS:
        return False


def main():
    arguments = sys.argv[2:]
    action = arguments[0]
    option = lambda name: arguments[arguments.index(name) + 1] if name in arguments else None
    sys.argv = [str(scripts / "dispatch_driver.py"), *arguments]
    if action not in ("round", "review", "complete"):
        return driver.main()
    notes = Notes(option("--repo"))
    wave = int(option("--wave")) if option("--wave") else None
    done = {}
    for task in tasks(notes.repo):
        done[task.wave] = done.get(task.wave, True) and task.status == "done"
    for earlier in sorted(w for w, is_done in done.items() if is_done and (wave is None or w < wave)):
        known = notes.read()["waves"].get(str(earlier))
        if (known and known["status"] == "pass") or (action != "complete" and known and is_repaired(notes, earlier)):
            continue
        result = check_wave(notes, earlier)
        if result["status"] != "pass":
            print(json.dumps({"status": "blocked", "reason": f"the checks of wave {earlier} fail on its combined result", "combined": result}))
            return 1
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        code = driver.main()
    receipt = json.loads(said.getvalue())
    if action == "round" and receipt["status"] == "done":
        receipt["combined"] = check_wave(notes, wave)
        if receipt["combined"]["status"] != "pass":
            receipt.update(status="blocked", reason=f"the checks of wave {wave} fail on its combined result")
            code = 1
    if action == "review" and receipt["status"] == "pass":
        receipt["combined"] = check_wave(notes, wave)
        if receipt["combined"]["status"] != "pass":
            receipt.update(status="blocked", reason=f"the review passed wave {wave}, but its checks fail on the combined result")
            code = 1
    print(json.dumps(receipt, sort_keys=True, default=str))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
