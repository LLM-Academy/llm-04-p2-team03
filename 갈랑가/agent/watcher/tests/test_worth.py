"""일부러 갈 만한 곳(web/worth.js)에 적은 이름이 나들이 DB에 정말 있는지 본다. 이름이 한 글자만 달라도 점수를 못 받는다."""
import re
from pathlib import Path

from watcher import outings

PAGE = Path(__file__).resolve().parents[3] / "web" / "worth.js"


def test_every_worth_place_is_in_the_db_with_a_reason():
    picked = re.findall(r'^  "([^"]+)": \["([^"]+)"', PAGE.read_text(encoding="utf-8"), re.M)
    places, programs = outings.read()[:2]
    known = {p["장소"] for p in programs} | {p["화면이름"] for p in programs}
    assert len(picked) > 40 and all(why for _, why in picked)
    assert [name for name, _ in picked if name not in known] == []
