"""Fetch each public target once. Save response status and rendered ID counts."""

import argparse
import collections
import csv
import json
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("mapping", type=Path)
parser.add_argument("cache", type=Path)
args = parser.parse_args()
data = json.loads(args.cache.read_text()) if args.cache.exists() else {}
with args.mapping.open(encoding="utf-8-sig") as fp:
    urls = sorted(
        {row["new"] for row in csv.DictReader(fp) if row["new"].startswith("https://")}
    )
for page in sorted({u.partition("#")[0] for u in urls}):
    parts = urlsplit(page)
    if parts.netloc not in {"www.zegocloud.com", "doc-zh.zego.im"} or not re.fullmatch(
        r"/[\w./-]+", parts.path
    ):
        raise ValueError(page)
    if data.get(page, {}).get("status") == "200":
        continue
    result = subprocess.run(
        [
            "curl",
            "-sS",
            "--compressed",
            "--max-time",
            "30",
            "--retry",
            "1",
            "-w",
            "\n%{http_code}",
            page,
        ],
        check=False,
        stdout=subprocess.PIPE,
    )
    content, _, status = result.stdout.decode(errors="replace").rpartition("\n")
    ids = collections.Counter(re.findall(r'\sid="([^"]+)"', content))
    ids.update(re.findall(r'<a\s+[^>]*?\bname="([^"]+)"', content))
    data[page] = {"status": status if not result.returncode else "error", "ids": ids}
    print(status, len(ids), page, flush=True)
    args.cache.write_text(json.dumps(data))
    time.sleep(0.15)
errors = []
for u in urls:
    page, _, anchor = u.partition("#")
    if data[page]["status"] != "200" or (anchor and not data[page]["ids"].get(anchor)):
        errors.append(u)
print(len(urls), "unique URLs,", len(errors), "failed")
for u in errors:
    print(u)
raise SystemExit(bool(errors))
