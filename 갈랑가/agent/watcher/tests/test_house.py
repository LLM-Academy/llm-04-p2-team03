import json
from datetime import datetime

import pytest

from watcher import house, screen, web
from watcher.tests.test_finder import FakeGoogle

NOW = datetime(2026, 12, 28, 9, 0)
TEXT = "개인 회당 20명(보호자 1인: 최대 2인 영유아) ※ 이용연령을 초과하거나 미만인 경우, 입장이 불가합니다. ※ 신청자 본인 자녀에 한하여 양육자1:영유아3으로 이용가능합니다. 1.신청자 주민등록증 2.가족관계증명서"
BASE = {"kind": "per_adult", "n": 2, "who": "", "papers": "", "quote": "보호자 1인: 최대 2인 영유아"}
MORE = {"kind": "per_adult_more", "n": 3, "who": "본인 자녀", "papers": "신청자 주민등록증, 가족관계증명서", "quote": "본인 자녀에 한하여 양육자1:영유아3으로 이용가능합니다."}
AGE = {"kind": "age_only", "n": 0, "who": "", "papers": "", "quote": "이용연령을 초과하거나 미만인 경우, 입장이 불가합니다."}
ALL = [("save_rule", r) for r in (MORE, AGE, BASE)]


@pytest.mark.parametrize("rule, why", [
    (BASE, ""), (MORE, ""), (AGE, ""),
    ({**BASE, "n": 4}, "n이"),
    ({**BASE, "quote": "보호자 1인: 최대 3인 영유아"}, "quote가"),
    ({**MORE, "who": "조부모"}, "who가"),
    ({**MORE, "papers": "신청자 주민등록증, 여권"}, "여권"),
    ({**BASE, "kind": "etc"}, "kind는"),
])
def test_rules_must_be_written_in_the_guide(rule, why):
    got = house.problem(rule, TEXT)
    assert (why in got) if why else got == ""


def test_wrong_rule_is_sent_back_and_fixed():
    ai = FakeGoogle([*ALL[:2], ("save_rule", {**BASE, "n": 5})], [("save_rule", BASE)])
    rules, _ = house.read(ai, TEXT)
    assert [(r["kind"], r.get("n")) for r in rules] == [("per_adult", 2), ("per_adult_more", 3), ("age_only", None)]
    assert rules[1]["papers"] == ["신청자 주민등록증", "가족관계증명서"] and any("담지 못함" in a for a in ai.answers)


def test_rules_that_cannot_be_trusted_are_not_used():
    bad = ("save_rule", {**BASE, "n": 5})
    with pytest.raises(RuntimeError, match="맞지 않는"):
        house.read(FakeGoogle([bad], [bad], [bad]), TEXT)
    with pytest.raises(RuntimeError, match="하나도"):
        house.read(FakeGoogle([]), TEXT)
    with pytest.raises(RuntimeError, match="안내마다"):
        house.read(FakeGoogle([ALL[2], ("save_rule", {**BASE, "n": 3, "quote": "양육자1:영유아3으로"})]), TEXT)


class Page:
    def __init__(self, text):
        self.text = text

    def open(self, url):
        if not self.text:
            raise web.FetchError("응답 500")
        return {"text": self.text}


def test_changed_guide_is_read_again_and_flagged(tmp_path, monkeypatch):
    rules, _ = house.read(FakeGoogle(ALL), TEXT)
    monkeypatch.setattr(house, "checked", lambda: {"kiumtteul": {"name": "곳", "url": "https://a.kr/x", "checked": "2026-12-28", "mark": house.mark_of(TEXT), "rules": rules}})
    run = lambda ai, text: house.run(tmp_path, ai, NOW, lambda p: Page(text))[0]
    asks = lambda: [r for r in screen.venue_info("kiumtteul", house.load(tmp_path))["rules"] if r["kind"] == "ask"]

    assert "부르지 않음" in run(None, TEXT) and not asks()
    assert "그대로임" in run(FakeGoogle(ALL), TEXT + " 주차 안내") and not asks()
    changed = TEXT.replace("최대 2인", "최대 1인")
    assert "달라짐" in run(FakeGoogle([*ALL[:2], ("save_rule", {**BASE, "n": 1, "quote": "보호자 1인: 최대 1인 영유아"})]), changed) and asks()
    assert "부르지 않음" in run(None, changed) and asks()  # 다시 부르지 않아도 표시는 남는다
    assert "실패" in run(None, "") and asks()  # 못 읽으면 앞의 결과를 지우지 않는다
    assert "부르지 않음" in run(None, TEXT) and not asks()


def test_saved_rules_match_the_screen():
    [place] = [json.loads(house.CHECKED.read_text(encoding="utf-8"))["kiumtteul"]]
    kinds = {r["kind"]: r for r in screen.venue_info("kiumtteul")["rules"]}
    assert kinds["per_adult"]["n"] == 2 and kinds["per_adult_more"]["n"] == 3 and "home" in kinds
    assert all(kinds[r["kind"]]["url"] == place["url"] for r in place["rules"])
