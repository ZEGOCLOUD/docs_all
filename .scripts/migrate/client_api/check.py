"""Compare the migration with the base commit and a post-migration dry run."""

import argparse
import csv
import json
import subprocess
from collections import defaultdict
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("before", type=Path)
parser.add_argument("after", type=Path)
parser.add_argument("cache", type=Path)
parser.add_argument("--base", default="HEAD")
args = parser.parse_args()


def read(folder):
    with (folder / "mapping.csv").open(encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


rows = read(args.before)
remaining = read(args.after)


def unmodified(items):
    return [
        (r["file"], r["line"], r["old"], r["status"]) for r in items if not r["new"]
    ]


if any(r["new"] for r in remaining) or unmodified(rows) != unmodified(remaining):
    raise SystemExit("Unexpected residual links or second pass changes")
edits = defaultdict(list)
for row in rows:
    if row["new"]:
        edits[row["file"]].append(row)
for name, changes in edits.items():
    original = subprocess.check_output(["git", "show", args.base + ":" + name]).decode()
    for change in reversed(changes):
        pos = int(change["offset"])
        old = change["old"]
        if not original.startswith(old, pos):
            raise SystemExit("Base differs: " + name)
        original = original[:pos] + change["new"] + original[pos + len(old) :]
    if Path(name).read_bytes() != original.encode():
        raise SystemExit("Unexpected edit: " + name)
print(len(edits), "files match plan; second pass has no edits")
data = json.loads(args.cache.read_text())
urls = sorted({r["new"] for r in rows if r["new"].startswith("https://")})
with (args.before / "verified.csv").open("w", encoding="utf-8-sig", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["URL", "HTTP", "anchor_count"])
    for url in urls:
        page, _, anchor = url.partition("#")
        response = data[page]
        count = response["ids"].get(anchor, 0) if anchor else ""
        if response["status"] != "200" or count == 0:
            raise SystemExit("Unverified target: " + url)
        writer.writerow([url, response["status"], count])
print(len(urls), "targets verified")
