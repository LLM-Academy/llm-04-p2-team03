import json
from datetime import datetime
from pathlib import Path

import pytest

from watcher import screen, sites, weather, web


def body(rows, code="00"):
    items = [dict(zip(("fcstDate", "fcstTime", "category", "fcstValue"), r)) for r in rows]
    return json.dumps({"response": {"header": {"resultCode": code}, "body": {"items": {"item": items}}}})


def test_day_is_made_from_daytime_hours_only():
    out = weather.parse(body([("20270109", "0300", "POP", "90"), ("20270109", "1000", "POP", "30"), ("20270109", "1500", "POP", "60"),
                              ("20270109", "1500", "PTY", "1"), ("20270109", "1000", "TMP", "-1"), ("20270109", "1500", "TMP", "4")]))
    assert out == {"2027-01-09": {"pop": 60, "sky": "비", "low": -1, "high": 4}}


def test_base_time_is_the_last_one_published():
    assert weather.base(datetime(2027, 1, 9, 14, 5)) == ("20270109", "1100")
    assert weather.base(datetime(2027, 1, 9, 14, 20)) == ("20270109", "1400")
    assert weather.base(datetime(2027, 1, 9, 1, 0)) == ("20270108", "2300")


def test_without_key_or_answer_there_is_no_weather(tmp_path, monkeypatch):
    assert weather.latest(tmp_path, "") == ({}, "")
    monkeypatch.setattr(web, "get", lambda url: body([], "30"))
    out, line = weather.latest(tmp_path, "secret")
    assert out == {} and "secret" not in line
    with pytest.raises(web.FetchError):
        weather.parse("<xml/>")


def test_every_prepare_key_points_to_a_place_and_has_its_source():
    here = Path(screen.__file__).parent
    names = [s["name"] for s in json.loads((here / "spots.json").read_text(encoding="utf-8"))["spots"]]
    for key, p in json.loads((here / "prepare.json").read_text(encoding="utf-8"))["places"].items():
        assert any(v == key or v.startswith(key + "_") for v in sites.VENUES) or any(n.startswith(key) for n in names), key
        for field in ("bring", "parking", "where"):
            assert not p.get(field) or p[f"{field}_url"].startswith("http"), (key, field)
