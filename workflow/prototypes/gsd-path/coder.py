"""Stand-in coder: waits, appends to the task's files and to its log, and reports."""
import os, pathlib, re, sys, time
brief = sys.stdin.buffer.read().decode("utf-8")
id = re.search(r"coder for GSD Path task (\w+)", brief)[1]
task = pathlib.Path(re.search(r"^Task file: (.*?)\r?$", brief, re.M)[1])
time.sleep(9999 if os.environ.get("HANG") == id else float(os.environ["CODE_S"]))
text = task.read_bytes().decode("utf-8")
for name in re.findall(r"^  - (\S+)", text.split("\n---")[0], re.M):
    path = pathlib.Path(name); path.parent.mkdir(exist_ok=True)
    with open(path, "ab") as f: f.write(f"{id}\n".encode())
with open(task, "ab") as f: f.write("- 2026-12-27 — coder: done\n".encode("utf-8"))
print(f"RESULT: {id} ready")
