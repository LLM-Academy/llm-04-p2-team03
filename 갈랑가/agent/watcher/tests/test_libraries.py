from datetime import date

import pytest

from watcher import culture, keys, libraries, parse, web
from watcher.libraries import Program, compare, is_open_child, parse_gice, parse_namgu, parse_science, parse_seogu

NAMGU = """<li><div class="num">1</div><a href="/main/clturReq/1/read/2005" title="겨울독서교실 &lt;놀이&gt;">
<span class="cat02">청소년</span> 겨울독서교실</a><dl><dt>대상</dt><dd><span>초등</span> (1~3학년)</dd></dl>
<dl><dt>교육기간</dt><dd>2027.01.20 ~ 2027.01.22</dd></dl>
<p>신청 : 5/15</p><p>대기 : (0/8)</p><p class="stateB"><a>접수중</a></p></li>"""


def seogu(flag, seat, title="1/24(일) 생태체험"):
    return f"""<li class="sp-pitem lc-yellow"><span class="sp-pitem__lib">상록</span><a title="포스터 크게 보기">
<span class="sr-only">포스터 없음</span></a><h3 class="t"><a href="/course/1.kb?rsvp=RSVP_1">{title}</a></h3>
<li><b>대상</b><span>6~8세 아동</span></li><li><b>모집</b><span>{seat}</span></li>
<span class="sp-pitem__flag is-open"><i class="x"></i><span class="sr-only">{flag}</span></span></li>"""


def program(**kw):
    return Program(**{"id": "a", "library": "", "title": "겨울독서교실", "target": "초등", "when": "", "apply": "",
                      "status": "접수중", "remaining": 3, "waiting_left": None, "url": "", **kw})


def kinds(before, after):
    _, saved = compare(None, [before])
    return [k for k, _ in compare(saved, [after])[0]]


def test_parse_namgu():
    [p] = parse_namgu(NAMGU)
    assert (p.id, p.title, p.status, p.remaining, p.waiting_left) == ("namgu:2005", "겨울독서교실 <놀이>", "접수중", 10, 8)


def test_parse_seogu_reads_flag_not_poster_label():
    [p] = parse_seogu(seogu("접수중", "신청 8 / 정원 15명"), date(2026, 12, 25))
    assert (p.status, p.remaining, p.when) == ("접수중", 7, "2027.01.24")
    [p] = parse_seogu(seogu("대기자 접수중", "정원 마감 · 대기 6 / 10"))
    assert (p.status, p.remaining, p.waiting_left) == ("대기자접수", 0, 4)


def test_missing_seat_count_is_unknown_not_zero():
    [p] = parse_seogu(seogu("접수예정", "정원 15명"))
    assert p.remaining is None


def test_adult_and_closed_programs_are_left_out():
    assert is_open_child(program())
    assert not is_open_child(program(title="시 창작", target="성인"))
    assert not is_open_child(program(status="종료"))


def test_compare_events():
    full, waiting = program(remaining=0), program(status="대기자접수", remaining=0, waiting_left=0)
    assert [k for k, _ in compare(None, [program()])[0]] == ["신청 가능"]
    assert kinds(program(status="접수예정"), program()) == ["접수 시작"]
    assert kinds(full, program(remaining=1)) == ["빈자리 발생"]
    assert kinds(waiting, program(remaining=1)) == ["빈자리 발생"]
    assert kinds(waiting, program(status="대기자접수", remaining=0, waiting_left=1)) == ["대기 자리 발생"]
    assert kinds(program(), program(remaining=2)) == []
    assert kinds(program(id="b"), program()) == ["새 프로그램"]


def test_kopis_rows_and_error_code():
    assert keys.parse_shows("<dbs><db><mt20id>P1</mt20id><prfnm>공연</prfnm></db></dbs>")[0]["prfnm"] == "공연"
    assert keys.parse_shows("<dbs/>") == []
    with pytest.raises(web.FetchError):
        keys.parse_shows("<dbs><db><returncode>02</returncode></db></dbs>")


def test_festivals_keep_only_gwangju():
    def body(items):
        return '{"response":{"header":{"resultCode":"0000"},"body":{"items":%s}}}' % items
    rows = keys.parse_festivals(body('{"item":[{"addr1":"전남광주통합특별시 동구 1"},{"addr1":"전남광주통합특별시 여수시 1"},'
                                     '{"addr1":"경기도 광주시 1"}]}'))
    assert len(rows) == 1
    assert keys.parse_festivals(body('""')) == []
    with pytest.raises(web.FetchError):
        keys.parse_festivals("SERVICE_KEY_IS_NOT_REGISTERED_ERROR")


def test_parse_gice_waiting_means_not_open_yet():
    [p] = parse_gice("""<a onclick="move_view('1655'); return false;">(1월 14일, 초저B)겨울방학 특별프로그램</a>
        </td><td>2027-01-06 ~ 2027-01-08</td> <td>3 / 16</td> <td> <span class="state wait">접수대기</span> </td>""", date(2026, 12, 25))
    assert (p.id, p.title, p.target, p.when) == ("gice:1655", "겨울방학 특별프로그램", "초등 저학년 B반", "2027.01.14")
    assert (p.status, p.remaining, p.apply) == ("접수예정", 13, "2027.01.06 ~ 2027.01.08")


def test_parse_science_drops_group_classes():
    row = {"status": "접수예정", "title": "[개인교육] [코딩 교실] [1기] 브릭 코딩 주니어 [토요일반]", "url": "/kor/edu/index.do?mode=view&eduSEQ=3006",
           "text": "교육기간 2027년 01월 09일 ~ 2027년 02월 27일 교육시간 10:00-11:50 접수기간 2027년 01월 02일 ~ 2027년 01월 07일 "
                   "모집대상 초등 1학년 ~ 4학년 (10명) 교육비 140,000원"}
    [p] = parse_science([row, {**row, "title": "[단체교육] 직업탐구"}])
    assert (p.id, p.title, p.target) == ("science:3006", "브릭 코딩 주니어 [토요일반] (140,000원)", "초등 1학년 ~ 4학년")
    assert (p.when, p.apply, p.remaining) == ("2027.01.09 ~ 2027.02.27", "2027.01.02 ~ 2027.01.07", None)


def test_play_slots_leave_out_group_time_and_trust_closed_label():
    cell = lambda day, term, text, open_: {"date": day, "term": term, "text": text, "open": open_}
    got = parse.play_slots([cell("2026-12-26", "1", "1회차(20명 / 20명)", False), cell("2026-12-26", "3", "3회차(19명 / 20명)", True),
                            cell("2026-12-29", "1", "1회차(11명 / 30명)", True), cell("2026-12-29", "2", "2회차(3명 / 20명)", False)])
    assert [(s.start, s.remaining, s.status) for s in got] == [
        ("10:00", 0, "마감"), ("15:30", 1, "열림"), ("10:00", 0, "예약불가"), ("13:30", 0, "예약불가")]


def test_exhibitions_leave_out_seoul():
    item = """<a href="/pj/pjExhibit.php?a=1&amp;eSeq=9"><div class="slide_info"><span class="title">어린이갤러리</span><ul class="list_info">
        <li><span>· 기간</span><p>2026.03.31 ~ 2026.12.31</p></li><li><span>· 장소</span><p>%s</p></li></ul></div></a>"""
    [e] = culture.parse_exhibitions(item % "G&amp;J갤러리" + item % "어린이미술관")
    assert (e["place"], e["end"], e["url"][-6:]) == ("어린이미술관", "2026-12-31", "eSeq=9")


def test_birth_years_are_read_from_the_detail_page(monkeypatch):
    p = lambda target, status="접수중": libraries.Program("seogu:1", "서구", "생태체험", target, "", "", status, 6, None, "https://x")
    opened = []
    monkeypatch.setattr(web, "get", lambda url: opened.append(url) or "<p>○ 장소 : 1층</p><p>○ 대상 : 6~8세 어린이 15명 (2020, 2021, 2022년생)</p><p>○ 내용</p>")
    monkeypatch.setattr(libraries, "_details", {})
    assert libraries.exact_target(p("6~8세 아동")).target == libraries.exact_target(p("6~8세 아동")).target == "6~8세 어린이 15명 (2020, 2021, 2022년생)"
    assert len(opened) == 1
    assert libraries.exact_target(p("초등 1~3학년")).target == "초등 1~3학년" and libraries.exact_target(p("6~8세 아동", "종료")).target == "6~8세 아동"
    assert len(opened) == 1
