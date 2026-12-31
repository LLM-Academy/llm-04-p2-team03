"""예약 없이 볼 수 있는 광주미술관 전시. 자주 바뀌지 않아 첫 화면 자료를 만들 때만 한 번 읽는다."""
import html
import re

from . import web

BASE = "https://gjartmuse.jeonnam-gwangju.go.kr"
LIST = f"{BASE}/pj/pjExhibit.php?pageID=artmuse0209000000&action=list&exhiTp=N"


def parse_exhibitions(page):
    clean = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()
    out = []
    for url, title, info in re.findall(
            r'<a href="([^"]*pjExhibit\.php[^"]*)">(?:(?!</a>).)*?<div class="slide_info">\s*<span class="title">(.*?)</span>\s*<ul class="list_info">(.*?)</ul>',
            page, re.S):
        field = {clean(k).strip("· "): clean(v) for k, v in re.findall(r"<span>(.*?)</span>\s*<p>(.*?)</p>", info, re.S)}
        days = re.findall(r"\d{4}\.\d\d\.\d\d", field.get("기간", ""))
        if len(days) != 2 or "G&J" in field.get("장소", ""):  # G&J갤러리는 서울에 있다
            continue
        out.append({"title": clean(title), "place": field["장소"], "fee": field.get("관람료", ""), "url": BASE + html.unescape(url),
                    "start": days[0].replace(".", "-"), "end": days[1].replace(".", "-")})
    return sorted(out, key=lambda e: "어린이" not in e["title"] + e["place"])


def exhibitions():
    found = parse_exhibitions(web.get(LIST))
    if not found:
        raise web.FetchError("전시 목록을 읽지 못함 (화면이 바뀌었을 수 있음)")
    return found
