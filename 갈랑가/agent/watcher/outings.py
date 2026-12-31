"""팀이 고치는 광주_나들이_DB의 CSV를 화면이 읽는 시설(spots)과 공연(shows) 모양으로 바꾼다. 손으로 옮기지 않는다.

넣는 것: 추천판정이 "바로 가능"인 것과, 나이만 몰라 "확인 필요"인 것. 남은 자리는 모르므로 있다고 하지 않는다.
읽지 못한 값은 짐작하지 않고 ask(확인 필요)로 남긴다.
"""
import math
import re
from datetime import date, timedelta
from pathlib import Path

from . import screen

DB = Path(__file__).resolve().parents[3] / "광주_나들이_DB"
WEEK = "월화수목금토일"
NTH = {"첫": 1, "둘": 2, "셋": 3, "넷": 4}
NEW_YEAR, SEOL = "01-01", {"2027-02-07"}  # 설날은 해마다 바뀐다. spots.json의 public_holidays와 함께 고친다
OUTDOOR = ("공원·놀이터", "숲·산·물가", "마을·거리·시장", "유적·고택·서원", "사찰·종교 시설", "캠핑장")
# 조사하면서 적은 메모. 부모에게 보여 줄 말이 아니다.
MEMO = re.compile(r"연중 규정 기준|접수 상태|등록 정보|표기 없이|이미 |누리집 안내|한국관광공사|문체부|공식 공원 목록|방문 전 전화 확인|기준\(|목록의|1월 예약 화면")
plain = lambda s: re.sub(r"[\W_]", "", s).lower()
no_paren = lambda s: re.sub(r"\([^()]*\)", "", s)
known = lambda s: "" if not s or s.startswith("미확인") else s
iso = lambda s: s if re.fullmatch(r"\d{4}-\d\d-\d\d", s or "") else ""


def ages(text):
    """대상 문구를 화면의 나이 눈금으로 바꾼다. [나이, 규정]. 못 읽으면 나이가 None이다."""
    if not known(text):
        return None, []
    if m := re.search(r"(\d+)개월\s*미만.*이용할 수 없", text):
        return [math.ceil(int(m[1]) / 12), 99], []
    if m := re.search(r"영유아\s*~\s*(\d+)세", text):
        return [0, int(m[1])], []
    if m := re.search(r"(\d+)개월\s*~\s*(?:만\s*)?(?:(\d+)세|미취학)", text):
        return [(int(m[1]) + 10) // 12, int(m[2] or 6)], []  # 13개월부터면 돌이 지난 아이다
    if m := re.search(r"(\d+)개월\s*이상", text):
        return [math.ceil(int(m[1]) / 12), 99], []
    if "어린이" in text and "성인" in text:
        # 체육관과 수영장은 어린이 요금만 적고 몇 살부터인지 적지 않은 곳이 많다.
        return [0, 99], [] if re.search(r"유아|초등학생 이하", text) else [{"kind": "under", "n": 7, "text": "초등학생이 아니어도 되는지"}]
    if screen.born(text) or re.search(r"\d\s*[~-]\s*\d+\s*세|초등.*\d\s*[~-]\s*\d\s*학년", text):
        return screen.ages(text), screen.rules(text)
    if m := re.search(r"(\d+)세\s*(?:이상|부터)", text):
        return [int(m[1]), 99], screen.rules(text)
    if "미취학" in text:
        return [0, 6], []
    if re.search(r"초등학생 이상|초·중·고", text):
        return [7, 99], []
    if re.search(r"누구나|전체|전 ?연령|모든 연령|문구 없음|^\"?시민|미만은 보호자", text):
        return [0, 99], []
    return None, []


def weekdays(text):
    """글에 적힌 요일 번호들. "화~금", "토·일", "평일", "주말"을 읽는다."""
    out = set()
    for a, b in re.findall(r"(?<![가-힣\d])([월화수목금토일])(?:요일)?\s*~\s*([월화수목금토일])(?:요일)?(?![가-힣])", text):
        i, j = WEEK.index(a), WEEK.index(b)
        out |= set(range(i, j + 1)) if i <= j else set(range(i, 7)) | set(range(j + 1))
    for group in re.findall(r"(?<![가-힣\d~])([월화수목금토일](?:·[월화수목금토일])*)(?=요일|\s|,|·|은|는|$)", text):
        out |= {WEEK.index(c) for c in group.split("·")}
    return out | (set(range(5)) if "평일" in text else set()) | ({5, 6} if "주말" in text else set())


def calendar(hours, rest, holidays):
    """날마다 여는지 알려 주는 함수. 돌려주는 값은 (닫는 이유, 물어볼 것)이고 둘 다 비면 여는 날이다."""
    text = re.sub(r"\(비고[^)]*\)?|/?\s*휴무\s*:.*|주말은 대관[^,]*", "", hours)
    twice = [({int(n) for n in a.split("·")}, WEEK.index(b)) for a, b in re.findall(r"매월 ([\d·]+)주 (.)요일", text)]
    limited = "입장 제한" in text or "보통" in text  # 이렇게 적힌 것은 여는 요일로 읽지 않는다
    opens = set() if limited else weekdays(re.sub(r"매월 [\d·]+주 .요일", "", text))
    off = no_paren(rest).replace("토·일요일을 제외한 ", "")
    shift, after = "공휴일이면" in rest, "공휴일 다음날" in off
    left = off.replace("공휴일 다음날", "")
    if m := re.search(r"([\d,\s일·]+)열림", left):  # 장날
        market = {int(n) for n in re.findall(r"\d+", m[1])}
        return lambda d: ("" if date.fromisoformat(d).day in market else "장날이 아님", "")
    fixed = {(int(m), int(n)) for m, ns in re.findall(r"(\d+)/(\d+(?:·\d+)*)", left) for n in ns.split("·")}
    left = re.sub(r"\d{4}년 \d+월:|\d+/\d+(?:·\d+)*", "", left)
    nth = []
    for m in re.finditer(r"((?:\d+월?\s*[~∼·]\s*)?\d+월\s+)?((?:[첫둘셋넷]째?주?\s*[·,]?\s*)+)([월화수목금토일])요일", left):
        months = [int(n) for n in re.findall(r"\d+", m[1] or "")]
        if len(months) == 2 and re.search("[~∼]", m[1]):
            months = list(range(months[0], months[1] + 1))
        nth.append((months, {NTH[c] for c in re.findall("[첫둘셋넷]", m[2])}, WEEK.index(m[3])))
        left = left.replace(m[0], "")
    days = weekdays(left)
    public, new_year = "공휴일" in left, bool(re.search(r"1월 1일|신정|\d{4}-01-01", left)) or "공휴일" in left
    seol = {h for h in holidays if any(abs((date.fromisoformat(h) - date.fromisoformat(s)).days) <= 2 for s in SEOL)} if re.search("연휴|명절", left) else SEOL if "설" in left else set()
    # 아는 말을 모두 지우고도 글자가 남으면 우리가 읽지 못한 휴관일이 있는 것이다.
    leftover = re.sub(r"[월화수목금토일]요일|매주|매월|휴무|휴관|주말|법정|임시|국경일|공휴일|근로자의 날|신정|명절|설날?|추석|당일|연휴|및|없음|연중무휴|연중 운영|방문자센터|전시온실|\d+월|\d+일|(?<![가-힣])[월화수목금토일](?![가-힣])", "", left)
    unsure = not known(rest) or bool(re.search("[가-힣]", leftover))

    def of(d):
        x = date.fromisoformat(d)
        w, n, before = x.weekday(), (x.day - 1) // 7 + 1, (x - timedelta(days=1)).isoformat()
        if (opens or twice) and w not in opens and not any(w == b and n in a for a, b in twice):
            return f"{WEEK[w]}요일에는 하지 않음", ""
        if w in days or any(w == b and n in a and (not m or x.month in m) for m, a, b in nth):
            return f"{WEEK[w]}요일 휴관", ""
        if (x.month, x.day) in fixed or public and d in holidays or new_year and d.endswith(NEW_YEAR) or d in seol:
            return "이날 휴관", ""
        # "월요일이 공휴일이면 다음날"은 이어진 공휴일이 끝난 다음 날을 쉬는 것으로 본다.
        if before in holidays and d not in holidays and (after or shift and any((x - timedelta(days=i)).weekday() in days for i in range(1, 5) if (x - timedelta(days=i)).isoformat() in holidays)):
            return "공휴일 다음 날 휴관", ""
        ask = ["쉬는 날"] if unsure or fixed and x.month not in {m for m, _ in fixed} else []
        return "", ", ".join(ask + (["이용할 수 있는 시간"] if limited or not known(hours) else []))
    return of


def wanted(p):
    if p["프로그램"].endswith(("대여", "대관")):  # 빌리는 것은 갈 곳이 아니다
        return False
    return p["추천판정"] == "바로 가능" or p["추천판정"] == "확인 필요" and p["판정이유"] == "대상 나이 미확인"


def outside(p, where):
    """공원이나 숲처럼 비가 오면 추천하지 않을 곳."""
    return where["운영처종류"] in OUTDOOR or p["대표종류"] == "자연"


def url_of(p):
    return next((u for u in (p["신청주소"] if p["신청방식"] == "예약" else "", p["출처URL"], p["신청주소"]) if u.startswith("http")), "")


def shown(p, places, days):
    """시각을 읽을 수 있는 공연은 공연 목록으로 보낸다. 날마다 시각이 다르면 날짜별로 나눈다."""
    text, start, end = p["운영요일시간_또는_날짜"], iso(p["시작일"]), iso(p["종료일"])
    times = lambda s: ", ".join(sorted(set(re.findall(r"\d\d:\d\d", s))))
    if p["대표종류"] != "공연·영화" or not start or not end or not times(text):
        return []
    row = lambda on, at: {"title": p["프로그램"], "place": f"{known(places[p['장소ID']]['구'])} {p['장소']}".strip(), "times": at, "fee": known(p["요금"]) or "요금은 확인 필요", "target": p["대상원문"].strip('"'),
                          "url": url_of(p), "days": on, "checked": p["확인일"]}
    each = re.findall(r"(?<!\d)(\d{1,2})/(\d{1,2}) ((?:\d\d:\d\d[·\s]*)+)", text)
    if each:
        return [row([f"{start[:4]}-{int(m):02}-{int(d):02}"], times(at)) for m, d, at in each]
    return [row([d for d in days if start <= d <= end], times(text))]


def read(folder=DB):
    """(장소, 프로그램, 뒤로 미룰 것의 이유). 파일이 없거나 칸 이름이 바뀌었으면 나머지 화면은 그대로 두고 비워 준다."""
    places, rows = ({r["장소ID"]: r for r in screen.load(folder / "장소.csv")}, screen.load(folder / "프로그램.csv"))
    need = {"장소ID", "장소", "프로그램", "대표종류", "보조종류", "기간", "신청방식", "시작일", "종료일", "대상원문", "운영요일시간_또는_날짜", "요금", "신청주소", "추천판정", "판정이유", "조건", "출처URL", "확인일"}
    if not rows or need - set(rows[0]):
        print(f"나들이 DB를 읽지 못함: {', '.join(sorted(need - set(rows[0]))) + ' 칸이 없음' if rows else '파일이 없거나 비어 있음'}")
        return {}, [], {}
    later = {(r["장소ID"], r["프로그램"]): r["추천전볼점"] for r in screen.load(folder / "나이확인표.csv") if r["추천전볼점"] and "놀 곳" not in r["추천전볼점"]}
    return places, rows, later


def build(db, days, holidays, names=(), titles=(), sites=()):
    """days는 오늘부터의 날짜. names는 이미 화면에 있는 시설, titles는 이미 있는 (프로그램이나 공연 이름, 날짜들), sites는 전시를 자동으로 읽는 곳. 이미 있는 것은 빼서 자리를 읽는 쪽이 남게 한다."""
    places, rows, later = db
    have, listed = [plain(n) for n in names], [(plain(t), set(on)) for t, on in titles]
    spots, shows, used, picked = [], [], set(), []
    for p in rows:
        start, end = iso(p["시작일"]), iso(p["종료일"])
        if not wanted(p) or p["장소ID"] not in places or end and end < days[0] or start and start > days[-1]:
            continue
        place, title = plain(p["장소"]), plain(no_paren(p["프로그램"]))
        if title in have or p["기간"] == "상설" and any(h.startswith(place) or len(h) > 5 and h in place for h in have):
            continue
        if p["대표종류"] == "전시" and any(place.replace("시립", "") in plain(s).replace("시립", "") for s in sites):
            continue
        on = {d for d in days if (not start or start <= d) and (not end or d <= end)}
        if any((t in title or title in t) and on & o for t, o in listed if len(t) > 2):
            continue
        picked.append((p, start, end))
    for p, start, end in picked:
        if show := shown(p, places, days):
            shows += show
            continue
        where, once = places[p["장소ID"]], p["기간"] != "상설"
        limits, rules = ages(p["대상원문"])
        hours = re.sub(r"\s*\(비고.*|\s*/?\s*휴무\s*:.*", "", known(p["운영요일시간_또는_날짜"]))
        hours = re.sub(r"^\d{4}-\d\d-\d\d\s*(?:\([월화수목금토일]\))?[,\s]*(?=\d\d:\d\d)", "", hours)
        hours = re.sub(r"(?<!\d)(\d:\d\d)", r"0\1", re.sub(r"(\d:\d\d)\s*~\s*(?=\d)", r"\1~", hours))
        open_on = calendar("" if start and start == end else p["운영요일시간_또는_날짜"], where["휴관일"], holidays)
        closed, ask = {}, {}
        for d in days:
            if start and d < start or end and d > end:
                closed[d] = "이날은 하지 않음"
            elif start and start == end:
                continue  # 하루짜리는 그날 하는 것이 분명하다
            else:
                why, unsure = open_on(d)
                if why:
                    closed[d] = why
                elif unsure or once and not end:
                    ask[d] = ", ".join(filter(None, [unsure, "언제까지 하는지" if once and not end else ""]))
        title = re.sub(r"^\s*(?:\[[^\]]*\]|\([^)]*\))\s*", "", p["프로그램"]).strip()
        many = sum(q["장소ID"] == p["장소ID"] and q["기간"] == "상설" for q, *_ in picked) > 1
        name = title if once else f"{p['장소']} {no_paren(title)}".strip() if many else p["장소"]
        if name in used:
            name = f"{name} ({p['장소']}{' ' + start[5:] if start else ''})"
        used.add(name)
        times = re.findall(r"\d\d:\d\d", hours)
        note = later.get((p["장소ID"], p["프로그램"]), "") or ("밤에 하는 것" if times and min(times) >= "18:00" or re.search("야간|야경", title) else "")
        tips = [t.strip() for t in p["조건"].split(";") if t.strip() and not MEMO.search(t)]
        phone = re.match(r"[\d-]{8,}", where["전화"])
        spots.append({"name": name, "kinds": [k for k in (p["대표종류"], p["보조종류"]) if k in screen.KINDS], "gu": p["장소"] if once else known(where["구"]), "at": p["장소"], "what": title,
                      "how": "예매" if p["신청방식"] == "예약" else "현장", "target": known(p["대상원문"]).strip('"') or "안내에 나이가 없음", "ages": limits, "born": screen.born(p["대상원문"]), "rules": rules, "fee": known(p["요금"]) or "요금은 확인 필요",
                      "hours": hours or "시간은 확인 필요", "tip": " · ".join(([] if once or many else [no_paren(title)]) + ([note] if note else []) + tips)[:120], "url": url_of(p), "phone": phone[0] if phone else "",
                      "ask": ask, "checked": p["확인일"], "closed": closed, "later": bool(note), "outdoor": outside(p, where), "db": True})
    return [s for s in spots if len(s["closed"]) < len(days)], [s for s in shows if s["days"]]
