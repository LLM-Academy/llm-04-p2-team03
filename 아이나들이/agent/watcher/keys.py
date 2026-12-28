"""API 키를 읽고, 광주 어린이 공연과 행사를 실제로 한 번씩 불러 본다. 키 값은 화면에 찍지 않는다."""
import json
import os
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import date, timedelta
from pathlib import Path

from . import web

ENV = Path(__file__).parent.parent / ".env"
# KOPIS 공통코드의 전남광주통합특별시 구 코드. 전남 시군은 넣지 않는다.
GU = {"동구": "1221", "서구": "1224", "남구": "1227", "북구": "1230", "광산구": "1233"}


def load():
    keys = {}
    if ENV.exists():
        for line in ENV.read_text(encoding="utf-8-sig").splitlines():
            name, eq, value = line.partition("=")
            if eq and not name.lstrip().startswith("#"):
                keys[name.strip()] = value.strip().strip("\"'")
    return {n: os.environ.get(n) or keys.get(n, "") for n in ("KOPIS_KEY", "DATA_GO_KR_KEY", "GEMINI_API_KEY")}


def _quote(key):
    return key if "%" in key else urllib.parse.quote(key, safe="")  # 공공데이터포털은 인코딩된 키도 준다


def parse_shows(xml):
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        raise web.FetchError("KOPIS 응답이 XML이 아님") from None
    rows = [{c.tag: (c.text or "").strip() for c in db} for db in root.findall("db")]
    code = next((r["returncode"] for r in rows if "returncode" in r), root.findtext(".//returncode"))
    if code and code != "00":
        raise web.FetchError(f"KOPIS 오류 코드 {code} (키가 틀렸거나 아직 승인 전일 수 있음)")
    return rows


def kids_shows(key, start, days=30):
    out = {}
    for gu, code in GU.items():
        q = urllib.parse.urlencode({"stdate": f"{start:%Y%m%d}", "eddate": f"{start + timedelta(days=days):%Y%m%d}",
                                    "cpage": 1, "rows": 100, "kidstate": "Y", "signgucode": "12", "signgucodesub": code})
        for r in parse_shows(web.get(f"https://www.kopis.or.kr/openApi/restful/pblprfr?service={_quote(key)}&{q}")):
            out[r["mt20id"]] = {**r, "gu": gu}
    return list(out.values())


def parse_festivals(text):
    try:
        body = json.loads(text)["response"]
        if body["header"]["resultCode"] != "0000":
            raise web.FetchError(f"관광공사 오류 코드 {body['header']['resultCode']}")
        items = body["body"]["items"]
        rows = items["item"] if items else []
    except (ValueError, KeyError, TypeError):
        raise web.FetchError("관광공사 응답을 읽지 못함 (키가 틀렸거나 아직 승인 전일 수 있음)") from None
    return [r for r in rows if any(a in r.get("addr1", "") for g in GU
                                   for a in (f"전남광주통합특별시 {g}", f"광주광역시 {g}"))]


def festivals(key, start):
    q = urllib.parse.urlencode({"numOfRows": 1000, "pageNo": 1, "MobileOS": "ETC", "MobileApp": "KidsWatch",
                                "_type": "json", "eventStartDate": f"{start:%Y%m%d}"})
    return parse_festivals(web.get(f"https://apis.data.go.kr/B551011/KorService2/searchFestival2?serviceKey={_quote(key)}&{q}"))


def check():
    keys, bad = load(), 0
    for name, label, call in (("KOPIS_KEY", "어린이 공연", kids_shows), ("DATA_GO_KR_KEY", "축제·행사", festivals)):
        if not keys[name]:
            print(f"[없음] {name}: 아이나들이/agent/.env에 아직 키가 없습니다.")
            bad += 1
            continue
        try:
            rows = call(keys[name], date.today())
        except web.FetchError as e:
            print(f"[실패] {name}: {e}")
            bad += 1
            continue
        print(f"[정상] {name}: 광주 {label} {len(rows)}건")
        for r in rows[:10]:
            print("  -", r.get("prfnm") or r.get("title"), "/", r.get("prfpdfrom") or r.get("eventstartdate"),
                  "~", r.get("prfpdto") or r.get("eventenddate"), "/", r.get("fcltynm") or r.get("addr1"))
    return 1 if bad else 0
