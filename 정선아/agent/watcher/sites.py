"""바로예약 화면을 열어 읽는다. 달 넘기기와 날짜 누르기만 하고 예약, 로그인은 하지 않는다."""
import re
from contextlib import contextmanager

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from . import parse

BASE = "https://www.gwangju.go.kr"
USER_AGENT = "gwangju-kids-watch/0.1 (student project; every 30 min)"
MAX_DAY_CLICKS = 12  # 한 장소에서 한 번에 회차까지 열어 볼 날짜 수
# 예약 신청, 로그인, 찜으로 가는 요청은 코드 실수로도 나가지 않게 막는다.
FORBIDDEN = re.compile(r"/reserve/(booking|safety)\.do|/login|/reserve/set")

VENUES = {
    "city_hall": {
        "kind": "city", "name": "시청 어린이 안전체험관", "target": "5~13세", "age": (5, 13), "fee": "무료",
        "place": "광주시청 1층", "phone": "062-613-5559",
        "notes": ["신청이 5명 미만이면 취소될 수 있음", "마스크와 양말 준비", "보호자도 인원에 넣는지 문의"],
    },
    "bitgoeul_sprout": {
        "kind": "safety", "category": "A", "name": "빛고을국민안전체험관 새싹안전",
        "target": "만 4~6세 미취학", "age": (4, 7), "in_school": False, "fee": "무료",
        "place": "북구 능안로 30번길 3", "phone": "062-606-4804~6",
        "notes": ["보호자도 인원에 포함", "시작 10분 뒤에는 입장 불가", "예약하려면 로그인이나 휴대폰 인증 필요"],
    },
    "bitgoeul_quake": {
        "kind": "safety", "category": "D", "name": "빛고을국민안전체험관 지진안전",
        "target": "초등학생 이상", "age": (7, 120), "in_school": True, "fee": "무료",
        "place": "북구 능안로 30번길 3", "phone": "062-606-4804~6",
        "notes": ["보호자도 인원에 포함", "시작 10분 뒤에는 입장 불가", "키와 몸무게 제한은 누리집에서 확인",
                  "예약하려면 로그인이나 휴대폰 인증 필요"],
    },
}


class SiteError(Exception):
    """차단, 대기 화면, 화면 구조 변경처럼 이번 조회를 믿을 수 없는 경우."""


@contextmanager
def browser_page():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        try:
            page = browser.new_page(user_agent=USER_AGENT, locale="ko-KR", timezone_id="Asia/Seoul")
            page.set_default_timeout(20000)
            page.on("dialog", lambda d: d.dismiss())
            page.route("**/*", _filter)
            yield page
        finally:
            browser.close()


def _filter(route):
    req = route.request
    if FORBIDDEN.search(req.url) or req.resource_type in ("image", "font", "media"):
        route.abort()
    else:
        route.continue_()


def _json_after(page, path, action):
    """action이 일으킨 path 응답을 받는다. 화면이 스스로 받는 응답을 읽을 뿐 따로 호출하지 않는다."""
    try:
        with page.expect_response(lambda r: r.url.split("?")[0].endswith(path)) as info:
            result = action()
            if result is not None and getattr(result, "status", 200) >= 400:
                raise SiteError(f"화면 응답 {result.status}")
        res = info.value
        if res.status != 200:
            raise SiteError(f"{path} 응답 {res.status}")
        data = res.json()
    except (PlaywrightError, ValueError) as e:
        raise SiteError(f"{path} 읽기 실패: {str(e).splitlines()[0]}") from e
    if data.get("error") != "N":
        raise SiteError(f"{path} 오류 응답")
    page.wait_for_timeout(400)  # 화면 표시를 기다리고, 요청 간격도 둔다
    return data


def _slots(page, path, days, wanted, to_slots):
    """원하는 날짜 중 자리가 있는 날만 회차까지 연다. (회차들, 확인한 날짜들, 상한 때문에 못 본 날짜들)"""
    slots, seen, skipped = [], [], []
    clicks = 0
    for day in days:
        if not wanted(day.date):
            continue
        if day.remaining > 0:
            if clicks == MAX_DAY_CLICKS:
                skipped.append(day.date)
                continue  # 확인하지 않은 날은 기록하지 않아 거짓 알림을 막는다
            clicks += 1
            data = _json_after(page, path, lambda: page.click(f'#cal_date a[data-dday="{day.date}"]'))
            slots += to_slots(day.date, data["list"])
        seen.append(day.date)
    return slots, seen, skipped


def read_city(page, wanted, months):
    list_url = f"{BASE}/reserve/bookingList.do?pageId=reserve44&searchCate1=B"
    _json_after(page, "/reserve/getBookingList.do", lambda: page.goto(list_url))
    items = page.eval_on_selector_all(".reserv_list > li", """els => els.map(e => ({
        code: e.querySelector('[data-bookingcode]')?.dataset.bookingcode,
        title: e.querySelector('.text p')?.innerText || '', text: e.innerText}))""")
    if not items:
        raise SiteError("예약 목록이 비어 있음")
    results = []
    for it in items:
        if parse.city_program(it["title"]) not in months or "접수중" not in it["text"]:
            continue
        url = f"{BASE}/reserve/bookingView.do?pageId=reserve44&searchCate1=B&bookingCode={it['code']}"
        data = _json_after(page, "/reserve/getBookingCalendarList.do", lambda: page.goto(url))
        days = parse.city_days(data["list"])
        slots, seen, skipped = _slots(page, "/reserve/getBookingCalendarTermList.do", days, wanted, parse.city_slots)
        m = re.search(r"접수기간.*?~\s*(\d{4}-\d\d-\d\d)\s*(\d\d:\d\d)", page.inner_text("body"), re.S)
        results.append({"url": url, "slots": slots, "seen": seen, "skipped": skipped, "days": days, "births": [],
                        "deadline": " ".join(m.groups()) if m else None})
    return results


def read_safety(page, category, wanted, months):
    url = f"{BASE}/reserve/safetyCalendar.do?ctgryCd={category}&typeCd=GNRL&pageId=reserve45"
    path = "/getSafetyCalendarList.do"
    data = _json_after(page, path, lambda: page.goto(url))
    births = parse.birth_years(data["safetyData"].get("dtlCn"))
    slots, seen, skipped, days = [], [], [], []
    for i, _ in enumerate(months):
        if i:
            _json_after(page, path, lambda: page.click(".nextMonth"))
        cells = page.eval_on_selector_all("#cal_date a[data-dday]", """els => els.map(a => ({
            date: a.dataset.dday, text: a.innerText, disabled: a.classList.contains('disable')}))""")
        month_days = parse.rendered_days(cells)
        s, d, k = _slots(page, "/getSafetyCalendarCyclList.do", month_days, wanted, parse.safety_slots)
        days += month_days
        slots += s
        seen += d
        skipped += k
    return [{"url": url, "slots": slots, "seen": seen, "skipped": skipped, "days": days,
             "births": births, "deadline": None}]
