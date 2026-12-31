import base64
import json
from datetime import date, datetime

import httpx2
import pytest
from google import genai
from google.genai import types

from watcher import __main__ as cli, finder, web

PLACE = {"id": "x", "name": "시험 미술관", "start": "https://a.kr/list"}
ROBOTS = "User-agent: *\nDisallow: /secret/\nDisallow: /*searchmode=*\n"
DETAIL = "<h1>새해 그림 교실</h1><p>대상: 초등 1~3학년</p><p>일시: 2027. 1. 9.(토) 10:00</p><p>접수: 2027. 1. 5. 09:00 ~ 1. 7. 18:00</p><p>보호자 1명 동반</p>"
WEB = {"/robots.txt": ROBOTS, "/list": '<a href="/view?n=1">새해 그림 교실</a><a href="/member/login">로그인</a><a href="https://b.kr/">밖</a><a href="/secret/1">비밀</a>', "/view?n=1": DETAIL}
GOOD = dict(title="새해 그림 교실", from_image=0, spot="", url="https://a.kr/view?n=1", target_quote="초등 1~3학년", born_from=0, born_to=0, age_from=0, age_to=0, grade_from=1, grade_to=3,
            when_quote="2027. 1. 9.(토) 10:00", start="2027-01-09", end="2027-01-09", days="", apply_quote="2027. 1. 5. 09:00 ~ 1. 7. 18:00",
            apply_from="2027-01-05 09:00", apply_to="2027-01-07 18:00", full=False, guardian_quote="보호자 1명 동반", fee_quote="", why="초등 대상")
NOW = datetime(2026, 12, 26, 8, 0)


def site(place=PLACE, pages=WEB):
    def fetch(url):
        path = url.removeprefix("https://a.kr")
        if path not in pages:
            raise web.FetchError("응답 404")
        return pages[path]
    return finder.Site(place, fetch, 0)


def test_robots_rules():
    r = finder.rules(ROBOTS)
    assert finder.permitted(r, "/view?n=1") and not finder.permitted(r, "/secret/1") and not finder.permitted(r, "/a?searchmode=1")
    r = finder.rules("User-agent: *\nDisallow: /\nAllow: /open/\n\nUser-agent: Googlebot\nAllow: /\n")
    assert finder.permitted(r, "/open/1") and not finder.permitted(r, "/other")
    assert not finder.permitted(finder.rules("User-agent: gwangju-kids-watch\nDisallow: /\n\nUser-agent: *\nAllow: /"), "/x")


def test_only_allowed_pages_are_offered_and_opened():
    s = site()
    assert s.open(PLACE["start"])["links"] == [("https://a.kr/view?n=1", "새해 그림 교실")]
    for bad in ("https://b.kr/", "http://a.kr/list", "https://a.kr/secret/1", "https://a.kr/member/login", "file:///c:/x"):
        with pytest.raises(web.FetchError):
            s.open(bad)
    with pytest.raises(web.FetchError, match="규칙"):
        site(pages={"/robots.txt": "<html>차단되었습니다</html>", "/list": ""}).open(PLACE["start"])


def test_site_without_https_stays_on_its_own_address():
    pages = {"http://a.kr/robots.txt": "User-agent: *\nDisallow: /adm/", "http://a.kr/list": '<a href="/view/1">방학 특강</a> <img src="/p.jpg"> <a href="https://a.kr/x">x</a>'}
    s = finder.Site({"start": "http://a.kr/list"}, pages.__getitem__, 0)
    page = s.open("http://a.kr/list")
    assert page["links"] == [("http://a.kr/view/1", "방학 특강")] and page["pictures"][0]["src"] == "http://a.kr/p.jpg"
    assert s.refuse("https://a.kr/x") and s.refuse("http://b.kr/x") and s.refuse("http://a.kr/adm/1")


def test_every_poster_of_a_notice_is_asked_for():
    s = site()
    s.pages = {"https://a.kr/list": {"links": [("https://a.kr/view?n=1", "1학기 회원모집")], "thin": False, "shown": []},
               "https://a.kr/view?n=1": {"links": [], "thin": True, "shown": [{}, {}, {}]}}
    s.read_images = {("https://a.kr/view?n=1", 1): 9}
    assert finder.unread(s) == ["1학기 회원모집 | https://a.kr/view?n=1 | 읽지 않은 그림 2, 3번"]
    s.read_images |= {("https://a.kr/view?n=1", n): 9 for n in (2, 3)}
    assert finder.unread(s) == []


def test_preschool_seven_is_not_first_grade():
    p = {"born_from": 0, "age_from": 7, "age_to": 0, "grade_from": 0, "grade_to": 6}
    assert finder.scale({**p, "target_quote": "7세~초등6"}, date(2026, 12, 28)) == [6, 12]
    assert finder.scale({**p, "age_from": 0, "grade_from": 1, "target_quote": "5세~초등"}, date(2026, 12, 28)) == [5, 12]
    assert finder.scale({**p, "age_from": 0, "grade_from": 4, "grade_to": 4, "target_quote": "초4이상"}, date(2026, 12, 28)) == [10, 12]
    assert finder.target("키즈 발레 | 홍길동 | 5세~초등 | 20명 | 월 3만원", "키즈 발레") == "5세~초등"
    assert finder.target("초4이상 13:00-13:50 20명 (교재비 1만원)", "사회교실") == "초4이상" and finder.target("초등학교 4~6학년 (2015년생~2017년생)", "x") == "초등학교 4~6학년 (2015년생~2017년생)"
    assert finder.scale({**p, "grade_from": 1, "target_quote": "초등학생 대상 수업입니다.(7살 미취학아동 수강 불가)"}, date(2026, 12, 28))[0] == 7


def test_dates_must_be_written_in_the_quote():
    d = date
    assert finder.dated(d(2027, 1, 26), "1월 26일(화) ~ 28일(목) 10:00", False)
    assert finder.dated(d(2027, 1, 28), "1월 26일(화) ~ 28일(목) 10:00", True)
    assert finder.dated(d(2027, 1, 9), "2027-01-09", False)
    assert not finder.dated(d(2027, 1, 10), "1월 26일(화) ~ 28일(목) 10:00", True)
    assert not finder.dated(d(2027, 1, 28), "1월 26일(화) ~ 28일(목)", False)


def test_month_written_apart_and_scattered_days():
    text = "<h1>토요가족체험</h1> 대상: 3~5세 유아. 가족체험(12월) 토: 12일 가족체험(1월) 운영일 토: 9일, 23일 화: 5일"
    s = site(pages={**WEB, "/view?n=1": text})
    s.open(GOOD["url"])
    p = {**GOOD, "title": "토요가족체험", "target_quote": "3~5세 유아", "age_from": 3, "age_to": 5, "grade_from": 0, "grade_to": 0, "guardian_quote": "",
         "when_quote": "토: 9일, 23일", "end": "2027-01-23", "days": "2027-01-09, 2027-01-23", "apply_quote": "", "apply_from": "", "apply_to": ""}
    check = lambda **c: finder.problem({**p, **c}, s.pages, NOW.date())
    assert check() == "" and finder.meets(p) == ["2027-01-09", "2027-01-23"]
    assert "월과 일" in check(start="2027-02-09") and "days" in check(days="2027-01-09, 2027-01-16, 2027-01-23")
    assert "days" in check(days="2027-01-09")


def test_weekly_classes_stay_off_the_screen(tmp_path):
    def shown(**more):
        (tmp_path / "found.json").write_text(json.dumps({"x": {"checked": "2027-01-04 08:00", "programs": [{**GOOD, "apply_from": "", "apply_to": "", "place": "시험", **more}]}}), encoding="utf-8")
        return len(finder.programs(tmp_path, datetime(2027, 1, 4, 9, 0)))

    assert shown(start="2027-01-05", end="2027-01-05") == shown(start="2027-01-05", end="2027-01-08") == 1  # 하루 체험과 며칠짜리 캠프
    assert shown(start="2027-01-05", end="2027-01-26", days="2027-01-05, 2027-01-12, 2027-01-19, 2027-01-26") == 1  # 하루씩 골라 가는 체험
    assert shown(start="2027-01-05", end="2027-02-26", when_quote="1. 5. ~ 2. 26.") == 0
    assert shown(start="2027-01-05", end="") == shown(start="", end="", apply_to="2027-01-10") == 0  # 언제 끝나는지, 언제 하는지 모름


def test_class_with_only_a_first_day():
    p = {**GOOD, "end": "", "when_quote": "1. 4.(월) 매주 월·수 16:00", "start": "2027-01-04", "apply_from": "", "apply_to": ""}
    assert finder.meets({**p, "end": "2027-01-12"}) == ["2027-01-04", "2027-01-06", "2027-01-11"]


def test_reading_posts_is_allowed_but_writing_is_not():
    s = site()
    s.load_rules()
    assert s.refuse("https://a.kr/board?act=read&write_id=3") == "" and s.refuse("https://a.kr/board?act=write")


def test_embedded_pictures_are_dropped():
    page = finder.read('<p>모집</p>&lt;img src="data:image/png;base64,' + "A" * 9999, "https://a.kr/")
    assert page["text"].strip() == "모집"


PNG = b"\x89PNG\r\n\x1a\n" + bytes(9000)
INLINE = "data:image/png;base64," + base64.b64encode(PNG).decode()
LOGO = '<img src="/logo.png" alt="로고">'
POSTER = {**WEB, "/list": WEB["/list"] + LOGO,
          "/view?n=1": f'{LOGO}<h1>겨울특강 모집</h1><p>조회수 8</p><img src="{INLINE}" alt="" /><img class="b" src="/up/2.jpg" alt="시간표"><img src="https://b.kr/x.png"><img src="data:image/png;base64,AAAA">'}
READ = ("read_image", {"url": GOOD["url"], "number": 1, "why": "글이 없음"})
SEEN = dict(GOOD, title="주니어 배드민턴", from_image=1, target_quote="초등생 및 중등생 각 12명", grade_from=1, grade_to=6, age_to=12, when_quote="(화.목) 1부 15:00~15:50", start="", end="",
            apply_quote="모집기간 2026.12.28.(월) ~ 12.31.(목)", apply_from="2026-12-28", apply_to="2026-12-31", guardian_quote="", fee_quote="월 8만원")


def test_only_body_pictures_are_offered_and_read():
    s = site(pages=POSTER)
    s.open(PLACE["start"])
    page = s.open(GOOD["url"])
    assert [p["name"] for p in page["shown"]] == ["대체 글: 없음 | 바로 앞 글: 겨울특강 모집 조회수 8", "대체 글: 시간표 | 바로 앞 글: 없음"]
    assert "base64" not in finder.shown(page) and "1번 | 대체 글: 없음" in finder.shown(page)
    assert s.image(GOOD["url"], 1) == ("image/png", base64.b64encode(PNG).decode())
    for number, why in ((1, "이미"), (2, "저장해"), (3, "번호"), (0, "번호")):
        with pytest.raises(web.FetchError, match=why):
            s.image(GOOD["url"], number)
    s.fetch_image = lambda url: b"<html>"
    with pytest.raises(web.FetchError, match="종류"):
        s.image(GOOD["url"], 2)
    s.fetch_image = lambda url: b"\xff\xd8\xff" + bytes(finder.MAX_PICTURE_BYTES)
    with pytest.raises(web.FetchError, match="너무 큼"):
        s.image(GOOD["url"], 2)


def test_unread_poster_and_rejected_answers_are_questioned_once(tmp_path):
    pages = {**POSTER, "/list": POSTER["/list"].replace("새해 그림 교실", "겨울특강 모집")}
    ai = FakeGoogle([OPEN], [], [READ], [("save_program", SEEN), ("finish", {})])
    assert "1개를 찾음" in finder.run(tmp_path / "a", ai, [PLACE], NOW, lambda p: site(p, pages))[0][0]
    assert "read_image" in ai.sent[2]["input"][-1]["content"][0]["text"] and "본문 글이 거의 없고" in ai.answers[0]
    # 보고도 하나도 못 담고 끝내면 실패로 보고 이전 결과를 지키지만, 끝난 것이라 못 담은 것은 정상이다.
    late = {**GOOD, "start": "2027-01-10", "end": "2027-01-10"}
    lines, failed = finder.run(tmp_path / "b", FakeGoogle([OPEN], [("save_program", late)]), [PLACE], NOW, site)
    assert failed and "담지 못함" in lines[0]
    assert not finder.run(tmp_path / "c", FakeGoogle([OPEN], [("save_program", GOOD)]), [PLACE], datetime(2027, 1, 20, 8, 0), site)[1]


def test_rejection_shows_what_follows_the_quote():
    s = site(pages={**WEB, "/view?n=1": DETAIL.replace("2027. 1. 9.(토) 10:00", "매주 토 10:00 1. 9. 20명")})
    s.open(GOOD["url"])
    p = {**GOOD, "when_quote": "매주 토 10:00"}
    assert "매주 토 10:00 1. 9. 20명" in finder.problem(p, s.pages, NOW.date())
    text = s.pages[GOOD["url"]]["text"]
    p["when_quote"] = finder.widen(p, text)  # 바로 옆 칸의 날짜는 코드가 이어 붙인다
    assert "1. 9." in p["when_quote"] and finder.problem(p, s.pages, NOW.date()) == ""
    assert finder.widen({**p, "when_quote": "매주 토 10:00", "start": "2027-01-10"}, text) == "매주 토 10:00"


def test_guessed_values_are_blanked_but_written_ones_are_kept():
    t = lambda p: finder.tidy(p, "")
    p = t({**SEEN, "start": "2026-12-28", "end": "2026-12-31", "born_from": 2014, "born_to": 2019})
    assert (p["start"], p["end"], p["born_from"], p["born_to"]) == ("", "", 0, 0)
    dated = {**SEEN, "when_quote": "1. 5.(화) 15:00~15:50", "start": "2027-01-05"}
    assert t(dated)["start"] == "2027-01-05" and t({**dated, "end": "2027-01-29"})["end"] == ""
    assert t({**dated, "when_quote": "농구 A (5~8세) 16:00 ~ 16:50 1.5.", "end": "2027-01-29"})["end"] == ""
    assert t({**SEEN, "apply_from": "2026-12-28 10:00"})["apply_from"] == "2026-12-28"
    assert t({**GOOD, "apply_quote": "1. 5. 오전 9시 ~ 1. 7. 오후 6시"})["apply_to"] == "2027-01-07 18:00"
    # 기간이 적혀 있는데 다르게 적은 것은 비우지 않고 problem이 거절한다.
    assert t({**dated, "when_quote": "1. 5. ~ 1. 28.", "end": "2027-01-29"})["end"] == "2027-01-29"
    assert t({**GOOD, "start": "2027-01-10"})["start"] == "2027-01-10"
    assert t({**GOOD, "target_quote": "2020~2022년생", "born_from": 2020, "born_to": 2022})["born_from"] == 2020


def test_running_out_of_turns_keeps_what_was_checked(tmp_path):
    finder.run(tmp_path, FakeGoogle([OPEN], [("save_program", GOOD)]), [PLACE], NOW, site)
    pages = {**WEB, "/view?n=1": DETAIL + "<p>새 놀이 교실</p>", "/list": WEB["/list"] + '<a href="/about">소개</a>'}
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "title": "새 놀이 교실"})], *[[OPEN]] * 99)
    _, failed = finder.run(tmp_path, ai, [PLACE], NOW, lambda p: site(p, pages))
    assert not failed and {p["title"] for p in finder.programs(tmp_path, NOW)} == {GOOD["title"], "새 놀이 교실"}


def test_given_up_program_keeps_its_earlier_copy(tmp_path):
    finder.run(tmp_path, FakeGoogle([OPEN], [("save_program", GOOD)]), [PLACE], NOW, site)
    pages = {**WEB, "/view?n=1": DETAIL + "<p>새 놀이 교실</p>", "/list": WEB["/list"] + '<a href="/about">소개</a>'}
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "when_quote": "토요일"}), ("save_program", {**GOOD, "title": "새 놀이 교실"})], [("skip_program", {"title": GOOD["title"], "why": "날짜"}), ("finish", {})])
    finder.run(tmp_path, ai, [PLACE], NOW, lambda p: site(p, pages))
    assert {p["title"] for p in finder.programs(tmp_path, NOW)} == {GOOD["title"], "새 놀이 교실"}


def test_poster_is_sent_to_ai_and_marked_on_screen(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", SEEN), READ], [("save_program", SEEN), ("finish", {})])
    lines, failed = finder.run(tmp_path, ai, [PLACE], NOW, lambda p: site(p, POSTER))
    assert not failed and "1개를 찾음" in lines[0]
    assert "from_image" in ai.answers[1]  # 읽기 전에는 담지 못한다
    assert ai.answers[2][1] == {"type": "image", "mime_type": "image/png", "data": base64.b64encode(PNG).decode()}
    assert finder.programs(tmp_path, NOW) == []  # 날짜 없이 요일만 적힌 강좌
    found = json.loads((tmp_path / "found.json").read_text(encoding="utf-8"))
    [saved] = found["x"]["programs"]
    saved |= {"start": "2027-01-09", "end": "2027-01-09"}
    (tmp_path / "found.json").write_text(json.dumps(found), encoding="utf-8")
    [p] = finder.programs(tmp_path, NOW)
    assert p["poster"] and (p["ages"], p["status"], p["fee"], p["url"]) == ([7, 12], "접수예정", "월 8만원", GOOD["url"])
    found["x"]["checked"] = "2027-01-01 08:00"
    (tmp_path / "found.json").write_text(json.dumps(found), encoding="utf-8")
    assert finder.programs(tmp_path, datetime(2027, 1, 1, 9, 0)) == []  # 모집이 끝나면 뺀다


@pytest.mark.parametrize("change, why", [
    ({}, ""),
    ({"from_image": 2}, "from_image"),
    ({"apply_from": "2026-12-27"}, "월과 일"),
    ({"apply_from": "", "apply_to": "", "apply_quote": ""}, "모집 마감일"),
    ({"end": "2027-01-29"}, "end와 days도"),
    ({"apply_quote": "12.21 ~ 12.24", "apply_from": "2026-12-21", "apply_to": "2026-12-24"}, "모집이 이미"),
    ({"start": "2027-01-05"}, "모두 빈 글"),
])
def test_poster_values_must_agree_with_each_other(change, why):
    s = site(pages=POSTER)
    s.open(GOOD["url"])
    got = finder.problem({**SEEN, **change}, s.pages, NOW.date(), {(GOOD["url"], 1): 9})
    assert (why in got) if why else got == ""


def test_text_page_without_a_first_day():
    page = {**WEB, "/view?n=1": DETAIL.replace("2027. 1. 9.(토) 10:00", "추후 안내")}
    s = site(pages=page)
    s.open(GOOD["url"])
    assert finder.problem({**GOOD, "when_quote": "", "start": "", "end": ""}, s.pages, NOW.date()) == ""


def test_unwritten_extras_are_left_blank(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "guardian_quote": "보호자 없이 가능", "spot": "없는 센터"}), ("finish", {})])
    finder.run(tmp_path, ai, [PLACE], NOW, site)
    [p] = finder.programs(tmp_path, NOW)
    assert p["guardian"] == "" and p["library"] == PLACE["name"]


def test_page_limit(monkeypatch):
    monkeypatch.setattr(finder, "MAX_PAGES", 1)
    s = site()
    s.open(PLACE["start"])
    with pytest.raises(web.FetchError, match="다 씀"):
        s.open("https://a.kr/view?n=1")


@pytest.mark.parametrize("change, why", [
    ({}, ""),
    ({"url": "https://a.kr/view?n=2"}, "열어 보지"),
    ({"target_quote": "초등 전 학년"}, "그대로"),
    ({"title": "[미술관] 새해 그림 교실"}, "이름만"),
    ({"start": "2027-01-10", "end": "2027-01-10"}, "월과 일"),
    ({"apply_from": "2027-01-04 09:00"}, "월과 일"),
    ({"start": "1월 9일"}, "모양"),
    ({"start": ""}, "비어"),
    ({"grade_from": 0, "grade_to": 0}, "나이"),
    ({"born_from": 2020, "born_to": 2022}, "born_from"),
    ({"grade_to": 2}, "적힌 숫자 그대로"),
    ({"age_from": 19, "grade_from": 0, "grade_to": 0}, "아이"),
])
def test_ungrounded_answers_are_rejected(change, why):
    s = site()
    s.open("https://a.kr/view?n=1")
    got = finder.problem({**GOOD, **change}, s.pages, NOW.date())
    assert (why in got) if why else got == ""
    assert finder.problem(GOOD, s.pages, date(2027, 1, 10)) == "이미 끝난 프로그램"


class FakeGoogle:
    """정해진 순서로 답하는 가짜 구글 서버. 구글 도구는 진짜를 쓰므로 실제로 오가는 모양까지 시험한다."""

    def __init__(self, *turns, status=None, error=None, busy=None):
        self.turns, self.status, self.error, self.busy, self.sent = list(turns), status, error, busy, []
        http = httpx2.Client(transport=httpx2.MockTransport(self.reply))
        options = types.HttpOptions(httpx_client=http, retry_options=types.HttpRetryOptions(attempts=1))
        self.interactions = genai.Client(api_key="test", http_options=options).interactions

    def reply(self, request):
        self.sent.append(json.loads(request.content))
        if self.error:
            return httpx2.Response(self.error, json={"error": {"code": self.error, "message": "x"}})
        if self.sent[-1]["model"] == self.busy:
            return httpx2.Response(503, json={"error": {"code": "service_unavailable", "message": "x"}})
        calls = self.turns.pop(0) if self.turns else []
        steps = [{"type": "thought", "signature": "sig"}]
        steps += [{"type": "function_call", "id": f"c{len(self.sent)}-{n}", "name": name, "arguments": args} for n, (name, args) in enumerate(calls)]
        steps += [] if calls else [{"type": "model_output", "content": [{"type": "text", "text": "끝"}]}]
        return httpx2.Response(200, json={"id": "i", "status": self.status or ("requires_action" if calls else "completed"), "steps": steps,
                                          "usage": {"total_input_tokens": 10, "total_output_tokens": 2, "total_thought_tokens": 3}})

    @property
    def answers(self):
        return [x["result"] for x in self.sent[-1]["input"] if x["type"] == "function_result"]


OPEN = ("open_page", {"url": GOOD["url"], "why": "제목이 어린이용"})


def test_run_saves_grounded_programs_and_shows_them(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "title": "없는 교실"}), ("save_program", GOOD)], [("skip_program", {"title": "교사 연수", "why": "어른 대상"})])
    lines, failed = finder.run(tmp_path, ai, [PLACE], NOW, site)
    assert not failed and "1개를 찾음 (새로 1개), AI 4번 부름, 토큰 40+20" in lines[0]
    assert ai.answers[1].startswith("담지 못함") and ai.answers[2] == "담음"
    log = [json.loads(x) for x in (tmp_path / "finder_log.jsonl").read_text(encoding="utf-8").splitlines()]
    assert [x["what"] for x in log] == ["엶", "담지 않음", "담음", "뺌"]
    # 구글에 저장하지 않고, AI가 보낸 생각 표시와 행동 번호를 그대로 돌려보낸다.
    last = ai.sent[-1]
    assert all(x["store"] is False for x in ai.sent) and last["model"] == finder.MODELS[0]
    assert [x["type"] for x in last["input"][:7]] == ["user_input", "thought", "function_call", "function_result", "thought", "function_call", "function_call"]
    assert last["input"][1]["signature"] == "sig"
    assert [x["call_id"] for x in last["input"] if x["type"] == "function_result"] == [x["id"] for x in last["input"] if x["type"] == "function_call"]
    [p] = finder.programs(tmp_path, NOW)
    assert (p["ages"], p["status"], p["apply"], p["remaining"]) == ([7, 9], "접수예정", "2027.01.05 09:00 ~ 2027.01.07 18:00", None)
    # 첫 화면이 그대로면 AI를 다시 부르지 않는다.
    lines, _ = finder.run(tmp_path, ai, [PLACE], datetime(2026, 12, 27, 8, 0), site)
    assert len(ai.sent) == 4 and "부르지 않음" in lines[0]
    assert finder.programs(tmp_path, datetime(2026, 12, 29, 8, 0)) == []  # 오래 확인하지 못하면 뺀다


def test_birth_years_are_counted_by_code():
    born = {**GOOD, "born_from": 2020, "born_to": 2022, "age_from": 4, "age_to": 7}
    assert finder.scale(born, date(2026, 12, 26)) == finder.scale(born, date(2027, 2, 28)) == [4, 6]
    assert finder.scale(born, date(2027, 3, 1)) == [5, 7]  # 2020년생이 초등학교에 들어간다
    assert finder.scale({**born, "born_from": 2017, "born_to": 2019}, date(2026, 12, 26)) == [7, 9]


@pytest.mark.parametrize("quote, today, want", [
    ("초등 3~5학년", date(2026, 12, 26), [9, 11]),
    ("예비 초등 3~5학년", date(2026, 12, 26), [8, 10]),
    ("초등 3~5학년 (※ 2027년 기준)", date(2026, 12, 26), [8, 10]),
    ("초등 3~5학년 (※ 2026년 기준)", date(2026, 12, 26), [9, 11]),
    ("초등 3~5학년 (※ 2027년 기준)", date(2027, 3, 2), [9, 11]),
])
def test_grades_are_moved_to_this_school_year_by_code(quote, today, want):
    assert finder.scale({**GOOD, "target_quote": quote, "grade_from": 3, "grade_to": 5}, today) == want


def test_only_written_ages_count():
    age = lambda quote, **c: finder.scale({**GOOD, "target_quote": quote, **c}, date(2026, 12, 26))
    assert age("예비 초등 3~5학년", age_from=9, age_to=12, grade_from=3, grade_to=5) == [8, 10]  # 만 나이는 AI가 계산한 것
    assert age("만 8세 이상 가족", age_from=8, grade_from=1, grade_to=6) == [8, 99]
    assert age("5세~초등 2학년", age_from=5, grade_from=0, grade_to=2) == [5, 8]
    assert age("7세 이하", age_from=2, age_to=7, grade_from=0, grade_to=0) == [2, 7]


def test_finish_saves_a_call_but_not_when_something_was_rejected(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", GOOD), ("finish", {})])
    assert "1개를 찾음 (새로 1개), AI 2번" in finder.run(tmp_path / "a", ai, [PLACE], NOW, site)[0][0]
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "title": "없는 교실"}), ("finish", {})], [("save_program", GOOD), ("finish", {})])
    assert "1개를 찾음 (새로 1개), AI 3번" in finder.run(tmp_path / "b", ai, [PLACE], NOW, site)[0][0]


def test_malformed_actions_are_answered_not_run(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", {**GOOD, "grade_from": "1"}), ("save_program", {"title": "x"}), ("delete_all", {})])
    lines, failed = finder.run(tmp_path, ai, [PLACE], NOW, site)
    assert not failed and "0개를 찾음" in lines[0]
    assert "grade_from" in ai.answers[1] and all(a.startswith("하지 못함") for a in ai.answers[1:])


@pytest.mark.parametrize("ai, why", [
    (lambda: FakeGoogle(status="incomplete"), "incomplete"),
    (lambda: FakeGoogle(*[[OPEN]] * 99), "못 마침"),
    (lambda: FakeGoogle(error=400), "400"),
])
def test_unfinished_run_keeps_previous_result(tmp_path, ai, why):
    finder.run(tmp_path, FakeGoogle([OPEN], [("save_program", GOOD)]), [PLACE], NOW, site)
    before = (tmp_path / "found.json").read_text(encoding="utf-8")
    lines, failed = finder.run(tmp_path, ai(), [PLACE], datetime(2026, 12, 30, 8, 0), site)
    assert failed == 1 and why in lines[0] and (tmp_path / "found.json").read_text(encoding="utf-8") == before


def test_used_up_free_quota_stops_calling(tmp_path):
    ai = FakeGoogle(error=429)
    lines, failed = finder.run(tmp_path, ai, [PLACE, {**PLACE, "id": "y"}], NOW, site)
    assert failed == 2 and "다 씀" in lines[1]
    assert [x["model"] for x in ai.sent] == list(finder.MODELS)  # 모델마다 한 번씩만 부르고, 두 번째 누리집에서는 부르지 않는다


def test_finish_is_questioned_once_when_similar_pages_are_unopened(tmp_path):
    pages = {**WEB, "/list": WEB["/list"] + '<a href="/view?n=2">새해 그림 교실 2반</a><a href="/about">소개</a>', "/view?n=2": DETAIL.replace("교실", "교실 2반")}
    second = {**GOOD, "title": "새해 그림 교실 2반", "url": "https://a.kr/view?n=2"}
    ai = FakeGoogle([OPEN], [("save_program", GOOD), ("finish", {})], [("open_page", {"url": second["url"], "why": ""})], [("save_program", second), ("finish", {})])
    lines, _ = finder.run(tmp_path, ai, [PLACE], NOW, lambda p: site(p, pages))
    assert "2개를 찾음" in lines[0] and "n=2" in ai.answers[2] and "about" not in ai.answers[2]
    ai = FakeGoogle([OPEN], [("save_program", GOOD), ("finish", {})], [("finish", {})])  # AI가 볼 것이 없다고 하면 그대로 끝낸다
    assert "1개를 찾음" in finder.run(tmp_path / "b", ai, [PLACE], NOW, lambda p: site(p, pages))[0][0]


def test_minute_limit_waits_but_daily_limit_does_not():
    assert finder.soon("limit: 15 requests per minute. Please retry in 41.5s or upgrade") == 42.5
    assert finder.soon("limit: 20 requests per day on Free Tier). Please retry in 9h25m57s or upgrade") == 0
    assert finder.soon("limit: 20 requests per day on Free Tier). Please retry in 30s or upgrade") == 0
    assert finder.soon("quota") == 0


def test_busy_model_is_replaced(tmp_path):
    ai = FakeGoogle([OPEN], [("save_program", GOOD)], busy=finder.MODELS[0])
    lines, failed = finder.run(tmp_path, ai, [PLACE], NOW, site)
    assert not failed and "1개를 찾음" in lines[0] and finder.MODELS[1] in lines[0]


def test_status_follows_apply_dates(tmp_path):
    save = lambda **c: (tmp_path / "found.json").write_text(json.dumps({"x": {"checked": "2027-01-06 08:00", "programs": [{**GOOD, "place": "시험", **c}]}}), encoding="utf-8")
    status = lambda: [p["status"] for p in finder.programs(tmp_path, datetime(2027, 1, 6, 9, 0))]
    save(); assert status() == ["접수중"]
    save(apply_from="", apply_to=""); assert status() == ["신청 가능한지 누리집에서 확인"]
    save(apply_to="2027-01-05"); assert status() == []
    save(full=True); assert status() == []


def test_daily_search_waits_and_survives_errors(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(finder, "client", lambda: "ai")
    monkeypatch.setattr(finder, "run", lambda *a, **k: calls.append(1) or (["ok"], len(calls) - 1))
    due = cli.find_daily(tmp_path, datetime.min, NOW)
    assert due == NOW + cli.FIND_EVERY and cli.find_daily(tmp_path, due, NOW) == due and len(calls) == 1
    assert cli.find_daily(tmp_path, due, due) == due + cli.FIND_AGAIN  # 실패하면 조금 뒤에 다시
    monkeypatch.setattr(finder, "run", lambda *a, **k: 1 / 0)
    assert cli.find_daily(tmp_path, due, due) == due + cli.FIND_AGAIN
