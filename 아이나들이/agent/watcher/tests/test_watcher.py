import json
from contextlib import nullcontext
from datetime import date

import pytest

from watcher import __main__ as app
from watcher import core, parse, sites
from watcher.parse import Day, Slot

CFG = {"birth_years": [2021], "people": 3, "date_from": "2027-01-02", "date_to": "2027-01-31",
       "weekdays": ["토", "일"], "time_from": "10:00", "time_to": "18:00", "venues": ["city_hall", "bitgoeul_sprout"]}
TODAY = date(2026, 12, 25)


def city_row(**kw):
    return {"dday": "2027-01-09", "limit": 60, "applicantCnt": 60, "ableCnt": 3, "dateYn": "Y", **kw}


def test_full_city_day_is_full_even_if_ablecnt_is_3():
    assert parse.city_days([city_row()]) == [Day("2027-01-09", 0)]


@pytest.mark.parametrize("extra", [{"holyday": "H"}, {"holyday": "W"}, {"dateYn": "N"}])
def test_closed_city_day_with_zero_applicants_is_not_open(extra):
    assert parse.city_days([city_row(applicantCnt=0, **extra)])[0].remaining == 0


def test_city_day_with_cancellation():
    assert parse.city_days([city_row(applicantCnt=57)])[0].remaining == 3


def test_safety_slots_exclude_closed_and_school():
    row = {"cycl": 1, "bgngHr": "10:00", "endHr": "11:00", "psncpaCnt": 20, "applicntCnt": 5, "schlBookCnt": 0, "timeYn": "Y"}
    rows = [row, {**row, "addHolyday": "H"}, {**row, "schlBookCnt": 1}, {**row, "timeYn": "N"}]
    assert [s.remaining for s in parse.safety_slots("2027-01-02", rows)] == [15, 0, 0, 0]


def test_rendered_days():
    cells = [{"date": "d1", "text": "27 잔여 50", "disabled": False}, {"date": "d2", "text": "28 휴무", "disabled": True},
             {"date": "d3", "text": "29 마감", "disabled": True}, {"date": "d4", "text": "1", "disabled": True}]
    assert parse.rendered_days(cells) == [Day("d1", 50), Day("d2", 0), Day("d3", 0)]


def test_titles_and_birth_years():
    assert parse.city_program("어린이 안전체험관 2027년 01월  교육") == (2027, 1)
    assert parse.city_program("어린이 안전체험관 2026년 12.월 교육") == (2026, 12)
    assert parse.city_program("2027년 1월 어린이 이용시설 종사자 안전교육") is None
    assert parse.birth_years("미취학아동 *2020, 2021, 2022년생 출생자") == [2020, 2021, 2022]


def test_wanted_date_and_party_size():
    assert core.wanted_date(CFG, "2027-01-09", TODAY)
    assert not core.wanted_date(CFG, "2027-01-11", TODAY)  # 월요일
    assert not core.wanted_date(CFG, "2027-01-09", date(2027, 1, 9))  # 당일
    assert core.fits(CFG, Slot("2027-01-09", 1, "10:00", "11:00", 3), {})
    assert not core.fits(CFG, Slot("2027-01-09", 1, "10:00", "11:00", 2), {})


def test_all_children_must_be_eligible():
    sprout = sites.VENUES["bitgoeul_sprout"]
    assert core.eligible(sprout, CFG, [2020, 2021, 2022])[0]
    assert not core.eligible(sprout, {**CFG, "birth_years": [2021, 2017]}, [2020, 2021, 2022])[0]


def test_school_entry_is_in_march():
    sprout, quake = sites.VENUES["bitgoeul_sprout"], sites.VENUES["bitgoeul_quake"]
    born_2020 = {**CFG, "birth_years": [2020]}
    assert core.eligible(sprout, born_2020, [2020, 2021, 2022])[0]
    assert not core.eligible(quake, born_2020)[0]
    april = {**born_2020, "date_from": "2027-04-01"}
    assert not core.eligible(sprout, april, [2020, 2021, 2022])[0]
    assert core.eligible(quake, april)[0]


def test_day_limit_is_reported_and_unseen_days_are_not_recorded(monkeypatch):
    monkeypatch.setattr(sites, "MAX_DAY_CLICKS", 1)
    monkeypatch.setattr(sites, "_json_after", lambda *a: {"list": []})
    days = [Day("d1", 5), Day("d2", 5), Day("d3", 0)]
    assert sites._slots(None, "", days, lambda d: True, lambda d, r: []) == ([], ["d1", "d3"], ["d2"])


def test_compare_reports_only_changes():
    assert core.compare(None, {"a": ["a#1"]})[0] == [("현재 가능", "a#1")]
    assert core.compare({"a": ["a#1"]}, {"a": ["a#1"]})[0] == []
    assert core.compare({"a": []}, {"a": ["a#1"]})[0] == [("빈자리 발생", "a#1")]
    assert core.compare({"a": []}, {"b": ["b#1"]}) == ([("새로 열림", "b#1")], {"a": [], "b": ["b#1"]})


def test_unseen_day_is_not_announced_as_newly_opened():
    _, state = core.compare(None, {"a": []}, ["b"])
    assert state == {"a": [], "b": None}
    assert core.compare(state, {"b": ["b#1"]})[0] == [("현재 가능", "b#1")]
    assert core.compare({"b": ["b#1"]}, {}, ["b"])[1] == {"b": ["b#1"]}  # 전에 본 기록은 지우지 않는다


def test_reservation_and_login_requests_are_blocked():
    for path in ("/reserve/booking.do", "/reserve/safety.do", "/login.do?x=1", "/reserve/setBookingLike.do"):
        assert sites.FORBIDDEN.search(sites.BASE + path)
    for path in ("/reserve/bookingView.do", "/reserve/bookingList.do", "/reserve/safetyCalendar.do", "/getSafetyCalendarList.do"):
        assert not sites.FORBIDDEN.search(sites.BASE + path)


def test_months_cross_year():
    assert app.months_between(TODAY, "2027-01-31") == [(2026, 12), (2027, 1)]


def test_check_full_then_cancel_then_failure(monkeypatch, tmp_path):
    """꽉 참 -> 취소 자리 -> 같은 상태 -> 조회 실패 -> 회복 순서에서 알림은 한 번만 나간다."""
    cfg = {**CFG, "venues": ["city_hall"]}
    left = {"n": 0}

    def read(page, wanted, months):
        if left["n"] is None:
            raise sites.SiteError("화면 응답 403")
        slots = [Slot("2027-01-09", 2, "14:00", "15:00", left["n"])] if left["n"] else []
        return [{"url": "https://example.test", "slots": slots, "seen": ["2027-01-09"], "skipped": [], "births": [], "deadline": None}]

    monkeypatch.setattr(sites, "browser_page", lambda: nullcontext(None))
    monkeypatch.setattr(sites, "read_city", read)
    path = tmp_path / "state.json"
    run = lambda n: (left.update(n=n), app.check(cfg, path, TODAY))[1]

    assert run(0)[0] is None
    alert, _, _ = run(3)
    assert "빈자리 발생" in alert and "14:00~15:00" in alert and "2027-01-09(토)" in alert
    assert run(3)[0] is None
    before = path.read_text(encoding="utf-8")
    alert, _, failed = run(None)
    assert alert is None and failed == 1
    assert json.loads(path.read_text(encoding="utf-8")) == json.loads(before)
    assert run(3)[0] is None


def test_pick_shows_other_venue_as_alternative():
    c = lambda v, d: {"venue_id": v, "slot": Slot(d, 1, "10:00", "11:00", 5)}
    items = [c("b", "2027-01-02"), c("a", "2027-01-16"), c("a", "2027-01-09")]
    assert [(x["venue_id"], x["slot"].date) for x in core.pick(items, ["a", "b"])] == [
        ("a", "2027-01-09"), ("b", "2027-01-02"), ("a", "2027-01-16")]


def test_status_separates_full_from_closed():
    row = {"dday": "2027-01-09", "limit": 20, "applicantCnt": 20, "ableCnt": 3, "dateYn": "Y", "holyday": ""}
    days = parse.city_days([row, {**row, "holyday": "H"}, {**row, "applicantCnt": 15}, {**row, "dateYn": "N"}])
    assert [d.status for d in days] == ["마감", "휴무", "열림", "예약불가"]
    cells = [{"date": "d", "text": t, "disabled": x} for t, x in
             [("9 마감", True), ("9 휴무", True), ("9 잔여 4", False), ("9 잔여 4", True)]]
    assert [d.status for d in parse.rendered_days(cells)] == ["마감", "휴무", "열림", "예약불가"]


def test_day_with_every_session_closed_is_not_full():
    # 2026-12-29 지진안전(모두 휴관)과, 여는 회차가 있는데 다 찬 날
    rows = [{"dday": "2026-12-29", "cyclExclGnrlPsncpaCnt": 0, "cyclExclGnrlHoliyPsncpaCnt": 0},
            {"dday": "2026-12-27", "cyclExclGnrlPsncpaCnt": 0, "cyclExclGnrlHoliyPsncpaCnt": 40}]
    cells = [{"date": d, "text": "마감", "disabled": True} for d in ("2026-12-29", "2026-12-27")]
    assert [d.status for d in parse.rendered_days(cells, parse.closed_days(rows))] == ["예약불가", "마감"]


def test_guardian_takes_a_seat_only_where_counted():
    slot = Slot("2027-01-09", 1, "13:40", "14:40", 1)
    cfg = {"birth_years": [2021], "people": 2, "time_from": "10:00", "time_to": "18:00"}
    assert core.fits(cfg, slot, sites.VENUES["bitgoeul_sprout"])
    assert not core.fits(cfg, slot, sites.VENUES["bitgoeul_fire"]) and not core.fits(cfg, slot, sites.VENUES["city_hall"])


def test_once_keeps_failures_between_runs_and_rests_a_blocked_site(tmp_path, monkeypatch):
    calls, screens = [], []
    monkeypatch.setattr(app, "sources", lambda _: {"막힌 곳": lambda: calls.append("막힘") or (["실패"], 1),
                                                   "되는 곳": lambda: calls.append("됨") or (["확인"], 0)})
    monkeypatch.setattr(app, "make_screen", lambda data, out: screens.append(out) or 0)
    monkeypatch.setattr(app.keys, "load", lambda: {"GEMINI_API_KEY": ""})
    start = app.datetime(2026, 12, 28, 9, 0)
    for i in range(5):
        assert app.once(tmp_path / "slots.csv", tmp_path / "data.json", start + i * app.timedelta(minutes=30)) == 0
    assert calls.count("막힘") == 3 and calls.count("됨") == 5 and len(screens) == 5
    app.once(tmp_path / "slots.csv", tmp_path / "data.json", start + app.timedelta(hours=5))
    assert calls.count("막힘") == 4


def test_once_does_not_make_screen_when_nothing_was_read(tmp_path, monkeypatch):
    monkeypatch.setattr(app, "sources", lambda _: {"막힌 곳": lambda: (["실패"], 1)})
    monkeypatch.setattr(app, "make_screen", lambda *a: pytest.fail("화면 자료를 만들면 안 됨"))
    monkeypatch.setattr(app.keys, "load", lambda: {"GEMINI_API_KEY": ""})
    assert app.once(tmp_path / "slots.csv", tmp_path / "data.json") == 1


def test_once_runs_ai_only_when_due(tmp_path, monkeypatch):
    seen = []
    monkeypatch.setattr(app, "sources", lambda _: {"되는 곳": lambda: (["확인"], 0)})
    monkeypatch.setattr(app, "make_screen", lambda *a: 0)
    monkeypatch.setattr(app.keys, "load", lambda: {"GEMINI_API_KEY": "x"})
    monkeypatch.setattr(app, "find_daily", lambda data, due, now: (seen.append(now), now + app.FIND_EVERY)[1] if now >= due else due)
    start = app.datetime(2026, 12, 28, 9, 0)
    for hours in (0, 1, 25):
        app.once(tmp_path / "slots.csv", tmp_path / "data.json", start + app.timedelta(hours=hours))
    assert len(seen) == 2


def test_seats_for_social_care_are_not_open():
    row = {"bgngHr": "10:00", "endHr": "11:00", "psncpaCnt": 20, "applicntCnt": 0, "schlBookCnt": 0, "timeYn": "Y", "socCndrtTrprDay": "THU"}
    rows = [{**row, "cycl": n, "socCndrtTrprDayYn": "Y" if n < 4 else "N"} for n in range(1, 6)]
    assert [s.remaining for s in parse.safety_slots("2027-01-07", rows)] == [0, 0, 0, 20, 20]  # 목요일
    assert [s.remaining for s in parse.safety_slots("2027-01-08", rows)] == [20] * 5


WOOD_HTML = """<label><input type="radio" name="tm_id" data-available="0" data-tmname="1회차 : 10:00 ~ 11:30" value="7" disabled> 정원 마감</label>
<label><input type="radio" name="tm_id" data-available="3" data-tmname="2회차 : 13:00 ~ 14:30" value="8"
 autocomplete="off"> 예약 가능 (3명)</label>
<label><input type="radio" name="tm_id" data-available="5" data-tmname="3회차 : 15:30 ~ 17:00" value="9" disabled></label>"""


def test_wood_slots():
    slots = parse.wood_slots("2027-01-16", WOOD_HTML)
    assert [(s.term, s.start, s.end, s.remaining, s.status) for s in slots] == [
        (1, "10:00", "11:30", 0, "마감"), (2, "13:00", "14:30", 3, "열림"), (3, "15:30", "17:00", 0, "예약불가")]
    assert parse.wood_slots("2027-01-01", '<p class="text-danger">해당 일자는 영업휴일입니다.</p>') == []


KIT_HTML = """<label><input name="tm_id" data-available="0" data-tmname="1회차 : 10:00 ~ 12:00" disabled> 교실A <span>영업휴일</span></label>
<label><input name="tm_id" data-available="8" data-tmname="2회차 : 13:00 ~ 15:00"> 교실A 예약 가능</label>
<label><input name="tm_id" data-available="3" data-tmname="1회차 : 10:00 ~ 12:00"> 교실B 예약 가능</label>
<label><input name="tm_id" data-available="0" data-tmname="2회차 : 13:00 ~ 15:00" disabled> 교실B <span>정원 마감</span></label>
<label><input name="tm_id" data-available="0" data-tmname="3회차 : 15:00 ~ 17:00" disabled> 교실B <span>영업휴일</span></label>"""


def test_kit_uses_the_room_with_most_seats_and_knows_holidays():
    assert [(s.start, s.remaining, s.status) for s in parse.wood_slots("2027-01-16", KIT_HTML)] == [
        ("10:00", 3, "열림"), ("13:00", 8, "열림"), ("15:00", 0, "예약불가")]


def test_play_hours_change_in_2027():
    cell = lambda d: {"date": d, "term": "2", "text": "2회차(0명 / 20명)", "open": True}
    assert [(s.start, s.end) for s in parse.play_slots([cell("2026-12-31"), cell("2027-01-08")])] == [("13:30", "15:00"), ("13:00", "15:00")]


def test_wood_full_mark_counts_as_full_only_after_it_was_open(monkeypatch, tmp_path):
    """달력의 예약마감은 휴일에도 붙는다. 열린 것을 본 날만 마감으로 적고, 다시 열리면 새 자리로 본다."""
    path, state = tmp_path / "slots.csv", {"open": True}

    def read(page, venue, wanted, months):
        slots = [Slot("2027-01-09", 1, "10:00", "11:30", 4, "열림")] if state["open"] else []
        days = parse.play_days(slots) or [Day("2027-01-09", 0, "예약불가")]
        return [{"slots": slots, "days": [*days, Day("2027-01-23", 0, "예약불가")]}]

    class Clock(app.datetime):
        @classmethod
        def now(cls):
            return state["now"]

    monkeypatch.setattr(app, "datetime", Clock)
    monkeypatch.setattr(sites, "browser_page", lambda: nullcontext(None))
    monkeypatch.setattr(sites, "read_wood", read)
    for minute, open_ in ((0, True), (30, False), (59, True)):
        state.update(now=Clock(2026, 12, 25, 9, minute), open=open_)
        assert app.snapshot(path, ("wood",), today=TODAY)[1] == 0
    rows = [r for r in app.screen.load(path) if r["장소"] == "wood_playground"]
    assert [r["상태"] for r in rows if r["날짜"] == "2027-01-09" and not r["회차"]] == ["열림", "마감", "열림"]
    assert {r["상태"] for r in rows if r["날짜"] == "2027-01-23"} == {"예약불가"}
    assert ("wood_playground", "2027-01-09", "1") in app.screen.reopened(rows)


def test_wood_booking_step_is_blocked():
    assert not sites.FORBIDDEN.search(sites.WOOD + "&param_ym=2027-01")
    assert sites.FORBIDDEN.search(sites.WOOD.replace("step1", "step2"))
    assert sites.FORBIDDEN.search("http://www.dgwoodculture.kr/bbs/login.php")


def test_wood_counts_the_guardian():
    slot = Slot("2027-01-16", 1, "10:00", "11:30", 1)
    cfg = {"birth_years": [2021], "people": 2, "time_from": "10:00", "time_to": "18:00"}
    assert not core.fits(cfg, slot, sites.VENUES["wood_playground"])
