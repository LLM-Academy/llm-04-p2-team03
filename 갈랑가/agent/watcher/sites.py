"""바로예약, 키움뜰, 목재놀이터, 과학관 화면을 열어 읽는다. 달·쪽 넘기기와 날짜 누르기만 하고 예약, 로그인은 하지 않는다."""
import re
from contextlib import contextmanager

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from . import parse

BASE = "https://www.gwangju.go.kr"
USER_AGENT = "gwangju-kids-watch/0.1 (student project; every 30 min)"
MAX_DAY_CLICKS = 40  # 한 장소에서 한 번에 회차까지 열어 볼 날짜 수
# 예약 신청, 로그인, 찜으로 가는 요청은 코드 실수로도 나가지 않게 막는다.
FORBIDDEN = re.compile(r"/reserve/(booking|safety)\.do|/login|/reserve/set|/play_reservation|frm_ty=step[2-9]")
PLAY = "https://www.gjicare.or.kr/page/playground/play_list"
WOOD = "http://www.dgwoodculture.kr/bbs/content.php?co_id=fn_playground&frm_ty=step1"  # https는 없다
KIT = "http://www.dgwoodculture.kr/bbs/content.php?co_id=fn_kit"
KIT_DAYS = KIT + "&frm_ty=step1&kit_no=47"  # 남은 자리는 키트 종류와 상관없이 교실마다 하나라서 키트 하나의 달력만 연다
SCIENCE = "https://www.sciencecenter.or.kr"

# kinds: 부모가 "만들기 좋아해요"처럼 종류로 찾을 때 쓴다. screen.KINDS 가운데 하나 이상.
# rules: 우리 집 조건과 맞춰 볼 규정. home 광주에 사는 아이만, age_basis 만 나이인지 적혀 있지 않음, ask 안내에서 확인 못 해 물어봐야 하는 것(small이면 대부분의 아이는 걸리지 않는 것).
# guardian: 예약 인원에 보호자를 넣는지. True 넣음, False 아이만 셈, None 공식 안내에서 확인 못 함.
VENUES = {
    "city_hall": {
        "kind": "city", "kinds": ["안전체험"], "name": "시청 어린이 안전체험관", "target": "5~13세", "age": (5, 13), "fee": "무료",
        "guardian": None, "place": "광주시청 1층", "phone": "062-613-5559",
        "notes": ["신청이 5명 미만이면 취소될 수 있음", "마스크와 양말 준비", "보호자도 인원에 넣는지 문의"],
        "rules": [{"kind": "age_basis"}],
    },
    "bitgoeul_sprout": {
        "kind": "safety", "kinds": ["안전체험"], "category": "A", "name": "빛고을국민안전체험관 새싹안전",
        "target": "만 4~6세 미취학", "age": (4, 7), "in_school": False, "fee": "무료",
        "guardian": False, "place": "북구 능안로 30번길 3", "phone": "062-606-4804~6",
        "notes": ["아이만 예약하고 보호자는 인원에서 제외", "보호자는 새싹안전쉼터에서 대기", "시작 10분 뒤에는 입장 불가", "예약하려면 로그인이나 휴대폰 인증 필요"],
    },
    "bitgoeul_quake": {
        "kind": "safety", "kinds": ["안전체험"], "category": "D", "name": "빛고을국민안전체험관 지진안전",
        "target": "초등학생 이상", "age": (7, 120), "in_school": True, "fee": "무료",
        "guardian": True, "place": "북구 능안로 30번길 3", "phone": "062-606-4804~6",
        "notes": ["초등학생은 보호자도 함께 예약하고 입장", "시작 10분 뒤에는 입장 불가", "키와 몸무게 제한은 누리집에서 확인",
                  "예약하려면 로그인이나 휴대폰 인증 필요"],
        "rules": [{"kind": "ask", "text": "키와 몸무게 제한", "small": True}],
    },
}
# 지진안전과 대상·장소가 같은 나머지 체험. 안전인형극(I)과 이동안전차(J)는 1월 달력이 모두 휴무라 뺐다.
for _id, _category, _name in (("mountain", "B", "산악안전"), ("rain", "C", "호우안전"), ("living", "E", "생활안전"),
                              ("fire", "F", "화재안전"), ("first_aid", "G", "응급안전"), ("health", "H", "보건안전")):
    VENUES[f"bitgoeul_{_id}"] = {**VENUES["bitgoeul_quake"], "category": _category, "name": f"빛고을국민안전체험관 {_name}"}
VENUES["kiumtteul"] = {
    "kind": "play", "kinds": ["놀이"], "name": "키움뜰 실내놀이터", "target": "24개월~만 5세", "age": (2, 5), "fee": "아이 1명 2,000원",
    "guardian": None, "place": "광산구 첨단강변로 100 1층", "phone": "062-714-3635",
    "notes": ["보호자도 인원에 넣는지 문의", "시작 20분 안에 안 오면 이용 불가", "예약하려면 회원 가입 필요",
              "광주(통합시 관내) 아이만 이용"],
    "rules": [{"kind": "home"}],  # 보호자 1명이 맡는 아이 수와 예외는 house.py가 이용안내에서 읽는다
}
# 나이, 정원, 요금, 준비 사항은 예약 안내 화면에서 확인했다 (2026-12-28).
VENUES["wood_playground"] = {
    "kind": "wood", "kinds": ["놀이"], "calendar": WOOD, "slots": "/fn_playground/ajax.timesolt.php", "url": WOOD, "name": "동구 상상목재놀이터", "target": "만 8세 이하", "age": (0, 8), "fee": "6,000원 (보호자 1명 포함)",
    "guardian": True, "place": "동구 경양로 310 동구목재문화센터", "phone": "062-223-2381",
    "notes": ["정원 20명에 보호자도 포함", "보호자 동의서 작성", "아이나 보호자가 여럿이면 요금 문의", "감기나 고열이 있으면 이용 불가"],
}
# 나이(안내의 '난이도'), 요금, 시간은 키트체험 안내에서 확인했다 (2026-12-29).
VENUES["wood_kit"] = {
    "kind": "wood", "kinds": ["만들기"], "calendar": KIT_DAYS, "slots": "/content/ajax.place.timesolt.php", "url": KIT, "name": "동구목재문화센터 나무 키트 만들기",
    "target": "만 3세부터 (키트마다 다름)", "age": (3, 12), "fee": "키트마다 다름 (연필꽂이 10,000원)",
    "guardian": None, "place": "동구 경양로 310 동구목재문화센터", "phone": "062-223-2381",
    "notes": ["만든 것은 가져갈 수 있음", "가방키링 만 3~7세, 연필꽂이 만 6~10세, 2단 선반 만 9세부터", "먼저 키트를 고르고 날짜를 고름", "보호자 자리도 예약하는지 문의"],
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
        if not wanted(day):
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


def read(page, venue, wanted, months):
    if venue["kind"] == "city":
        return read_city(page, wanted, months)
    if venue["kind"] == "play":
        return read_play(page, wanted, months)
    if venue["kind"] == "wood":
        return read_wood(page, venue, wanted, months)
    return read_safety(page, venue["category"], wanted, months)


def read_play(page, wanted, months):
    """키움뜰은 달력 한 장에 회차별 신청 인원이 다 있어 날짜를 누르지 않는다."""
    days, slots = [], []
    try:
        page.goto(PLAY)
        for i, (y, m) in enumerate(months):
            if i:
                page.click('.js_ajax_body a[title="다음"]')
            page.wait_for_function("ym => document.querySelector('.js_ajax_body .is_date')?.innerText.trim() === ym",
                                   arg=f"{y}.{m:02d}")
            cells = page.eval_on_selector_all(".js_ajax_body .os_link", """els => els.map(e => ({date: e.dataset.date,
                term: e.dataset.date2, text: e.innerText, open: !!e.querySelector('.rs_ing')}))""")
            found = parse.play_slots(cells)
            slots += found
            days += parse.play_days(found)
            page.wait_for_timeout(400)
    except PlaywrightError as e:
        raise SiteError(f"키움뜰 달력 읽기 실패: {str(e).splitlines()[0]}") from e
    if not slots:
        raise SiteError("키움뜰 달력이 비어 있음")
    return [{"url": PLAY, "slots": [s for s in slots if wanted(s)], "seen": [d.date for d in days if wanted(d)],
             "skipped": [], "days": days, "births": [], "deadline": None}]


def read_wood(page, venue, wanted, months):
    """목재놀이터와 나무 키트. 달력에는 열린 날인지만 나와서, 열린 날을 하나씩 눌러 회차별 남은 자리를 읽는다.

    달력은 쉬는 공휴일과 몇 달 뒤 토요일까지 '예약마감'으로 표시한다. 정말 다 찬 날인지 알 수 없어 예약불가로 둔다.
    """
    days, slots, seen, skipped = [], [], [], []
    clicks = 0
    try:
        for y, m in months:
            res = page.goto(f"{venue['calendar']}&param_ym={y}-{m:02d}")
            if res.status >= 400:
                raise SiteError(f"화면 응답 {res.status}")
            cells = page.eval_on_selector_all("#calendar-area .date-item", """els => els.map(e => ({date: e.dataset.ymd,
                open: !e.disabled, full: e.classList.contains('btn-outline-danger')}))""")
            if not cells or any(not c["date"].startswith(f"{y}-{m:02d}-") for c in cells):
                raise SiteError("목재놀이터 달력이 비었거나 다른 달이 나옴")
            for c in cells:
                day = parse.Day(c["date"], 0, "예약불가")
                if not c["open"]:
                    days.append(day)
                    if c["full"] and wanted(day):
                        seen.append(day.date)
                    continue
                if not wanted(day):
                    continue
                if clicks == MAX_DAY_CLICKS:
                    skipped.append(day.date)
                    continue
                clicks += 1
                found = parse.wood_slots(day.date, _wood_day(page, venue["slots"], day.date))
                slots += found
                seen.append(day.date)
                days += parse.play_days(found) if any(s.status != "예약불가" for s in found) else [parse.Day(day.date, 0, "휴무")]
    except PlaywrightError as e:
        raise SiteError(f"목재놀이터 달력 읽기 실패: {str(e).splitlines()[0]}") from e
    if clicks and not slots:
        raise SiteError("목재놀이터 회차를 하나도 읽지 못함")
    return [{"url": venue["url"], "slots": slots, "seen": seen, "skipped": skipped, "days": days, "births": [], "deadline": None}]


def _wood_day(page, path, day):
    """날짜를 눌러 화면이 받는 회차 응답을 읽는다."""
    with page.expect_response(lambda r: path in r.url and day in r.url) as info:
        page.click(f'#calendar-area .date-item[data-ymd="{day}"]')
    try:
        data = info.value.json() if info.value.status == 200 else {}
    except ValueError:
        data = {}
    if data.get("error") or not data.get("html"):
        raise SiteError(f"목재놀이터 {day} 회차 응답 오류")
    page.wait_for_timeout(400)  # 요청 간격을 둔다
    return data["html"]


def science_pages(limit=10):
    """과학관 교육 목록. 첫 화면과 메뉴를 거쳐 사이트의 접속 대기열을 그대로 따른다. 마감만 나오는 쪽에서 멈춘다."""
    pages = []
    try:
        with browser_page() as page:
            page.goto(SCIENCE + "/")
            page.wait_for_url("**/kor/main.do*")
            page.eval_on_selector("a[href*='/kor/edu/index.do']", "e => e.click()")
            page.wait_for_selector(".program_thumb li")
            page.goto(SCIENCE + "/kor/edu/index.do?menuId=285&mode=list")
            for i in range(1, limit + 1):
                page.wait_for_selector(".program_thumb li")
                rows = page.eval_on_selector_all(".program_thumb > li", """els => els.map(e => ({
                    status: e.querySelector('.cate')?.innerText || '', title: e.querySelector('.title')?.innerText || '',
                    text: e.querySelector('.list')?.innerText || '', url: e.querySelector('a.view')?.getAttribute('href') || ''}))""")
                pages += rows
                more = page.query_selector(f"a[onclick*='linkPage({i + 1})']")
                if not more or all("마감" in r["status"] for r in rows):
                    break
                with page.expect_navigation():
                    more.click()
                page.wait_for_timeout(400)
    except PlaywrightError as e:
        raise SiteError(f"과학관 목록 읽기 실패: {str(e).splitlines()[0]}") from e
    return pages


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
            data = _json_after(page, path, lambda: page.click(".nextMonth"))
        cells = page.eval_on_selector_all("#cal_date a[data-dday]", """els => els.map(a => ({
            date: a.dataset.dday, text: a.innerText, disabled: a.classList.contains('disable')}))""")
        month_days = parse.rendered_days(cells, parse.closed_days(data.get("list") or []))
        s, d, k = _slots(page, "/getSafetyCalendarCyclList.do", month_days, wanted, parse.safety_slots)
        days += month_days
        slots += s
        seen += d
        skipped += k
    return [{"url": url, "slots": slots, "seen": seen, "skipped": skipped, "days": days,
             "births": births, "deadline": None}]
