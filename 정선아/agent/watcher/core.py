"""가족 조건에 맞는 자리 고르기, 이전 조회와 비교, 알림 글 만들기."""
from datetime import date

WEEK = "월화수목금토일"


def wanted_date(cfg, day, today):
    return (day > today.isoformat() and cfg["date_from"] <= day <= cfg["date_to"]
            and WEEK[date.fromisoformat(day).weekday()] in cfg["weekdays"])


def need(cfg, venue):
    """필요한 자리 수. 보호자를 인원에 넣지 않는 곳은 아이만 센다."""
    return len(cfg["birth_years"]) if venue.get("guardian") is False else cfg["people"]


def fits(cfg, slot, venue):
    return (slot.remaining >= need(cfg, venue)
            and slot.start >= cfg["time_from"] and slot.end <= cfg["time_to"])


def eligible(venue, cfg, birth_years_allowed=()):
    """(갈 수 있는지, 이유). 나이는 방문 연도에서 태어난 해를 뺀 값으로 어림한다.

    취학 여부는 만 6세가 된 다음 해 3월 입학으로 본다. 조기 입학이나 입학 연기는 반영하지 못한다.
    """
    visit = int(cfg["date_from"][:4])
    for born in cfg["birth_years"]:
        in_school = cfg["date_from"] >= f"{born + 7}-03-01"
        if venue.get("in_school") not in (None, in_school):
            return False, f"{born}년생은 대상({venue['target']})이 아님"
        if birth_years_allowed:
            if born not in birth_years_allowed:
                return False, f"{born}년생은 대상 출생연도({birth_years_allowed[0]}~{birth_years_allowed[-1]})가 아님"
        elif not venue["age"][0] <= visit - born <= venue["age"][1]:
            return False, f"{born}년생은 대상 나이({venue['target']})가 아님"
    return True, ""


def compare(old, new, unseen=()):
    """장소 하나의 날짜별 기록을 비교한다.

    old/new: {날짜: [조건에 맞는 자리 key]}. unseen은 자리가 있지만 이번에 열어 보지 못한 날짜로,
    나중에 처음 봤을 때 "새로 열림"이라고 잘못 알리지 않도록 None으로 남긴다.
    돌려주는 값: [(종류, key)], 합친 기록. old가 None이면 첫 조회다.
    """
    events = []
    for day, keys in new.items():
        if old is None or (day in old and old[day] is None):
            kind, before = "현재 가능", []
        elif day not in old:
            kind, before = "새로 열림", []
        else:
            kind, before = "빈자리 발생", old[day]
        events += [(kind, k) for k in keys if k not in before]
    return events, {**dict.fromkeys(unseen), **(old or {}), **new}


def pick(candidates, order, limit=3):
    """원하는 장소 순서대로 가장 빠른 자리 하나씩 먼저, 남은 칸은 1순위 장소의 다음 자리로 채운다."""
    ranked = sorted(candidates, key=lambda c: (order.index(c["venue_id"]), c["slot"].date, c["slot"].start))
    first = {}
    for c in ranked:
        first.setdefault(c["venue_id"], c)
    chosen = list(first.values())[:limit]
    return chosen + [c for c in ranked if c not in chosen][:limit - len(chosen)]


def brief(items, cfg):
    """예약 직전에 볼 정보. items는 pick()의 결과."""
    lines = []
    for i, c in enumerate(items):
        s, v = c["slot"], c["venue"]
        day = WEEK[date.fromisoformat(s.date).weekday()]
        lines += [
            f"[{'추천' if i == 0 else '다른 선택'}] {v['name']} ({c['kind']})",
            f"  일시: {s.date}({day}) {s.start}~{s.end}, {s.term}회차",
            f"  자리: {s.remaining}명 남음 / 필요한 자리 {need(cfg, v)}개",
            f"  대상: {v['target']} / 요금: {v['fee']}",
            f"  장소: {v['place']} / 문의: {v['phone']}",
        ]
        if c.get("deadline"):
            lines.append(f"  접수 마감: {c['deadline']}")
        lines += [f"  확인할 것: {n}" for n in v["notes"]]
        lines += [f"  예약하기: {c['url']}", ""]
    lines.append("자리는 그사이 찰 수 있습니다. 예약 확정은 위 주소에서 직접 해 주세요.")
    return "\n".join(lines)
