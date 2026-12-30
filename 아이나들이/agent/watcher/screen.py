"""쌓아 둔 기록을 첫 화면(아이나들이/web)이 읽는 data.json 하나로 모은다. 여기서는 예약 사이트에 접속하지 않는다."""
import csv
import json
import re
from datetime import date, datetime, timedelta

from . import sites

DAYS = 35
SAFETY = "/reserve/safetyCalendar.do?ctgryCd={}&typeCd=GNRL&pageId=reserve45"
CITY = "/reserve/bookingList.do?pageId=reserve44&searchCate1=B"
# 부모가 종류로 찾을 때 쓰는 말. AI(supabase/functions/kids-ask)와 화면(web/talk.js)도 같은 말을 쓴다.
# 프로그램은 제목에 적힌 낱말로 붙인다. 하나가 여러 종류일 수 있고, 어느 것도 아니면 비워 둔다.
# 체험 종류 11가지. 광주_나들이_DB/프로그램.csv의 대표종류와 같은 말이다. 낱말은 DB에 없는 프로그램의 종류를 제목에서 읽을 때만 쓴다.
KINDS = {"운동": r"수영|스케이트|썰매|체육(?!관|센터)|스포츠|축구|농구|태권|클라이밍|볼링|체조", "놀이": r"놀이", "동물": r"동물|곤충|\b새\b|물고기",
         "공연·영화": r"공연|뮤지컬|인형극|연극|음악회|콘서트|서커스|마술|영화", "자연": r"생태|자연|숲(?!도서관)|수목원|텃밭|농장|캠핑|산책",
         "만들기": r"만들|공예|목공|도자|도예|달력|키트|미술(?!관)|그리기|요리|쿠킹|베이킹|쿠키|케이크", "과학": r"과학|인공지능|\bAI\b|코딩|로봇|우주|천문|메이커|드론",
         "역사문화": r"역사|문화재|문화유산|전통|민속|유적|한옥", "전시": r"전시|미술관|특별전|갤러리", "안전체험": r"안전|소방|지진",
         "교육": r"독서|교실|캠프(?!닉)|(?<!산)책|영어|강좌|특강"}
STALE = timedelta(hours=3)  # 이보다 오래 새로 읽지 못한 곳은 "지금 가능"이라고 하지 않는다
LONGEST = 7  # 이보다 여러 날 이어지는 것은 나들이가 아니라 강좌로 보고 목록에서 뺀다
KEEP = timedelta(days=7)  # 못 읽는 도서관과 과학관도 이만큼은 목록에 남긴다. 상태는 unsure가 바꾼다
clock = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M")


def load(path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def latest(path, group):
    """CSV에서 묶음(도서관이나 과학관)마다 마지막으로 조회한 줄만 고른다. KEEP보다 오래 못 읽은 묶음은 뺀다."""
    rows = load(path)
    last = {}
    for r in rows:
        last[group(r)] = max(last.get(group(r), ""), r["조회시각"])
    if not last:
        return []
    newest = clock(max(last.values()))
    return [unsure(r, newest) for r in rows if r["조회시각"] == last[group(r)] and clock(r["조회시각"]) >= newest - KEEP]


def unsure(r, newest):
    """STALE보다 오래된 줄은 자리를 모른다고 하고 마지막 확인 시각을 적는다. 아직 접수 전인 것이 분명하면 그대로 둔다."""
    if clock(r["조회시각"]) >= newest - STALE:
        return r
    begin = re.match(r"\d{4}\.\d\d\.\d\d", r["접수기간"])
    if r["상태"] == "접수예정" and begin and begin[0] > newest.strftime("%Y.%m.%d"):
        return r
    m, d, at = int(r["조회시각"][5:7]), int(r["조회시각"][8:10]), r["조회시각"][11:]
    return {**r, "상태": f"신청 가능한지 누리집에서 확인 ({m}/{d} {at}에 마지막으로 읽음)", "남은자리": "", "남은대기": ""}


def last_opened(rows):
    """장소와 날짜마다 회차를 마지막으로 연 시각과 그때의 하루 남은 자리 합계."""
    totals, out = {}, {}
    for r in rows:
        if not r["회차"]:
            totals[r["장소"], r["날짜"]] = r["조회시각"], int(r["남은자리"] or 0)
        elif totals.get((r["장소"], r["날짜"]), ("",))[0] == r["조회시각"]:
            out[r["장소"], r["날짜"]] = totals[r["장소"], r["날짜"]]
    return out


def current(rows):
    """장소마다 마지막 조회의 날짜 줄과, 그 뒤로 하루 합계가 바뀌지 않은 회차 줄. 오래 못 읽은 것은 뺀다."""
    newest, opened = {}, {}
    for r in rows:
        newest[r["장소"]] = max(newest.get(r["장소"], ""), r["조회시각"])
        if r["회차"]:
            opened[r["장소"], r["날짜"]] = max(opened.get((r["장소"], r["날짜"]), ""), r["조회시각"])
    if not newest:
        return []
    limit = clock(max(newest.values())) - STALE
    days = [r for r in rows if not r["회차"] and r["조회시각"] == newest[r["장소"]] and clock(r["조회시각"]) >= limit]
    totals, seen = {(r["장소"], r["날짜"]): int(r["남은자리"] or 0) for r in days}, last_opened(rows)

    def valid(r):
        key = r["장소"], r["날짜"]
        if r["조회시각"] != opened[key] or clock(r["조회시각"]) < limit:
            return False
        return r["조회시각"] == newest[r["장소"]] or key in seen and seen[key] == (r["조회시각"], totals.get(key))
    return days + [r for r in rows if r["회차"] and valid(r)]


def reopened(rows):
    """꽉 찼다가 하루 안에 다시 열려 지금도 열린 회차와, 열린 것을 처음 본 시각. 원래 예약을 받지 않던 회차는 세지 않는다."""
    before, seen = {}, {}
    for r in rows:
        key = r["장소"], r["날짜"], r["회차"]
        whole = r["장소"], r["날짜"], ""
        if r["상태"] == "마감" and not r["회차"]:
            # 하루가 다 차면 회차를 열어 보지 않으므로, 열려 있던 회차도 찬 것으로 본다.
            for k in [k for k, state in before.items() if k[:2] == key[:2] and state == "열림"]:
                before[k] = "마감"
                seen.pop(k, None)
        if r["상태"] == "열림" and (before.get(key) == "마감" or key not in before and seen.get(whole) == r["조회시각"]):
            seen[key] = r["조회시각"]
        elif r["상태"] != "열림":
            seen.pop(key, None)
        before[key] = r["상태"]
    newest = max((r["조회시각"] for r in rows), default="")
    return {k: t for k, t in seen.items() if clock(newest) - clock(t) <= timedelta(days=1)}


def kinds(text):
    """제목과 여는 곳 이름에서 읽은 체험 종류."""
    return [k for k, words in KINDS.items() if re.search(words, text)]


def venue_info(key, read=None):
    """장소마다 바뀌지 않는 안내. 화면이 Supabase의 자리에도 같은 안내를 붙인다."""
    from . import house  # house도 이 파일을 쓰는 finder를 부르므로 여기서 부른다

    v = sites.VENUES[key]
    # 화면의 나이 눈금: 미취학은 만 나이, 초등 1학년부터 7, 8, 9...
    low, high = v["age"]
    if v.get("in_school") is False:
        high = 6
    return {"name": v["name"], "kinds": v["kinds"], "guardian": v["guardian"], "target": v["target"], "ages": [low, high], "rules": v.get("rules", []) + house.rules(key, read), "fee": v["fee"],
            "place": v["place"], "phone": v["phone"], "notes": v["notes"],
            "url": v["url"] if "url" in v else sites.PLAY if v["kind"] == "play" else sites.BASE + (SAFETY.format(v["category"]) if v["kind"] == "safety" else CITY)}


def slots(rows, first, last, fresh=None, full=False, read=None):
    """신청할 수 있는 회차. full이면 꽉 찬 회차이고, 회차를 모르는 날은 시작 시각이 빈 하루 한 줄이다."""
    out, known = [], {(r["장소"], r["날짜"]) for r in rows if r["회차"]}
    for r in rows:
        if r["장소"] not in sites.VENUES or not first <= r["날짜"] <= last:
            continue
        if full:
            if r["상태"] != "마감" or not r["회차"] and (r["장소"], r["날짜"]) in known:
                continue
        elif not r["회차"] or r["상태"] != "열림" or int(r["남은자리"] or 0) < 1:
            continue
        out.append({"venue": r["장소"], **venue_info(r["장소"], read), "reopened": (fresh or {}).get((r["장소"], r["날짜"], r["회차"]), ""), "date": r["날짜"], "start": r["시작"], "end": r["끝"],
                    "remaining": int(r["남은자리"] or 0), "checked": r["조회시각"]})
    return sorted(out, key=lambda s: (s["date"], s["start"], s["name"]))


def school_year(today):
    return today.year - (today.month < 3)  # 새 학년은 3월에 시작한다


def born(text):
    """'2020, 2021, 2022년생'이나 '2017~2019년생'에서 [가장 이른 해, 가장 늦은 해]. 없으면 None."""
    years = [int(y) for part in re.findall(r"((?:20\d\d\s*(?:년생?)?\s*[,~∼-]\s*)*20\d\d)\s*년생", text) for y in re.findall(r"20\d\d", part)]
    return [min(years), max(years)] if years else None


def ages(text, today=None):
    """'예비 초등 3~6학년' 같은 글을 지금 학년 눈금으로 바꾼다. 못 읽으면 None이고 화면은 원문만 보여 준다."""
    now = school_year(today or date.today())
    if years := born(text):
        return [now - years[1], now - years[0]]
    m = re.search(r"초등(?:학생|학교)?\s*(\d)\s*(?:학년)?\s*[~-]\s*(\d)\s*학년", text)
    if m:
        # 예비 학년은 다음 학년, "2027년 기준"은 그해의 학년이므로 지금 학년으로 되돌린다.
        basis = re.search(r"(20\d\d)\s*(?:년|학년도)\s*기준", text)
        shift = 6 - (int(basis[1]) - now if basis else "예비" in text)
        return [int(m[1]) + shift, int(m[2]) + shift]
    m = re.search(r"(\d{1,2})\s*[~-]\s*(\d{1,2})\s*세", text)
    if m:
        return [int(m[1]), int(m[2])]
    if "누리(7세" in text:  # 과학관은 2020년생을 7세로 적는다
        return [6, 6]
    m = re.search(r"초등\s*(\d)\s*학년\s*이상", text)
    return [int(m[1]) + 6, 12] if m else [7, 12] if "초등" in text else None


def rules(text):
    """대상 문구에서 우리 집 조건과 맞춰 볼 규정. 나이는 ages와 born으로 따로 본다. ask는 안내만으로는 알 수 없어 물어봐야 하는 것."""
    out = []
    if m := re.search(r"(\d)\s*인\s*1\s*팀", text):
        out.append({"kind": "team", "n": int(m[1])})
    if re.search(r"[저고]학년", text) and not re.search(r"\d\s*학년", text):
        out.append({"kind": "ask", "text": "저학년과 고학년을 몇 학년에서 나누는지"})
    if re.search(r"\d\s*세", text) and not born(text) and not re.search(r"만\s*\d|누리\(", text):
        out.append({"kind": "age_basis"})  # 만 나이인지 세는 나이인지 적혀 있지 않음
    return out


def long(start, end):
    """몇 주씩 다니는 강좌인지."""
    return (date.fromisoformat(end[:10]) - date.fromisoformat(start[:10])).days >= LONGEST


def programs(rows, today, urls):
    out = []
    for r in rows:
        days = re.findall(r"\d{4}\.\d\d\.\d\d", r["일정"])
        start, end = (days[0].replace(".", "-"), days[-1].replace(".", "-")) if days else ("", "")
        if end and (end < today or long(start, end)):
            continue
        num = lambda k: int(r[k]) if r[k] else None
        out.append({"id": r["번호"], "library": r["도서관"] + ("도서관" if r["번호"].startswith(("namgu:", "seogu:")) else ""), "title": r["제목"], "target": r["대상"], "ages": ages(r["대상"]),
                    "born": born(r["대상"]), "rules": rules(r["대상"]),
                    "start": start, "end": end, "apply": r["접수기간"], "status": r["상태"], "remaining": num("남은자리"),
                    "waiting": num("남은대기"), "checked": r["조회시각"], "url": urls.get(r["번호"], "")})
    return sorted(out, key=lambda p: (p["status"] != "접수중", p["start"] or "9"))


def once(listed, found):
    """AI가 찾은 것 가운데 이미 목록에 있는 것은 뺀다. 도서관 프로그램을 다른 기관이 포스터로 다시 알리는 일이 있다."""
    key = lambda p: (re.sub(r"\W", "", p["title"]), p["start"])
    have = {key(p) for p in listed}
    return listed + [p for p in found if key(p) not in have]


def closed_reason(cafe, day):
    if "휴관" in cafe["status"]:
        return cafe["status"]
    d, rule = date.fromisoformat(day), cafe["closed"] or ""
    nth = re.match(r"([\d·]+)번째 (.)요일", rule)
    if nth:
        hit = str((d.day - 1) // 7 + 1) in nth[1].split("·") and "월화수목금토일"[d.weekday()] == nth[2]
    else:
        hit = rule == "월화수목금토일"[d.weekday()] + "요일"
    return f"{rule} 휴무" if hit else ""


def spots(saved, days):
    """남은 자리를 읽지 않는 시설. 날마다 여는지만 정하고, 자리가 있다고 하지 않는다."""
    def shut(s, day):
        w = "월화수목금토일"[date.fromisoformat(day).weekday()]
        if day in s.get("closed_dates", []) or s.get("holidays") and day in saved["public_holidays"]:
            return "이날 휴관"
        return f"{w}요일 휴관" if w in s["closed_weekdays"] else ""

    def ask(s):
        return {d: why for d in days for week, why in s.get("ask", {}).items() if "월화수목금토일"[date.fromisoformat(d).weekday()] in week}

    return [{**{k: s[k] for k in ("name", "kinds", "gu", "how", "target", "ages", "fee", "hours", "tip", "url")}, "phone": s.get("phone", ""), "ask": ask(s), "checked": saved["checked"],
             "closed": {d: why for d in days if (why := shut(s, d))}} for s in saved["spots"]]


def by_hand(manual, now):
    """손으로 적은 프로그램. 신청이 시작된 뒤의 자리는 알 수 없으므로 접수중이라고 하지 않는다."""
    return [{**{k: p[k] for k in ("id", "library", "title", "target", "ages", "start", "end", "url")}, "apply": p["opens"], "born": born(p["target"]), "rules": rules(p["target"]),
             "status": "접수예정" if now < datetime.strptime(p["opens"], "%Y.%m.%d %H:%M") else "신청 가능한지 누리집에서 확인",
             "remaining": None, "waiting": None, "checked": manual["checked"]}
            for p in manual["programs"] if p["end"] >= now.date().isoformat()]


def build(data, cafes, events, now=None, exhibitions=(), manual=None, places=None, shows=None, prepare=None, weather=None, db=None):
    now = now or datetime.now()
    from . import finder, house, outings  # 셋 다 이 파일을 쓰므로 여기서 부른다
    from .shows import merge

    manual = manual or {"programs": [], "shows": [], "checked": ""}
    today = now.date()
    first, last = (today + timedelta(days=1)).isoformat(), (today + timedelta(days=DAYS)).isoformat()
    days = [d.isoformat() for d in (today + timedelta(days=i) for i in range(1, DAYS + 1))]
    rows, saved, read = load(data / "slots.csv"), data / "libraries.json", house.load(data)
    urls = {i: p["url"] for lib in json.loads(saved.read_text(encoding="utf-8")).values() for i, p in lib.items()} if saved.exists() else {}
    iso = lambda s: f"{s[:4]}-{s[4:6]}-{s[6:]}"
    listed = once(programs(latest(data / "programs.csv", lambda r: r["번호"].split(":")[0]), today.isoformat(), urls) + by_hand(manual, now), finder.programs(data, now))
    venues, shown = {key: venue_info(key, read) for key in sites.VENUES}, merge(shows, manual, first, last)
    exhibitions = [e for e in exhibitions if e["end"] >= first and e["start"] <= last]
    here = spots(places, [today.isoformat(), *days]) if places else []  # 당일에 급히 갈 곳을 찾을 때 오늘의 휴관도 본다
    if db and places:
        dated = [(s["title"], s["days"]) for s in shown] + [(e["title"], [d for d in days if e["start"] <= d <= e["end"]]) for e in exhibitions] + [(p["title"], [d for d in days if p["start"] <= d <= p["end"]]) for p in listed if p["start"]]
        more, stage = outings.build(db, [today.isoformat(), *days], places["public_holidays"], [v["name"] for v in venues.values()] + [s["name"] for s in here] + [c["name"] for c in cafes], dated, [e["place"] for e in exhibitions])
        here, shown = here + more, shown + [s for s in stage if max(s["days"]) >= first]
    return {
        "made": now.strftime("%Y-%m-%d %H:%M"),
        "days": days,
        "venues": venues,
        "slots": slots(current(rows), first, last, reopened(rows), read=read),
        "full": slots(current(rows), first, last, full=True, read=read),
        "programs": [{**p, "kinds": kinds(f"{p['title']} {p['library']}")} for p in listed],
        "shows": shown,
        "exhibitions": exhibitions,
        "events": [{"title": e["title"], "place": e.get("addr1", ""), "phone": e.get("tel", ""), "start": iso(e["eventstartdate"]),
                    "end": iso(e["eventenddate"])} for e in events if iso(e["eventenddate"]) >= first and iso(e["eventstartdate"]) <= last],
        "spots": here,
        "prepare": prepare or {},  # 준비물, 주차, 실내인지
        "weather": weather or {},
        "cafes": [{**{k: c[k] for k in ("name", "gu", "address", "phone", "weekend_hours", "weekend_2h_fee", "fee_note", "guardian_fee",
                                      "limit", "checked")}, "url": c["sources"][0]["url"],
                   "closed": {d: why for d in days if (why := closed_reason(c, d))}} for c in cafes],
    }


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(content, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    tmp.replace(path)
