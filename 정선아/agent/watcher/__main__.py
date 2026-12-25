"""실행: python -m watcher check | watch | log | library | keys"""
import argparse
import csv
import json
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path

from . import core, keys, libraries, sites, web

HERE = Path(__file__).parent
INTERVAL = 30 * 60
MAX_FAILURES = 3


def months_between(today, date_to):
    """오늘이 속한 달부터 date_to가 속한 달까지. 빛고을 달력이 이번 달에서 시작하기 때문이다."""
    y, m, out = today.year, today.month, []
    while f"{y}-{m:02d}" <= date_to[:7] and len(out) < 3:
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def load_config(path):
    cfg = json.loads(path.read_text(encoding="utf-8"))
    missing = {"birth_years", "people", "date_from", "date_to", "weekdays", "time_from", "time_to", "venues"} - set(cfg)
    if missing:
        raise SystemExit(f"설정에 빠진 항목: {', '.join(sorted(missing))}")
    unknown = set(cfg["venues"]) - set(sites.VENUES)
    if unknown:
        raise SystemExit(f"모르는 장소: {', '.join(sorted(unknown))}")
    return cfg


def check(cfg, state_path, today=None):
    """한 번 조회한다. (알림 글 또는 None, 장소별 상태 줄, 실패한 장소 수)"""
    today = today or date.today()
    saved = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    # 가족 조건이 바뀌면 이전 기록과 비교하는 의미가 없다.
    state = saved["venues"] if saved.get("config") == cfg else {}
    wanted = lambda d: core.wanted_date(cfg, d, today)
    months = months_between(today, cfg["date_to"])
    found, lines, failed = [], [], 0

    with sites.browser_page() as page:
        for vid in cfg["venues"]:
            v = sites.VENUES[vid]
            ok, why = core.eligible(v, cfg)
            if not ok:
                lines.append(f"- {v['name']}: 건너뜀 ({why})")
                continue
            try:
                results = (sites.read_city(page, wanted, months) if v["kind"] == "city"
                           else sites.read_safety(page, v["category"], wanted, months))
            except sites.SiteError as e:
                failed += 1  # 이전 기록을 그대로 둔다
                lines.append(f"- {v['name']}: 조회 실패 ({e})")
                continue
            now, by_key = {}, {}
            for r in results:
                ok, why = core.eligible(v, cfg, r["births"])
                if not ok:
                    break
                now.update({d: [] for d in r["seen"]})
                for s in r["slots"]:
                    if core.fits(cfg, s):
                        now[s.date].append(s.key)
                        by_key[s.key] = (s, r)
            if not ok:
                lines.append(f"- {v['name']}: 건너뜀 ({why})")
                continue
            skipped = [d for r in results for d in r["skipped"]]
            events, state[vid] = core.compare(state.get(vid), now, skipped)
            for kind, key in events:
                s, r = by_key[key]
                found.append({"venue_id": vid, "venue": v, "slot": s, "kind": kind,
                              "url": r["url"], "deadline": r["deadline"]})
            lines.append(f"- {v['name']}: 원하는 날 {len(now)}일 확인, 조건에 맞는 자리 {len(by_key)}개"
                         + (f" (날짜가 많아 {len(skipped)}일은 못 봄. 기간이나 요일을 줄여 주세요)" if skipped else ""))

    state_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = state_path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"config": cfg, "venues": state}, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(state_path)
    alert = core.brief(core.pick(found, cfg["venues"]), cfg) if found else None
    return alert, lines, failed


def snapshot(csv_path, days_ahead=40, today=None):
    """가족 조건과 상관없이 모든 날짜의 상태를 CSV에 덧붙인다. (상태 줄, 실패한 장소 수)

    회차가 빈 줄은 그날 전체, 회차가 있는 줄은 주말 회차다. 평일 회차는 요청을 줄이려고 열지 않는다.
    """
    today = today or date.today()
    first, last = today.isoformat(), (today + timedelta(days=days_ahead)).isoformat()
    weekend = lambda d: first < d <= last and date.fromisoformat(d).weekday() >= 5
    months = months_between(today, last)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    rows, lines, failed = [], [], 0
    with sites.browser_page() as page:
        for vid, v in sites.VENUES.items():
            try:
                results = (sites.read_city(page, weekend, months) if v["kind"] == "city"
                           else sites.read_safety(page, v["category"], weekend, months))
            except sites.SiteError as e:
                failed += 1
                lines.append(f"{stamp} {vid} 조회 실패: {e}")
                continue
            days = {d.date: d for r in results for d in r["days"] if first < d.date <= last}
            slots = [s for r in results for s in r["slots"]]
            rows += [[stamp, vid, d.date, "", "", "", d.status, d.remaining] for d in days.values()]
            rows += [[stamp, vid, s.date, s.term, s.start, s.end, s.status, s.remaining] for s in slots]
            lines.append(f"{stamp} {vid} 날짜 {len(days)}개, 주말 회차 {len(slots)}개")
    append_csv(csv_path, ["조회시각", "장소", "날짜", "회차", "시작", "끝", "상태", "남은자리"], rows)
    return lines, failed


def library(data):
    """도서관 세 목록을 한 번씩 읽어 CSV에 쌓고 새로 생긴 일만 돌려준다. (알림 줄, 상태 줄, 실패 수)"""
    path = data / "libraries.json"
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    alerts, lines, rows, failed = [], [], [], 0
    for name in libraries.SOURCES:
        try:
            programs = libraries.read(name)
        except web.FetchError as e:
            failed += 1  # 이전 기록을 그대로 둔다
            lines.append(f"{stamp} {name} 조회 실패: {e}")
            continue
        events, saved[name] = libraries.compare(saved.get(name), programs)
        kids = [p for p in programs if libraries.is_open_child(p)]
        lines.append(f"{stamp} {name} 프로그램 {len(programs)}개, 신청 전이거나 신청 중인 어린이 프로그램 {len(kids)}개")
        rows += [[stamp, p.id, p.library, p.title, p.target, p.when, p.apply, p.status,
                  "" if p.remaining is None else p.remaining, "" if p.waiting_left is None else p.waiting_left] for p in kids]
        for kind, p in events:
            left = "남은 자리 미확인" if p.remaining is None else f"{p.remaining}자리 남음"
            alerts.append(f"[{kind}] {p.library} {p.title} / {p.target} / {p.when} / {p.status}, {left} / {p.url}")
    data.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)
    append_csv(data / "programs.csv", ["조회시각", "번호", "도서관", "제목", "대상", "일정", "접수기간", "상태", "남은자리", "남은대기"], rows)
    return alerts, lines, failed


def append_csv(path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with path.open("a", encoding="utf-8-sig" if new else "utf-8", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(header)
        w.writerows(rows)


def log(csv_path, until):
    failures = {"체험관": 0, "도서관": 0}
    while date.today().isoformat() <= until:
        # 한쪽 사이트가 막혀도 다른 쪽 기록은 이어 간다. 3번 연속 실패한 쪽만 멈춘다.
        for name, run in (("체험관", lambda: snapshot(csv_path)), ("도서관", lambda: library(csv_path.parent))):
            if failures[name] >= MAX_FAILURES:
                continue
            *texts, failed = run()  # 도서관은 새 소식과 상태 줄, 체험관은 상태 줄만
            print("\n".join(line for t in texts for line in t), flush=True)
            failures[name] = failures[name] + 1 if failed else 0
            if failures[name] == MAX_FAILURES:
                print(f"{name} 조회가 3번 연속 실패해 멈춥니다. 막혔거나 화면이 바뀌었는지 확인해 주세요.", flush=True)
        if min(failures.values()) >= MAX_FAILURES:
            return 1
        time.sleep(INTERVAL)
    return 0


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="watcher")
    ap.add_argument("command", choices=["check", "watch", "log", "library", "keys"])
    ap.add_argument("--config", type=Path, default=HERE / "config.json")
    ap.add_argument("--data", type=Path, default=HERE / "data")
    ap.add_argument("--until", default="2027-01-05", help="log를 끝낼 날짜")
    args = ap.parse_args()
    if args.command == "keys":
        return keys.check()
    if args.command == "library":
        alerts, lines, failed = library(args.data)
        print("\n".join([*lines, "", *(alerts or ["새로 알릴 프로그램이 없습니다."])]))
        return 1 if failed else 0
    if args.command == "log":
        return log(args.data / "slots.csv", args.until)
    if not args.config.exists():
        raise SystemExit("config.example.json을 config.json으로 복사한 뒤 가족 조건을 적어 주세요.")
    cfg = load_config(args.config)

    failures = 0
    while True:
        alert, lines, failed = check(cfg, args.data / "state.json")
        stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
        text = "\n".join([f"## {stamp}", *lines, "", alert or "새로 알릴 자리가 없습니다.", ""])
        print(text, flush=True)
        with (args.data / "history.md").open("a", encoding="utf-8") as f:
            f.write(text + "\n")
        if args.command == "check":
            return 1 if failed else 0
        failures = failures + 1 if failed else 0
        if failures == MAX_FAILURES:
            print("3번 연속 조회에 실패해 멈춥니다. 사이트가 막혔거나 화면이 바뀌었는지 확인해 주세요.")
            return 1
        time.sleep(INTERVAL)


if __name__ == "__main__":
    sys.exit(main())
