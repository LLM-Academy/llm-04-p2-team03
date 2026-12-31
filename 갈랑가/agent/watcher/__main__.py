"""실행: python -m watcher check | watch | log | library | find | keys | screen"""
import argparse
import csv
import json
import sys
import time
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path

from . import core, culture, finder, house, keys, libraries, outings, score, screen, shows, sites, weather, web

HERE = Path(__file__).parent
INTERVAL = 30 * 60
MAX_FAILURES = 3
REREAD = timedelta(hours=2)
REST = timedelta(hours=3)  # 한 번씩 확인할 때, 연속으로 실패한 곳을 쉬게 하는 시간
FIND_EVERY, FIND_AGAIN = timedelta(hours=24), timedelta(hours=3)  # AI 찾기 간격과, 실패했을 때 다시 해 보는 간격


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
    wanted = lambda d: core.wanted_date(cfg, d.date, today)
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
                results = sites.read(page, v, wanted, months)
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
                    if core.fits(cfg, s, v):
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


def snapshot(csv_path, kinds=("city", "safety", "play", "wood"), days_ahead=40, today=None):
    """가족 조건과 상관없이 모든 날짜의 상태를 CSV에 덧붙인다. (상태 줄, 실패한 장소 수)

    회차가 빈 줄은 그날 전체, 회차가 있는 줄은 회차 하나다. 주말은 매번 회차까지 연다. 평일은 요청을 줄이려고
    그날 남은 자리 합계가 바뀌었거나 회차를 연 지 REREAD가 지났을 때만 연다.
    """
    today = today or date.today()
    first, last = today.isoformat(), (today + timedelta(days=days_ahead)).isoformat()
    known = screen.last_opened(screen.load(csv_path))
    months = months_between(today, last)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    rows, lines, failed = [], [], 0
    with sites.browser_page() as page:
        for vid, v in sites.VENUES.items():
            if v["kind"] not in kinds:
                continue


            def wanted(d):
                if not first < d.date <= last:
                    return False
                if v["kind"] in ("play", "wood") or date.fromisoformat(d.date).weekday() >= 5 or (vid, d.date) not in known:
                    return True
                when, total = known[vid, d.date]
                return total != d.remaining or screen.clock(stamp) - screen.clock(when) >= REREAD

            try:
                results = sites.read(page, v, wanted, months)
            except sites.SiteError as e:
                failed += 1
                lines.append(f"{stamp} {vid} 조회 실패: {e}")
                continue
            days = {d.date: d for r in results for d in r["days"] if first < d.date <= last}
            if v["kind"] == "wood":  # 전에 회차가 열린 것을 본 날이면 지금은 다 찬 것이다
                days = {k: replace(d, status="마감") if d.status == "예약불가" and (vid, k) in known else d for k, d in days.items()}
            slots = [s for r in results for s in r["slots"]]
            rows += [[stamp, vid, d.date, "", "", "", d.status, d.remaining] for d in days.values()]
            rows += [[stamp, vid, s.date, s.term, s.start, s.end, s.status, s.remaining] for s in slots]
            lines.append(f"{stamp} {vid} 날짜 {len(days)}개, 새로 연 회차 {len(slots)}개")
    append_csv(csv_path, ["조회시각", "장소", "날짜", "회차", "시작", "끝", "상태", "남은자리"], rows)
    return lines, failed


def library(data, names=tuple(libraries.SOURCES)):
    """도서관과 과학관 목록을 한 번씩 읽어 CSV에 쌓고 새로 생긴 일만 돌려준다. (알림 줄, 상태 줄, 실패 수)"""
    path = data / "libraries.json"
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    alerts, lines, rows, failed = [], [], [], 0
    for name in names:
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


def find_daily(data, due, now):
    """때가 됐으면 AI가 누리집을 돌아보게 한다. 다음에 할 때를 돌려준다. AI가 안 돼도 기록은 이어 간다."""
    if now < due:
        return due
    try:
        client = finder.client()
        if not client:
            print("GEMINI_API_KEY가 없어 AI 찾기는 건너뜁니다.", flush=True)
            return now + FIND_EVERY
        print("\n".join(house.run(data, client, now)), flush=True)
        lines, failed = finder.run(data, client, now=now)
        print("\n".join(lines), flush=True)
    except Exception as e:  # 오류 글에 키가 섞일 수 있어 종류만 적는다
        print(f"AI 찾기 실패: {type(e).__name__}", flush=True)
        failed = 1
    return now + (FIND_AGAIN if failed else FIND_EVERY)


def sources(csv_path):
    data = csv_path.parent
    return {
        "바로예약": lambda: snapshot(csv_path, ("city", "safety")),
        "키움뜰": lambda: snapshot(csv_path, ("play",)),
        "목재놀이터": lambda: snapshot(csv_path, ("wood",)),
        "도서관": lambda: library(data, ("namgu", "seogu_regular", "seogu_special")),
        "빛누리과학체험관": lambda: library(data, ("gice",)),
        "과학관": lambda: library(data, ("science",)),
    }


def once(csv_path, out, now=None):
    """모든 곳을 한 번만 확인하고 끝낸다. 깃허브 자동 실행처럼 매번 새로 켜지는 곳에서 쓰고, 이어 갈 값은 run.json에 둔다."""
    now, data = now or datetime.now(), csv_path.parent
    path = data / "run.json"
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    fails, worked = saved.get("fails", {}), 0
    for name, run in sources(csv_path).items():
        count, when = fails.get(name, (0, ""))
        if count >= MAX_FAILURES and now - datetime.fromisoformat(when) < REST:
            print(f"{name}: {count}번 연속 실패해 쉬는 중", flush=True)
            continue
        *texts, failed = run()
        print("\n".join(line for t in texts for line in t), flush=True)
        if failed:
            fails[name] = [count + 1, now.isoformat(timespec="minutes")]
        else:
            fails.pop(name, None)
            worked += 1
    due = datetime.fromisoformat(saved["find_due"]) if saved.get("find_due") else datetime.min
    if keys.load()["GEMINI_API_KEY"]:  # 키가 없으면 때를 미루지 않아, 키를 넣은 다음 번에 바로 돈다
        due = find_daily(data, due, now)
    data.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"fails": fails, "find_due": "" if due == datetime.min else due.isoformat(timespec="minutes")},
                               ensure_ascii=False), encoding="utf-8")
    if not worked:
        return 1  # 하나도 못 읽었으면 화면 자료는 그대로 둔다
    return make_screen(data, out)


def log(csv_path, until, out):
    data, runs = csv_path.parent, sources(csv_path)
    failures, due = dict.fromkeys(runs, 0), datetime.min
    while date.today().isoformat() <= until:
        # 한 사이트가 막혀도 나머지 기록은 이어 간다. 3번 연속 실패한 곳만 멈춘다.
        for name, run in runs.items():
            if failures[name] >= MAX_FAILURES:
                continue
            *texts, failed = run()  # 프로그램은 새 소식과 상태 줄, 체험관은 상태 줄만
            print("\n".join(line for t in texts for line in t), flush=True)
            failures[name] = failures[name] + 1 if failed else 0
            if failures[name] == MAX_FAILURES:
                print(f"{name} 조회가 3번 연속 실패해 멈춥니다. 막혔거나 화면이 바뀌었는지 확인해 주세요.", flush=True)
        if min(failures.values()) >= MAX_FAILURES:
            return 1
        due = find_daily(data, due, datetime.now())
        try:
            make_screen(data, out)
        except Exception as e:  # 화면 자료를 못 만들어도 기록은 이어 간다
            print(f"화면 자료 만들기 실패: {type(e).__name__}", flush=True)
        time.sleep(INTERVAL)
    return 0


def make_screen(data, out):
    have, events = keys.load(), []
    key = have["DATA_GO_KR_KEY"]
    try:
        events = keys.festivals(key, date.today()) if key else []
    except web.FetchError as e:
        print(f"행사 조회 실패: {e}. 행사 없이 만듭니다.")
    try:
        exhibitions = culture.exhibitions()
    except web.FetchError as e:
        exhibitions = []
        print(f"미술관 전시 조회 실패: {e}. 전시 없이 만듭니다.")
    cafes, manual, spots, prepare = (json.loads((HERE / f).read_text(encoding="utf-8")) for f in ("kids_cafes.json", "manual.json", "spots.json", "prepare.json"))
    kopis, line = shows.latest(data, have["KOPIS_KEY"], holidays=spots["public_holidays"])
    if line:
        print(line, flush=True)
    sky, line = weather.latest(data, key)
    if line:
        print(line, flush=True)
    content = screen.build(data, cafes, events, exhibitions=exhibitions, manual=manual, places=spots, shows=kopis, prepare=prepare, weather=sky, db=outings.read())
    screen.write(out, content)
    print(f"{out} 저장: 빈자리 {len(content['slots'])}개, 프로그램 {len(content['programs'])}개, "
          f"공연 {len(content['shows'])}개, 전시 {len(content['exhibitions'])}개, "
          f"행사 {len(content['events'])}개, 키즈카페 {len(content['cafes'])}곳, 시설 {len(content['spots'])}곳, 마감 {len(content['full'])}개", flush=True)
    return 0


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="watcher")
    ap.add_argument("command", choices=["check", "watch", "log", "library", "find", "score", "keys", "screen"])
    ap.add_argument("--config", type=Path, default=HERE / "config.json")
    ap.add_argument("--data", type=Path, default=HERE / "data")
    ap.add_argument("--until", default="2027-01-05", help="log를 끝낼 날짜")
    ap.add_argument("--once", action="store_true", help="log를 한 번만 하고 끝낸다")
    ap.add_argument("--out", type=Path, default=HERE.parent.parent / "web" / "data.json", help="screen이 만들 파일")
    args = ap.parse_args()
    if args.command == "keys":
        return keys.check()
    if args.command == "screen":
        return make_screen(args.data, args.out)
    if args.command == "find":
        client = finder.client()
        if not client:
            raise SystemExit("AI를 부를 GEMINI_API_KEY가 agent/.env에 없습니다.")
        lines, failed = finder.run(args.data, client)
        print("\n".join(lines))
        make_screen(args.data, args.out)
        return 1 if failed else 0
    if args.command == "score":
        client = finder.client()
        if not client:
            raise SystemExit("AI를 부를 GEMINI_API_KEY가 agent/.env에 없습니다.")
        return score.run(args.data, client)
    if args.command == "library":
        alerts, lines, failed = library(args.data)
        print("\n".join([*lines, "", *(alerts or ["새로 알릴 프로그램이 없습니다."])]))
        return 1 if failed else 0
    if args.command == "log" and args.once:
        return once(args.data / "slots.csv", args.out)
    if args.command == "log":
        return log(args.data / "slots.csv", args.until, args.out)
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
