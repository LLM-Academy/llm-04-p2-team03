"""바로예약 응답을 공통 형식(Day, Slot)으로 바꾼다. 네트워크를 쓰지 않는다."""
import re
from dataclasses import dataclass, field
from datetime import date as _date

CLOSED = ("W", "H")  # 사이트가 휴무로 쓰는 값


@dataclass(frozen=True)
class Day:
    date: str
    remaining: int  # 사이트가 예약을 받지 않는 날은 0
    status: str = field(default="", compare=False)  # 열림, 마감, 휴무, 예약대기, 예약불가


@dataclass(frozen=True)
class Slot:
    date: str
    term: int
    start: str
    end: str
    remaining: int
    status: str = field(default="", compare=False)

    @property
    def key(self):
        return f"{self.date}#{self.term}"


def _status(left, open_, closed="예약불가"):
    """꽉 찬 것(마감)과 원래 예약을 받지 않는 것을 나눈다. 매진율에는 열림과 마감만 쓴다."""
    return closed if not open_ else "열림" if left > 0 else "마감"


def _int(value):
    return int(str(value).strip() or 0) if value is not None else 0


def city_days(rows):
    # ableCnt는 꽉 찬 날에도 3으로 나온다. 빈자리는 정원 - 신청 인원으로 계산한다.
    days = []
    for r in rows:
        open_ = r.get("holyday") not in CLOSED and r.get("dateYn") == "Y" and _int(r.get("ableCnt")) > 0
        left = max(_int(r["limit"]) - _int(r["applicantCnt"]), 0) if open_ else 0
        closed = "휴무" if r.get("holyday") in CLOSED else "예약불가"
        days.append(Day(r["dday"], left, _status(left, open_, closed)))
    return days


def city_slots(date, rows):
    slots = []
    for r in rows:
        open_ = r.get("timeYn") == "Y"
        left = max(_int(r["limit"]) - _int(r["applicantCnt"]), 0) if open_ else 0
        slots.append(Slot(date, _int(r["term"]), r["eduStarttime"], r["eduEndtime"], left, _status(left, open_)))
    return slots


def _reserved(date, r, order):
    """사회적 배려 대상자용 회차. 예약 화면은 그 요일(목요일)의 4번째까지를 일반 예약에서 숨기지만 응답에는 자리가 남은 것처럼 온다."""
    day = ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")[_date.fromisoformat(date).weekday()]
    return r.get("socCndrtTrprDayYn") == "Y" and day in (r.get("socCndrtTrprDay") or "") and order <= 4


def safety_slots(date, rows):
    slots = []
    for order, r in enumerate(rows, 1):
        # 휴관 회차이거나 학교 예약이 들어온 회차는 자리가 남아도 일반 예약을 받지 않는다.
        closed = r.get("timeYn") != "Y" or r.get("addHolyday") == "H" or _int(r.get("schlBookCnt")) > 0 or _reserved(date, r, order)
        left = 0 if closed else max(_int(r["psncpaCnt"]) - _int(r["applicntCnt"]), 0)
        slots.append(Slot(date, _int(r["cycl"]), r["bgngHr"], r["endHr"], left, _status(left, not closed)))
    return slots


# 키움뜰 회차 시간. 달력에는 회차 번호만 나온다. 2027년 1월부터 120분으로 늘었다 (2026-12-29 공지 https://www.gjicare.or.kr/notice/150).
# 시간이 또 바뀌면 여기와 supabase/functions/kids-watch/read.ts를 함께 고친다.
PLAY_HOURS = {1: ("09:30", "11:30"), 2: ("13:00", "15:00"), 3: ("15:30", "17:30")}
PLAY_HOURS_2026 = {1: ("10:00", "11:30"), 2: ("13:30", "15:00"), 3: ("15:30", "17:00")}


def play_slots(cells):
    slots = []
    for c in cells:
        seat, term = re.search(r"(\d+)\s*명\s*/\s*(\d+)\s*명", c["text"]), _int(c["term"])
        if not seat or term not in PLAY_HOURS:
            continue
        left = max(int(seat[2]) - int(seat[1]), 0)
        # 평일 1회차는 단체용이다. 예약마감 표시는 숫자보다 우선한다.
        group = term == 1 and _date.fromisoformat(c["date"]).weekday() != 5
        open_ = not group and (c["open"] or not left)
        slots.append(Slot(c["date"], term, *(PLAY_HOURS if c["date"] >= "2027" else PLAY_HOURS_2026)[term], left if open_ else 0, _status(left, open_)))
    return slots


def play_days(slots):
    left = {}
    for s in slots:
        left[s.date] = left.get(s.date, 0) + s.remaining
    return [Day(d, n, _status(n, True)) for d, n in left.items()]


def wood_slots(date, html):
    """목재놀이터와 나무 키트 날짜를 눌렀을 때 오는 회차 버튼. 쉬는 날은 버튼 없이 안내 글만 오거나 '영업휴일'이라고 적혀 온다.

    키트는 같은 시간에 교실이 둘 이상이다. 한 가족은 한 교실에 들어가므로 더하지 않고 가장 많이 남은 교실을 쓴다.
    """
    slots = {}
    for tag, label in re.findall(r"(<input\b[^>]*>)([^\x00]*?)(?=<input\b|$)", html):
        left = re.search(r'data-available="(\d+)"', tag)
        name = re.search(r'data-tmname="(\d+)회차\s*:\s*(\d\d:\d\d)\s*~\s*(\d\d:\d\d)"', tag)
        if left and name:
            n = int(left[1])
            # 자리가 남았는데 누를 수 없으면 예약을 받지 않는 회차다
            open_ = "영업휴일" not in label and (not n or not re.search(r"\sdisabled\b", tag))
            slot = Slot(date, int(name[1]), name[2], name[3], n if open_ else 0, _status(n, open_))
            old = slots.get(slot.start)
            if not old or (slot.remaining, slot.status == "마감") > (old.remaining, old.status == "마감"):
                slots[slot.start] = slot
    return [slots[k] for k in sorted(slots)]


def closed_days(rows):
    """빛고을에서 모든 회차가 휴관인 날. 달력에는 이런 날도 '마감'으로 나오지만 다 찬 것이 아니다.

    두 값은 휴관 회차를 뺀 평일·휴일 정원이라 둘 다 0이면 여는 회차가 없다.
    """
    return {r["dday"] for r in rows if "cyclExclGnrlPsncpaCnt" in r
            and _int(r["cyclExclGnrlPsncpaCnt"]) + _int(r.get("cyclExclGnrlHoliyPsncpaCnt")) == 0}


def rendered_days(cells, closed=()):
    """빛고을 달력에 표시된 글자(잔여 N / 마감 / 휴무 / 예약대기)를 읽는다."""
    days = []
    for c in cells:
        m = re.search(r"잔여\s*(\d+)", c["text"])
        word = re.search(r"마감|휴무|예약대기", c["text"])
        if m or word:
            left = int(m.group(1)) if m and not c["disabled"] else 0
            status = "예약불가" if c["date"] in closed and not left else word.group() if word else "열림" if left else "예약불가" if c["disabled"] else "마감"
            days.append(Day(c["date"], left, status))
    return days


def city_program(title):
    """'어린이 안전체험관 2027년 01월 교육'에서 (2027, 1)을 뽑는다. '12.월' 같은 오타도 받는다."""
    m = re.search(r"어린이\s*안전체험관\s*(\d{4})년\s*(\d{1,2})\s*\.?\s*월", title)
    return (int(m.group(1)), int(m.group(2))) if m else None


def birth_years(text):
    """'2020, 2021, 2022년생'에서 출생연도를 뽑는다."""
    m = re.search(r"((?:\d{4}\s*,\s*)*\d{4})\s*년생", text or "")
    return [int(y) for y in re.findall(r"\d{4}", m.group(1))] if m else []
