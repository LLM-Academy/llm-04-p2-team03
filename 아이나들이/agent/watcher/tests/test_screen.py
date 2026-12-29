import json
from datetime import date, datetime
from pathlib import Path

import pytest

from watcher import screen

HEAD = "조회시각,장소,날짜,회차,시작,끝,상태,남은자리\n"


def test_old_queries_and_full_slots_are_left_out(tmp_path):
    (tmp_path / "slots.csv").write_text(HEAD + "\n".join([
        "2026-12-25 22:39,bitgoeul_quake,2026-12-27,3,13:30,14:40,열림,20",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,3,13:30,14:40,열림,16",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,4,15:00,16:00,마감,0",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,,,,열림,50",
        "2026-12-25 22:39,city_hall,2026-12-27,1,10:00,11:00,열림,5",
    ]), encoding="utf-8-sig")
    out = screen.build(tmp_path, [], [], datetime(2026, 12, 25, 23, 5))
    # 장소마다 마지막 조회를 쓰므로 한 곳이 실패해도 그 장소의 이전 기록은 조회 시각과 함께 남는다.
    assert [(s["venue"], s["remaining"], s["checked"][-5:]) for s in out["slots"]] == [
        ("city_hall", 5, "22:39"), ("bitgoeul_quake", 16, "23:04")]
    assert out["days"][:3] == ["2026-12-26", "2026-12-27", "2026-12-28"]


def test_ages_are_read_as_current_grade():
    nxt = date.today().year + 1
    assert screen.ages("초등 1~3학년") == [7, 9]
    assert screen.ages("예비 초등 3학년~6학년") == [8, 11]
    assert screen.ages(f"초등 (초등 3 ~ 5학년 15명 (※ {nxt}년 기준))") == [8, 10]
    assert screen.ages("6~8세 아동") == [6, 8]
    assert screen.ages("가족") is None


@pytest.mark.parametrize("rule,day,closed", [
    ("2·4번째 일요일", "2026-12-27", True), ("2·4번째 일요일", "2027-01-03", False),
    ("월요일", "2026-12-27", False), ("월요일", "2026-12-28", True), (None, "2026-12-27", False)])
def test_cafe_closed_days(rule, day, closed):
    assert bool(screen.closed_reason({"status": "영업", "closed": rule}, day)) is closed


def test_cafe_under_repair_is_closed():
    assert screen.closed_reason({"status": "임시 휴관(공사)", "closed": "월요일"}, "2026-12-27") == "임시 휴관(공사)"


def test_reopened_only_after_full():
    rows = [dict(zip(["조회시각", "장소", "날짜", "회차", "상태"], r)) for r in [
        ("2026-12-25 22:00", "kiumtteul", "2026-12-26", "3", "마감"), ("2026-12-25 22:00", "kiumtteul", "2026-12-26", "2", "예약불가"),
        ("2026-12-25 22:00", "kiumtteul", "2026-12-26", "1", "마감"), ("2026-12-25 22:30", "kiumtteul", "2026-12-26", "1", "열림"),
        ("2026-12-25 22:30", "kiumtteul", "2026-12-26", "3", "열림"), ("2026-12-25 22:30", "kiumtteul", "2026-12-26", "2", "열림"),
        ("2026-12-25 23:00", "kiumtteul", "2026-12-26", "1", "마감"), ("2026-12-25 23:00", "kiumtteul", "2026-12-26", "3", "열림")]]
    assert screen.reopened(rows) == {("kiumtteul", "2026-12-26", "3"): "2026-12-25 22:30"}


def test_place_not_read_for_hours_is_not_shown_as_open(tmp_path):
    (tmp_path / "slots.csv").write_text(HEAD + "\n".join([
        "2026-12-25 12:00,city_hall,2026-12-27,1,10:00,11:00,열림,5",
        "2026-12-25 23:04,kiumtteul,2027-01-02,2,13:30,15:00,열림,7"]), encoding="utf-8-sig")
    out = screen.build(tmp_path, [], [], datetime(2026, 12, 25, 23, 5))
    assert [(s["venue"], s["url"]) for s in out["slots"]] == [("kiumtteul", screen.sites.PLAY)]


def test_science_ages():
    year = date.today().year
    assert screen.ages(f"6세({year - 5}년생), 7세({year - 6}년생)") == [5, 6]
    assert screen.ages("초등학교 5~6학년") == [11, 12]
    assert screen.ages("이전단계 수료생 또는 초등 3학년 이상") == [9, 12]
    assert screen.ages("초등 저학년 A반") == [7, 12]


def test_manual_program_is_never_called_open():
    manual = {"checked": "2026-12-25", "shows": [], "programs": [{"id": "acc:1", "library": "", "title": "", "target": "", "ages": None,
              "start": "2027-01-23", "end": "2027-01-31", "opens": "2027.01.05 10:00", "url": ""}]}
    status = lambda *t: screen.by_hand(manual, datetime(*t))[0]["status"]
    assert status(2027, 1, 5, 9) == "접수예정"
    assert status(2027, 1, 5, 10) not in ("접수예정", "접수중")


def test_full_day_that_reopens(tmp_path):
    path = tmp_path / "slots.csv"
    full = "2026-12-25 23:04,city_hall,2027-01-09,,,,마감,0\n2026-12-25 23:04,bitgoeul_quake,2027-01-09,3,13:30,14:40,예약불가,0"
    path.write_text(HEAD + full, encoding="utf-8-sig")
    out = screen.build(tmp_path, [], [], datetime(2026, 12, 25, 23, 5))
    assert [(s["venue"], s["start"]) for s in out["full"]] == [("city_hall", "")] and not out["slots"]
    assert out["venues"]["kiumtteul"]["ages"] == [2, 5] and all(out["full"][0][k] == v for k, v in out["venues"]["city_hall"].items())
    again = "\n2026-12-25 23:34,city_hall,2027-01-09,,,,열림,3\n2026-12-25 23:34,city_hall,2027-01-09,2,14:00,15:00,열림,3"
    path.write_text(HEAD + full + again, encoding="utf-8-sig")
    out = screen.build(tmp_path, [], [], datetime(2026, 12, 25, 23, 35))
    assert not out["full"] and [(s["venue"], s["remaining"], s["reopened"]) for s in out["slots"]] == [("city_hall", 3, "2026-12-25 23:34")]


def test_full_slot_is_listed_once():
    rows = [dict(zip(["조회시각", "장소", "날짜", "회차", "시작", "끝", "상태", "남은자리"], r)) for r in [
        ("t", "kiumtteul", "2026-12-26", "", "", "", "마감", "0"), ("t", "kiumtteul", "2026-12-26", "1", "10:00", "11:30", "마감", "0")]]
    assert [s["start"] for s in screen.slots(rows, "2026-12-26", "2026-12-31", full=True)] == ["10:00"]


def test_weekday_slots_stay_until_the_day_total_changes(tmp_path):
    path = tmp_path / "slots.csv"
    first = "2026-12-25 23:04,bitgoeul_quake,2026-12-29,,,,열림,20\n2026-12-25 23:04,bitgoeul_quake,2026-12-29,3,13:30,14:40,열림,20"
    left = lambda text: [s["remaining"] for s in (path.write_text(HEAD + text, encoding="utf-8-sig"), screen.build(
        tmp_path, [], [], datetime(2026, 12, 25, 23, 40)))[1]["slots"]]
    assert left(first + "\n2026-12-25 23:34,bitgoeul_quake,2026-12-29,,,,열림,20") == [20]
    # 합계가 바뀌었는데 회차를 못 열었으면 옛 숫자를 보여 주지 않는다.
    assert left(first + "\n2026-12-25 23:34,bitgoeul_quake,2026-12-29,,,,열림,5") == []
    assert left(first + "\n2026-12-25 23:34,bitgoeul_quake,2026-12-29,,,,마감,0") == []
    assert screen.last_opened(screen.load(path)) == {("bitgoeul_quake", "2026-12-29"): ("2026-12-25 23:04", 20)}


def test_ages_do_not_shift_at_new_year():
    from datetime import date
    dec, jan, mar = date(2026, 12, 26), date(2027, 1, 7), date(2027, 3, 2)
    for text, want in (("6~8세 어린이 15명 (2020, 2021, 2022년생)", [4, 6]), ("초등 1~3학년 (2017~2019년생)", [7, 9]), ("초등 3~5학년 (※ 2027년 기준)", [8, 10])):
        assert screen.ages(text, dec) == screen.ages(text, jan) == want
        assert screen.ages(text, mar) == [a + 1 for a in want]
    assert screen.born("6~8세 어린이 15명 (2020, 2021, 2022년생)") == [2020, 2022] and screen.born("초등 1~3학년") is None


def test_rules_say_ask_when_the_notice_is_unclear():
    kinds = lambda text: [r["kind"] for r in screen.rules(text)]
    assert kinds("6~8세 아동") == ["age_basis"] and kinds("6~8세 (2020~2022년생)") == [] and kinds("만 4~6세 미취학") == []
    assert kinds("초등 저학년 A반") == ["ask"] and kinds("초등 1~3학년") == []
    assert screen.rules("초등1~4학년 자녀와 부모님(2인 1팀)") == [{"kind": "team", "n": 2}]


def test_kinds_from_titles():
    assert screen.kinds("도란도란 새해 달력") == ["만들기"]
    assert screen.kinds("골 때리는 과학 독서 교실") == ["과학", "교육"]
    assert screen.kinds("토요가족체험") == []


def test_spots_say_what_to_ask_on_that_day():
    saved = json.loads((Path(screen.__file__).parent / "spots.json").read_text(encoding="utf-8"))
    got = {s["name"]: s for s in screen.spots(saved, ["2027-01-08", "2027-01-09"])}
    assert list(got["꿈나무사회복지관 실내놀이터"]["ask"]) == ["2027-01-09"] and list(got["광주솔로몬로파크 법놀이터"]["ask"]) == ["2027-01-08"]
    assert all(s["kinds"] and set(s["kinds"]) <= set(screen.KINDS) for s in got.values())
    assert all(set(v["kinds"]) <= set(screen.KINDS) for v in screen.sites.VENUES.values())


def test_spots_know_their_closed_days():
    saved = json.loads((Path(screen.__file__).parent / "spots.json").read_text(encoding="utf-8"))
    got = {s["name"]: s["closed"] for s in screen.spots(saved, ["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"])}
    assert len(got) == 11 and all(s["url"].startswith("https://") and s["how"] in ("예매", "현장") for s in saved["spots"])
    assert set(got["국립광주과학관 유아놀이터"]) == {"2027-01-01", "2027-01-04"} and got["우치동물원"] == {}
    assert set(got["꿈나무사회복지관 실내놀이터"]) == {"2027-01-01", "2027-01-03"}  # 공휴일과 일요일


def test_same_program_is_listed_once():
    p = lambda title, start: {"title": title, "start": start}
    listed = [p("[겨울 독서 교실] 골 때리는 과학", "2027-02-17")]
    assert screen.once(listed, [p("겨울 독서 교실 - 골 때리는 과학", "2027-02-17"), p("겨울 독서 교실 - 골 때리는 과학", "2027-02-20")]) == listed + [p("겨울 독서 교실 - 골 때리는 과학", "2027-02-20")]


def test_weekly_classes_are_left_out():
    row = lambda i, days: {"번호": i, "도서관": "곳", "제목": "제목", "대상": "초등", "일정": days, "접수기간": "", "상태": "접수중", "남은자리": "3", "남은대기": "", "조회시각": "2026-12-28 10:00"}
    got = screen.programs([row("science:1", "2027.01.09 ~ 2027.02.27"), row("science:2", "2027.01.12 ~ 2027.01.15"), row("seogu:3", "2027.01.10")], "2026-12-28", {})
    assert {p["id"] for p in got} == {"science:2", "seogu:3"}


def test_unread_programs_stay_without_seats(tmp_path):
    head = "조회시각,번호,도서관,제목,대상,일정,접수기간,상태,남은자리,남은대기\n"
    row = lambda at, i, apply, state, left: f"{at},{i},곳,제목,초등,2027.01.20,{apply},{state},{left},\n"
    path = tmp_path / "programs.csv"
    path.write_text(head + row("2026-12-28 10:00", "science:1", "2026.12.05 ~ 2027.01.03", "접수중", 4)
                    + row("2026-12-28 10:00", "science:2", "2027.01.05 ~ 2027.01.08", "접수예정", "")
                    + row("2026-12-28 10:00", "science:3", "2026.12.28 ~ 2027.01.08", "접수예정", "")
                    + row("2026-12-28 13:00", "seogu:1", "", "접수중", 2)
                    + row("2026-12-20 10:00", "old:1", "", "접수중", 2)
                    + row("2026-12-28 15:00", "gice:1", "", "접수중", 3), encoding="utf-8")
    got = {r["번호"]: r for r in screen.latest(path, lambda r: r["번호"].split(":")[0])}
    assert set(got) == {"science:1", "science:2", "science:3", "seogu:1", "gice:1"}  # 7일 넘은 곳만 뺀다
    assert got["science:1"]["상태"] == "신청 가능한지 누리집에서 확인 (12/28 10:00에 마지막으로 읽음)" and got["science:1"]["남은자리"] == ""
    assert got["science:2"]["상태"] == "접수예정"  # 접수가 아직 남은 것은 그대로
    assert got["science:3"]["상태"].startswith("신청 가능한지")  # 그사이 접수가 시작됐을 수 있다
    assert (got["seogu:1"]["상태"], got["seogu:1"]["남은자리"]) == ("접수중", "2")  # 3시간 안
