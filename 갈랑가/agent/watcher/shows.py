"""KOPIS(공연예술통합전산망)에서 광주 어린이 공연을 받아 화면이 쓰는 모양으로 바꾼다. 남은 좌석은 KOPIS에 없다."""
import html
import json
import re
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta

from . import keys, web

AGAIN = timedelta(hours=6)  # 공연 정보는 자주 바뀌지 않아 이만큼 지났을 때만 다시 받는다
KEEP = timedelta(days=3)  # 다시 받지 못해도 이만큼은 전에 받은 것을 쓴다
DETAIL = "https://www.kopis.or.kr/openApi/restful/pblprfr/{}?service={}"
PAGE = "https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id={}"
WEEK = "월화수목금토일"
UNKNOWN = "시각은 예매처에서 확인"


def by_weekday(text):
    """'토요일 ~ 일요일(10:30,14:00), HOL(14:00)'에서 요일 번호마다 시각 목록. 공휴일(HOL)은 7이다. 못 읽는 글이 섞였으면 None."""
    out, part = {}, r"\s*(HOL|[월화수목금토일]요일)\s*(?:~\s*([월화수목금토일])요일\s*)?\(([\d:,\s]+)\)\s*"
    if not re.fullmatch(rf"{part}(?:,{part})*", text):
        return None
    for a, b, times in re.findall(part, text):
        i = 7 if a == "HOL" else WEEK.index(a[0])
        for d in range(i, (WEEK.index(b) if b else i) + 1):
            out.setdefault(d, []).extend(t for t in re.findall(r"\d\d:\d\d", times))
    return {d: sorted(set(t)) for d, t in out.items()}


def place(gu, name):
    name = re.sub(r"\(구\.[^)]*\)|\(공연장\)|^전남광주통합특별시 ", "", name)
    return re.sub(r"\s+", " ", f"{gu} " + re.sub(r"[()]", " ", name)).strip()


def convert(gu, xml, holidays=()):
    """공연 하나의 상세 정보를 시각이 같은 날끼리 묶는다. 여러 날 공연인데 요일별 시각을 못 읽으면 공연이 없는 날을 있다고 할 수 있어 뺀다."""
    try:
        d = ET.fromstring(xml).find("db")
    except ET.ParseError:
        d = None
    if d is None or not d.findtext("prfnm"):
        raise web.FetchError("KOPIS 공연 상세를 읽지 못함")
    text = lambda k: re.sub(r"\s+", " ", html.unescape(d.findtext(k) or "")).strip()
    first, last = (date.fromisoformat(text(k).replace(".", "-")) for k in ("prfpdfrom", "prfpdto"))
    plan, days = by_weekday(text("dtguidance")), {}
    if plan is None:
        if first != last:
            return []
        days[UNKNOWN] = [first.isoformat()]
    else:
        for i in range((last - first).days + 1):
            x = first + timedelta(days=i)
            times = plan.get(7) if x.isoformat() in holidays and 7 in plan else plan.get(x.weekday())
            if times:
                days.setdefault(", ".join(times), []).append(x.isoformat())
    links = [u.strip() for u in (r.findtext("relateurl") or "" for r in d.iter("relate")) if re.match(r"https?://", u.strip())]
    base = {"id": text("mt20id"), "title": re.sub(r"\s*\[(?:전남)?광주\]$", "", text("prfnm")), "place": place(gu, text("fcltynm")),
            "fee": text("pcseguidance") or "요금은 예매처에서 확인", "target": text("prfage") or "나이는 예매처에서 확인",
            "url": links[0] if links else PAGE.format(text("mt20id"))}
    return [{**base, "times": t, "days": ds} for t, ds in days.items()]


def fetch(key, today, holidays=()):
    out = []
    for s in keys.kids_shows(key, today, 35):
        out += convert(s["gu"], web.get(DETAIL.format(s["mt20id"], keys._quote(key))), holidays)
    return out


def latest(data, key, now=None, holidays=()):
    """받아 둔 것이 AGAIN보다 오래됐으면 새로 받는다. (공연 목록이나 None, 상태 줄). None이면 손으로 적은 것만 쓴다."""
    now, path = now or datetime.now(), data / "shows.json"
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    age = now - datetime.fromisoformat(saved["at"]) if saved else None
    if not key:
        return None, "KOPIS_KEY가 없어 공연은 손으로 적은 것만 씁니다."
    if saved and age < AGAIN:
        return saved["shows"], ""
    try:
        rows = fetch(key, now.date(), holidays)
    except (web.FetchError, ValueError, KeyError) as e:  # 주소에 키가 있으므로 우리가 쓴 오류 글만 적는다
        why = str(e) if isinstance(e, web.FetchError) else type(e).__name__
        return (saved["shows"], f"공연 조회 실패: {why}. 전에 받은 것을 씁니다.") if saved and age < KEEP else (None, f"공연 조회 실패: {why}. 손으로 적은 것만 씁니다.")
    stamp = now.isoformat(timespec="minutes")
    rows = [{**r, "checked": stamp[:10]} for r in rows]
    data.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"at": stamp, "shows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)
    return rows, f"공연 새로 받음: KOPIS {len({r['id'] for r in rows})}개"


def merge(kopis, manual, first, last):
    """KOPIS를 받았으면 손으로 적은 것 가운데 KOPIS에도 있는 것(kopis 칸)은 뺀다."""
    fields = ("title", "place", "times", "fee", "target", "url", "days")
    by_hand = [{**{k: s[k] for k in fields}, "checked": manual["checked"]} for s in manual["shows"] if kopis is None or not s.get("kopis")]
    rows = [{**{k: s[k] for k in fields}, "checked": s["checked"], "kopis": True} for s in kopis or []] + by_hand
    return sorted((s for s in rows if max(s["days"]) >= first and min(s["days"]) <= last), key=lambda s: min(d for d in s["days"] if d >= first))
