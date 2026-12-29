import json
from datetime import datetime, timedelta

import pytest

from watcher import keys, screen, shows, web

NOW = datetime(2026, 12, 29, 10, 0)


def detail(when="토요일 ~ 일요일(10:30,14:00)", start="2027.01.09", end="2027.01.10", links="<relate><relateurl>http://t.example/1</relateurl></relate>"):
    return (f"<dbs><db><mt20id>PF1</mt20id><prfnm>슈퍼 &amp; 윙스 [광주]</prfnm><prfpdfrom>{start}</prfpdfrom><prfpdto>{end}</prfpdto>"
            f"<fcltynm>전남광주통합특별시 예술의전당 (구. 광주예술의전당) (소극장)</fcltynm><prfage>24개월 이상</prfage>"
            f"<pcseguidance>R석  19,900원</pcseguidance><dtguidance>{when}</dtguidance><relates>{links}</relates></db></dbs>")


def test_detail_becomes_screen_row():
    [s] = shows.convert("북구", detail())
    assert (s["title"], s["place"], s["fee"], s["target"]) == ("슈퍼 & 윙스", "북구 예술의전당 소극장", "R석 19,900원", "24개월 이상")
    assert (s["times"], s["days"], s["url"]) == ("10:30, 14:00", ["2027-01-09", "2027-01-10"], "http://t.example/1")


def test_days_are_split_by_time_and_days_without_a_show_are_left_out():
    rows = shows.convert("북구", detail("토요일(14:00,16:00), 일요일(11:00)", "2027.01.29", "2027.02.01"))
    assert [(r["times"], r["days"]) for r in rows] == [("14:00, 16:00", ["2027-01-30"]), ("11:00", ["2027-01-31"])]


def test_holiday_times():
    rows = shows.convert("북구", detail("금요일(19:00), HOL(11:00)", "2027.01.01", "2027.01.08"), ["2027-01-01"])
    assert {r["times"]: r["days"] for r in rows} == {"11:00": ["2027-01-01"], "19:00": ["2027-01-08"]}


def test_unreadable_times_are_not_guessed():
    assert shows.convert("북구", detail("추후 공지")) == []
    assert shows.convert("북구", detail("토요일(14:00), 추후 공지")) == []
    [one] = shows.convert("북구", detail("", "2027.01.09", "2027.01.09", links="<relate><relateurl>javascript:x</relateurl></relate>"))
    assert one["times"] == shows.UNKNOWN and one["url"].startswith("https://www.kopis.or.kr/") and one["url"].endswith("PF1")


def test_latest_reuses_then_keeps_old_ones_when_kopis_fails(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(keys, "kids_shows", lambda *a: calls.append(1) or [{"mt20id": "PF1", "gu": "북구"}])
    monkeypatch.setattr(web, "get", lambda url: detail())
    assert len(shows.latest(tmp_path, "비밀키", NOW)[0]) == 1
    assert shows.latest(tmp_path, "비밀키", NOW + timedelta(hours=5)) [1] == "" and len(calls) == 1
    assert "비밀키" not in (tmp_path / "shows.json").read_text(encoding="utf-8")

    def broken(*a):
        raise web.FetchError("응답 500")
    monkeypatch.setattr(keys, "kids_shows", broken)
    rows, line = shows.latest(tmp_path, "비밀키", NOW + timedelta(hours=7))
    assert len(rows) == 1 and "전에 받은 것" in line
    assert shows.latest(tmp_path, "비밀키", NOW + timedelta(days=4))[0] is None
    assert shows.latest(tmp_path, "", NOW)[0] is None


def test_merge_drops_hand_written_copy_only_when_kopis_worked():
    row = {"title": "", "place": "", "times": "11:00", "fee": "", "target": "", "url": "", "days": ["2027-01-09"], "checked": "2026-12-29"}
    manual = {"checked": "2026-12-25", "shows": [{**row, "title": "겹침", "kopis": "PF1"}, {**row, "title": "손"}, {**row, "title": "지남", "days": ["2026-12-01"]}]}
    names = lambda k: [s["title"] for s in shows.merge(k, manual, "2026-12-30", "2027-02-02")]
    assert names(None) == ["겹침", "손"]
    assert names([{**row, "title": "새것"}]) == ["새것", "손"]
    assert names([]) == ["손"]


def test_screen_uses_kopis_rows(tmp_path):
    rows = [{**r, "checked": "2026-12-29"} for r in shows.convert("북구", detail())]
    out = screen.build(tmp_path, [], [], NOW, shows=rows)
    assert [(s["title"], s["kopis"]) for s in out["shows"]] == [("슈퍼 & 윙스", True)]
