"""브라우저 없이 읽은 결과(read.ts)가 지금 프로그램과 같은지 맞춰 본다. agent 폴더에서: python supabase/compare.py [장소...]"""
import json
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
sys.stdout.reconfigure(encoding="utf-8")
from watcher import sites  # noqa: E402
from watcher.__main__ import months_between  # noqa: E402

today = date.today()
last = (today + timedelta(days=40)).isoformat()
bad = 0
with sites.browser_page() as page:
    for vid in sys.argv[1:] or sites.VENUES:
        new = json.loads(subprocess.run(["node", "print.ts", vid], cwd=HERE / "functions/kids-watch", capture_output=True, check=True).stdout)
        old = {}
        for r in sites.read(page, sites.VENUES[vid], lambda d: today.isoformat() < d.date <= last, months_between(today, last)):
            old.update({(d.date, None): (d.status, d.remaining) for d in r["days"] if today.isoformat() < d.date <= last})
            old.update({(s.date, s.term): (s.status, s.remaining, s.start, s.end) for s in r["slots"]})
        got = {(r["date"], r["term"]): (r["status"], r["remaining"]) + ((r["start"], r["end"]) if r["term"] else ()) for r in new["rows"]}
        diff = [(k, old.get(k), got.get(k)) for k in sorted(old.keys() | got.keys(), key=str) if old.get(k) != got.get(k)]
        bad += bool(diff)
        print(f"{vid}: 지금 {len(old)}줄, 새 방식 {len(got)}줄, 다른 줄 {len(diff)}개, {new['seconds']:.0f}초", diff[:5], flush=True)
sys.exit(bool(bad))
