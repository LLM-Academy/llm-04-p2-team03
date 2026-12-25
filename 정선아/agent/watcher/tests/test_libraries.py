from datetime import date

import pytest

from watcher import keys, web
from watcher.libraries import Program, compare, is_open_child, parse_namgu, parse_seogu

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
