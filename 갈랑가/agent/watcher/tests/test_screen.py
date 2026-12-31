import csv
import json
import re
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from watcher import outings, screen

HEAD = "조회시각,장소,날짜,회차,시작,끝,상태,남은자리\n"


def test_old_queries_and_full_slots_are_left_out(tmp_path):
    (tmp_path / "slots.csv").write_text(HEAD + "\n".join([
        "2026-12-25 22:39,bitgoeul_quake,2026-12-27,3,13:30,14:40,열림,20",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,3,13:30,14:40,열림,16",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,4,15:00,16:00,마감,0",
        "2026-12-25 23:04,bitgoeul_quake,2026-12-27,,,,열림,50",
        "2026-12-25 22:39,city_hall,2026-12-27,1,10:00,11:00,열림,5",
    ]), encoding="utf-8-sig")
    out = screen.build(tmp_path, [], datetime(2026, 12, 25, 23, 5))
    # 장소마다 마지막 조회를 쓰므로 한 곳이 실패해도 그 장소의 이전 기록은 조회 시각과 함께 남는다.
    assert [(s["venue"], s["remaining"], s["checked"][-5:]) for s in out["slots"]] == [
        ("city_hall", 5, "22:39"), ("bitgoeul_quake", 16, "23:04")]
    assert out["days"][:3] == ["2026-12-26", "2026-12-27", "2026-12-28"]


def test_ages_are_read_as_current_grade():
    nxt = screen.school_year(date.today()) + 1  # 1~2월에는 아직 지난해 학년이다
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
    out = screen.build(tmp_path, [], datetime(2026, 12, 25, 23, 5))
    assert [(s["venue"], s["url"]) for s in out["slots"]] == [("kiumtteul", screen.sites.PLAY)]


def test_science_ages():
    year = screen.school_year(date.today())
    assert screen.ages(f"6세({year - 5}년생), 7세({year - 6}년생)") == [5, 6]
    assert screen.ages("초등학교 5~6학년") == [11, 12]
    assert screen.ages("이전단계 수료생 또는 초등 3학년 이상") == [9, 12]
    assert screen.ages("초등 저학년 A반") == [7, 12]


def test_hand_written_program_is_never_called_open():
    row = db_row(프로그램="새해 달력", 화면묶음="신청 프로그램", 대상원문="초등 1~4학년 (2017~2020년생)", 요금="3만원", 시작일="2027-01-23", 종료일="2027-01-31", 신청주소="2027-01-05 10:00 접수 시작", 출처URL="https://www.accf.or.kr/main/product/detail/ko/450")
    (p,) = outings.programs(from_rows(row), datetime(2027, 1, 5, 9))
    assert (p["id"], p["status"], p["apply"], p["title"], p["born"]) == ("acc:450", "접수예정", "2027.01.05 10:00", "새해 달력 (3만원)", [2017, 2020])
    assert outings.programs(from_rows(row), datetime(2027, 1, 5, 10))[0]["status"] not in ("접수예정", "접수중") and outings.programs(from_rows(row), datetime(2027, 2, 1)) == []


def test_full_day_that_reopens(tmp_path):
    path = tmp_path / "slots.csv"
    full = "2026-12-25 23:04,city_hall,2027-01-09,,,,마감,0\n2026-12-25 23:04,bitgoeul_quake,2027-01-09,3,13:30,14:40,예약불가,0"
    path.write_text(HEAD + full, encoding="utf-8-sig")
    out = screen.build(tmp_path, [], datetime(2026, 12, 25, 23, 5))
    assert [(s["venue"], s["start"]) for s in out["full"]] == [("city_hall", "")] and not out["slots"]
    assert out["venues"]["kiumtteul"]["ages"] == [2, 5] and all(out["full"][0][k] == v for k, v in out["venues"]["city_hall"].items())
    again = "\n2026-12-25 23:34,city_hall,2027-01-09,,,,열림,3\n2026-12-25 23:34,city_hall,2027-01-09,2,14:00,15:00,열림,3"
    path.write_text(HEAD + full + again, encoding="utf-8-sig")
    out = screen.build(tmp_path, [], datetime(2026, 12, 25, 23, 35))
    assert not out["full"] and [(s["venue"], s["remaining"], s["reopened"]) for s in out["slots"]] == [("city_hall", 3, "2026-12-25 23:34")]


def test_full_slot_is_listed_once():
    rows = [dict(zip(["조회시각", "장소", "날짜", "회차", "시작", "끝", "상태", "남은자리"], r)) for r in [
        ("t", "kiumtteul", "2026-12-26", "", "", "", "마감", "0"), ("t", "kiumtteul", "2026-12-26", "1", "10:00", "11:30", "마감", "0")]]
    assert [s["start"] for s in screen.slots(rows, "2026-12-26", "2026-12-31", full=True)] == ["10:00"]


def test_weekday_slots_stay_until_the_day_total_changes(tmp_path):
    path = tmp_path / "slots.csv"
    first = "2026-12-25 23:04,bitgoeul_quake,2026-12-29,,,,열림,20\n2026-12-25 23:04,bitgoeul_quake,2026-12-29,3,13:30,14:40,열림,20"
    left = lambda text: [s["remaining"] for s in (path.write_text(HEAD + text, encoding="utf-8-sig"), screen.build(
        tmp_path, [], datetime(2026, 12, 25, 23, 40)))[1]["slots"]]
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
    assert screen.kinds("숲 산책") == ["자연"] and screen.kinds("미술관 나들이") == ["전시"] and screen.kinds("어린이 뮤지컬") == ["공연·영화"]
    assert screen.kinds("겨울 특강 북구종합체육관") == ["교육"] and screen.kinds("책 읽기 서구 문화의숲도서관") == ["교육"]


def test_kinds_are_the_same_words_everywhere():
    root = Path(screen.__file__).parents[2]
    words = lambda path, start: set(re.findall(r'"([^"]+)"', (root / path).read_text(encoding="utf-8").split(start, 1)[1].split("]", 1)[0])) - {"any"}
    assert words("web/talk.js", "const TYPES = [") == set(screen.KINDS)
    assert words("agent/supabase/functions/kids-ask/index.ts", 'kind: { type: "STRING", enum: [') == set(screen.KINDS)
    with (root.parent / "광주_나들이_DB" / "프로그램.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert {r["대표종류"] for r in rows} <= {*screen.KINDS, "미확인"} and {r["보조종류"] for r in rows} <= {*screen.KINDS, ""}


def test_facilities_say_what_to_ask_on_that_day():
    got = {s["name"]: s for s in outings.facilities(outings.read(), ["2027-01-08", "2027-01-09"])}
    assert list(got["꿈나무사회복지관 실내놀이터"]["ask"]) == ["2027-01-09"] and list(got["광주솔로몬로파크 법놀이터"]["ask"]) == ["2027-01-08"]
    assert all(s["kinds"] and set(s["kinds"]) <= set(screen.KINDS) for s in got.values())
    assert all(set(v["kinds"]) <= set(screen.KINDS) for v in screen.sites.VENUES.values())


def test_facilities_know_their_closed_days_and_ages():
    made = outings.facilities(outings.read(), ["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"])
    got, limits = {s["name"]: s["closed"] for s in made}, {s["name"]: s["ages"] for s in made}
    assert len(got) == 13 and all(s["url"].startswith("http") and s["how"] in ("예매", "현장") for s in made)
    assert set(got["국립광주과학관 유아놀이터"]) == {"2027-01-01", "2027-01-04"} and got["우치동물원"] == {}
    assert set(got["꿈나무사회복지관 실내놀이터"]) == {"2027-01-01", "2027-01-03"}  # 공휴일과 일요일
    assert limits["국립광주박물관 유아놀이터"] == [0, 2] and limits["ACC 유아놀이터 (시범운영)"] == [0, 3] and limits["국립광주과학관 유아놀이터"] == [2, 6] and limits["국립광주박물관 어린이박물관"] is None


def test_silent_holiday_is_asked_not_called_open():
    ask = lambda hours, rest: outings.calendar(hours, rest, outings.HOLIDAYS)("2027-01-01")
    assert ask("09:00~18:00", "수요일") == ("", "1월 1일에도 여는지")
    assert ask("평일 09:00~18:00, 공휴일 09:00~17:00", "첫째·셋째 일요일") == ("", "")  # 공휴일 시간이 적혀 있다
    assert ask("09:00~18:00", "없음(연중무휴)") == ("", "") and ask("09:00~18:00", "월요일, 1월 1일")[0] == "이날 휴관"
    assert outings.calendar("09:00~18:00", "수요일", outings.HOLIDAYS)("2027-01-02") == ("", "")


def test_any_row_can_say_what_to_ask_on_a_weekday():
    row = db_row(기간="상설", 물어볼요일="토일", 물어볼말="주말에도 여는지")
    (s,), _ = from_db(row)
    assert s["ask"] and all(date.fromisoformat(d).weekday() >= 5 for d, why in s["ask"].items() if "주말" in why)
    db = outings.read()
    fun = next(p for p in db[1] if p["화면이름"] == "펀노리터 광주점")
    fun.update(물어볼요일="화", 물어볼말="화요일에도 여는지")
    cafe = {c["name"]: c for c in outings.cafes(db, ["2027-01-04", "2027-01-05", "2027-01-06"])}["펀노리터 광주점"]
    assert list(cafe["closed"]) == ["2027-01-04"] and list(cafe["ask"]) == ["2027-01-05"]


def test_row_can_say_indoor_or_outdoor_when_the_place_kind_is_wrong():
    town, museum = {"운영처종류": "마을·거리·시장"}, {"운영처종류": "박물관·기념관·전시관"}
    assert outings.outside(db_row(), town) and not outings.outside(db_row(), museum)
    assert not outings.outside(db_row(실내외="실내"), town) and outings.outside(db_row(실내외="야외"), museum)


def test_wood_center_is_a_facility_not_a_seat_source():
    days = ["2027-01-01", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-09"]
    got = {s["name"]: s for s in outings.facilities(outings.read(), days)}
    for name, limit in (("동구목재문화센터 상상목재놀이터", [0, 8]), ("동구목재문화센터 나무 키트 만들기", [3, 99])):
        assert got[name]["ages"] == limit and got[name]["how"] == "예매" and set(got[name]["closed"]) == set(days[:3])
    assert not [v for v in screen.sites.VENUES if v.startswith("wood")]


def test_science_center_program_leaves_after_its_application_period():
    row = db_row(장소="국립광주과학관", 프로그램="AI 캠프", 화면묶음="신청 프로그램", 대상원문="초등학교 4~6학년", 시작일="2027-01-12", 종료일="2027-01-15", 신청주소="누리집 접수 2027-01-02~2027-01-03", 출처URL="https://www.sciencecenter.or.kr/kor/edu/index.do?mode=view&eduSEQ=2994")
    at = lambda *t: outings.programs(from_rows(row), datetime(*t))
    (p,) = at(2027, 1, 1, 9)
    assert (p["id"], p["status"], p["apply"], p["remaining"]) == ("science:2994", "접수예정", "2027.01.02 ~ 2027.01.03", None)
    assert at(2027, 1, 3, 9)[0]["status"] == "신청 가능한지 누리집에서 확인" and at(2027, 1, 4, 9) == []


def test_cafes_are_read_from_the_db():
    got = {c["name"]: c for c in outings.cafes(outings.read(), ["2027-01-10"])}
    assert len(got) == 9 and "챔피언 홈플러스 하남점" not in got and all(c["url"].startswith("http") and c["address"] and not c["address"].startswith(c["gu"]) for c in got.values())
    c = got["히어로플레이파크 광주점"]
    assert (c["weekend_2h_fee"], c["fee_from"], c["guardian_fee"], c["weekend_hours"], c["closed"]) == (21000, "후기 2026-10-18", 7000, "10:30~20:00", {})
    assert screen.closed_reason({"status": "", "closed": "2·4번째 일요일"}, "2027-01-10") == "2·4번째 일요일 휴무"
    assert got["바운스 광주 상무센터"]["closed"] and got["펀노리터 광주점"]["weekend_2h_fee"] is None and "1회" in got["펀노리터 광주점"]["fee_note"]


def test_show_dates_can_cross_the_new_year():
    row = db_row(프로그램="백설공주", 대표종류="공연·영화", 기간="기간 한정", 시작일="2026-12-31", 종료일="2027-01-05", **{"운영요일시간_또는_날짜": "12/31 12:00·14:00, 1/2 12:00·14:00·16:00, 1/5 12:00·14:00"})
    assert [(s["times"], s["days"]) for s in from_db(row)[1]] == [("12:00, 14:00", ["2026-12-31", "2027-01-05"]), ("12:00, 14:00, 16:00", ["2027-01-02"])]
    known = db_row(프로그램="렛잇고", 대표종류="공연·영화", 기간="기간 한정", 화면묶음="공연", 추천판정="확인 필요", 시작일="2027-01-30", 종료일="2027-01-30", **{"운영요일시간_또는_날짜": "1/30 14:00"})
    assert len(from_db(known)[1]) == 1 and from_db(db_row(화면묶음="주요 시설")) == ([], [])


def test_unknown_group_name_is_reported(capsys):
    outings.read()
    assert "화면묶음을 알 수 없어" not in capsys.readouterr().out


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


# 나들이 DB(CSV)를 화면 자료로 바꾸기 --------------------------------------------------------------
HOLIDAYS = ["2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-03-01"]


def db_row(**kw):
    return {"장소ID": "P1", "장소": "빛고을놀이관", "프로그램": "자유 놀이", "대표종류": "놀이", "보조종류": "", "기간": "상설", "신청방식": "자유 이용", "시작일": "", "종료일": "", "정원": "미확인", "대상원문": "누구나",
            "운영요일시간_또는_날짜": "09:00~18:00", "요금": "무료", "신청주소": "", "추천판정": "바로 가능", "판정이유": "", "조건": "", "출처URL": "https://a.kr", "확인일": "2026-12-29", "화면묶음": "", "화면이름": "", "물어볼요일": "", "물어볼말": "", "보호자요금": "", **kw}


def from_rows(*rows, rest="없음(연중무휴)"):
    return {"P1": {"장소ID": "P1", "장소": "빛고을놀이관", "운영처종류": "실내놀이터", "구": "북구", "주소": "북구 어디로 1", "전화": "062-123-4567", "휴관일": rest}}, list(rows), {}


def from_db(*rows, rest="없음(연중무휴)", later=None, first="2026-12-31", n=35, **kw):
    places = {"P1": {"장소ID": "P1", "장소": "빛고을놀이관", "운영처종류": "실내놀이터", "구": "북구", "전화": "062-123-4567", "휴관일": rest}}
    days = [(date.fromisoformat(first) + timedelta(days=i)).isoformat() for i in range(n)]
    return outings.build((places, list(rows), later or {}), days, HOLIDAYS, **kw)


@pytest.mark.parametrize("text, limits", [
    ("누구나", [0, 99]), ("미확인", None), ("", None), ("36개월 미만은 이용할 수 없음", [3, 99]), ("영유아~10세, 보호자와 함께", [0, 10]), ("24개월~만 6세 미취학", [2, 6]), ("13개월~미취학 아동", [1, 6]),
    ("48개월 이상 입장 가능하며 만 6세까지는 보호자 동반", [4, 99]), ("7세 이하 미취학", [0, 6]), ("초등학생 이상", [7, 99]), ("만 5세 이상, 만 5세~8세 미만은 보호자 동반", [5, 99]), ("나이 제한 안내 없음", [0, 99]), ("알 수 없는 문구", None)])
def test_db_ages(text, limits):
    assert outings.ages(text)[0] == limits


def test_db_ages_asks_when_only_a_child_price_is_written():
    assert outings.ages("성인·청소년·어린이")[1][0]["kind"] == "under" and outings.ages("성인·청소년·어린이·유아")[1] == []
    assert outings.ages("어린이(7세 이하)·청소년(초·중·고등학생)·성인") == ([0, 99], [])
    for text in ("유아 포함 한 자리에 최대 6명", "미성년자는 성인 보호자와 함께"):
        assert outings.ages(text) == ([0, 99], [])


@pytest.mark.parametrize("rest, hours, shut, opened", [
    ("매주 월요일, 1월 1일, 설날·추석", "09:00~18:00", ["2027-01-01", "2027-01-04", "2027-02-07"], ["2027-01-02", "2027-02-09"]),
    ("월요일(공휴일이면 다음 날)", "09:00~18:00", ["2027-01-04", "2027-02-10"], ["2027-01-05"]),
    ("첫째·셋째 일요일, 법정공휴일", "평일 06:00~22:00, 주말 09:00~18:00", ["2027-01-01", "2027-01-03", "2027-01-17"], ["2027-01-10", "2027-01-02"]),
    ("없음(연중무휴)", "평일 10:00~17:00", ["2027-01-02", "2027-01-03"], ["2027-01-04"]),
    ("없음(연중무휴)", "화~금 13:00~18:00, 주말 09:00~18:00", ["2027-01-04"], ["2027-01-05", "2027-01-09"]),
    ("3, 8, 13, 18, 23, 28일 열림", "일출~일몰", ["2027-01-02", "2027-01-04"], ["2027-01-03", "2027-01-08"]),
    ("없음(연중무휴)", "매월 1·3주 토요일 10:00~16:30", ["2027-01-09", "2027-01-04"], ["2027-01-02", "2027-01-16"]),
    ("둘째·넷째 월요일", "보통 오전 11시~오후 10시 - 금,토,일 오후 11시까지", ["2027-01-11"], ["2027-01-05"])])
def test_db_closed_days(rest, hours, shut, opened):
    (s,), _ = from_db(db_row(**{"운영요일시간_또는_날짜": hours}), rest=rest, n=45)
    assert [d for d in shut if d not in s["closed"]] == [] and [d for d in opened if d in s["closed"]] == []


def test_db_does_not_claim_open_when_the_closing_day_or_time_is_unknown():
    (s,), _ = from_db(db_row(**{"운영요일시간_또는_날짜": "미확인"}), rest="미확인")
    assert s["ask"]["2027-01-05"] == "쉬는 날, 이용할 수 있는 시간" and s["hours"] == "시간은 확인 필요"
    (s,), _ = from_db(db_row(), rest="시설 사정에 따라 다름")
    assert "쉬는 날" in s["ask"]["2027-01-05"]


def test_db_takes_ready_rows_and_rows_missing_only_the_age():
    rows = [db_row(프로그램="하나"), db_row(프로그램="둘", 추천판정="확인 필요", 판정이유="대상 나이 미확인", 대상원문="미확인"),
            db_row(프로그램="셋", 추천판정="확인 필요", 판정이유="1월 운영 미확인"), db_row(프로그램="넷", 추천판정="제외"), db_row(프로그램="다섯", 추천판정="공지 대기"), db_row(프로그램="스케이트 대여")]
    made, _ = from_db(*rows)
    assert [(s["what"], s["ages"]) for s in made] == [("하나", [0, 99]), ("둘", None)]


def test_db_dated_rows_show_only_on_their_days_and_past_ones_are_gone():
    made, _ = from_db(db_row(프로그램="하루", 기간="일회성", 시작일="2027-01-09", 종료일="2027-01-09"), db_row(프로그램="지난 것", 기간="일회성", 시작일="2026-12-20", 종료일="2026-12-20"), rest="미확인")
    assert [s["name"] for s in made] == ["하루"] and [d for d in made[0]["ask"]] == [] and len(made[0]["closed"]) == 34 and "2027-01-09" not in made[0]["closed"]


def test_db_leaves_out_what_the_screen_already_has():
    assert from_db(db_row(), names=["빛고을놀이관"]) == ([], [])
    show = db_row(프로그램="뮤지컬 백설공주", 대표종류="공연·영화", 기간="일회성", 시작일="2027-01-09", 종료일="2027-01-09", **{"운영요일시간_또는_날짜": "2027-01-09(토) 11:00, 14:00"})
    assert from_db(show, titles=[("백설공주", ["2027-01-09"])]) == ([], [])
    (made, shows) = from_db(show, titles=[("백설공주", ["2027-01-10"])])
    assert made == [] and (shows[0]["days"], shows[0]["times"]) == (["2027-01-09"], "11:00, 14:00")


def test_db_names_are_unique_and_never_say_there_are_seats():
    made, _ = from_db(db_row(프로그램="[로비] 만들기", 기간="일회성", 신청방식="예약", 시작일="2027-01-09", 종료일="2027-01-09"), db_row(프로그램="만들기", 기간="일회성", 시작일="2027-01-16", 종료일="2027-01-16"))
    assert len({s["name"] for s in made}) == 2 and [s["how"] for s in made] == ["예매", "현장"] and not any("remaining" in s for s in made)


def test_db_that_is_missing_or_changed_does_not_stop_the_screen(tmp_path):
    assert outings.read(tmp_path) == ({}, [], {})
    (tmp_path / "프로그램.csv").write_text("장소ID,이름\nP1,가\n", encoding="utf-8-sig")
    assert outings.read(tmp_path) == ({}, [], {})


def test_open_places_say_there_is_no_age_limit_instead_of_everyone():
    (s,), _ = from_db(db_row(대상원문="나이 제한 안내 없음"))
    assert s["ages"] == [0, 99] and s["target"] == "나이 제한 안내 없음" and s["rules"] == []


def test_the_real_db_can_be_read():
    days = [(date(2026, 12, 31) + timedelta(days=i)).isoformat() for i in range(35)]
    made, _ = outings.build(outings.read(), days, HOLIDAYS)
    assert len(made) > 50 and len({s["name"] for s in made}) == len(made) and all(s["what"] and set(s["kinds"]) <= set(screen.KINDS) for s in made)


def test_link_uses_the_first_of_many_sources():
    row = {"신청방식": "자유 이용", "신청주소": "예약 없이 방문", "출처URL": "https://a.kr/1 ; 나이: https://b.kr/2"}
    assert outings.url_of(row) == "https://a.kr/1"


def test_new_year_sunrise_events_are_places_to_visit_not_ticketed_shows():
    made, shows = outings.build(outings.read(), ["2027-01-01", "2027-01-02"], HOLIDAYS)
    got = {s["at"]: s for s in made if s["what"].startswith("2027년 해맞이")}
    assert set(got) == {"월산근린공원", "금당산 인공폭포 광장", "너릿재(옛길 정상)"} and not any("해맞이" in s["title"] for s in shows)
    assert all(s["outdoor"] and s["how"] == "현장" and list(s["closed"]) == ["2027-01-02"] for s in got.values())
