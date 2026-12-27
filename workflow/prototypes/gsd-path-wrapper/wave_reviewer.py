"""Stand-in reviewer: writes the wave's review file that says pass."""
import os, pathlib, re, subprocess, sys
brief = sys.stdin.buffer.read().decode("utf-8")
line = lambda pattern: re.search(pattern + r"(.*?)\r?$", brief, re.M)[1]
wave, cycle = re.search(r"wave (\d+), cycle (\d+)", brief).groups()
here = pathlib.Path(__file__).resolve().parent
subprocess.run([sys.executable, here / "wave_review.py", line("^Repository root, read-only: "), wave, "full", line("^Write exactly this output file: "), cycle], check=True)
print("Wave verdict: " + ("blocked" if os.environ.get("BLOCK") and cycle == "1" else "pass"))
