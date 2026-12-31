"""기상청 단기예보로 광주의 날마다 비 올 확률과 기온을 만든다. 글피까지만 나온다. 키가 없거나 못 읽으면 날씨 없이 간다."""
import json
import urllib.parse
from datetime import datetime, timedelta

from . import web
from .keys import _quote

URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst"
GRID = {"nx": 58, "ny": 74}  # 기상청 격자에서 광주
SKY = {"1": "비", "2": "비나 눈", "3": "눈", "4": "소나기"}
DAY = ("0800", "1900")  # 아이와 나가 있을 시간만 본다
KEEP = timedelta(hours=3)


def base(now):
    """가장 최근 발표 시각. 02시부터 3시간마다 나오고 10분쯤 뒤에 받을 수 있다."""
    t = now - timedelta(minutes=15)
    t = t.replace(minute=0) - timedelta(hours=(t.hour - 2) % 3)
    return t.strftime("%Y%m%d"), t.strftime("%H00")


def parse(text):
    try:
        body = json.loads(text)["response"]
        if body["header"]["resultCode"] != "00":
            raise web.FetchError(f"기상청 오류 코드 {body['header']['resultCode']}")
        rows = body["body"]["items"]["item"]
    except (ValueError, KeyError, TypeError):
        raise web.FetchError("기상청 응답을 읽지 못함 (키가 틀렸거나 활용신청 전일 수 있음)") from None
    days = {}
    for r in rows:
        d, t, kind, value = r["fcstDate"], r["fcstTime"], r["category"], r["fcstValue"]
        if not DAY[0] <= t <= DAY[1]:
            continue
        one = days.setdefault(f"{d[:4]}-{d[4:6]}-{d[6:]}", {"pop": [], "sky": [], "temp": []})
        if kind == "POP":
            one["pop"].append(int(value))
        elif kind == "PTY" and value in SKY:
            one["sky"].append(SKY[value])
        elif kind == "TMP":
            one["temp"].append(round(float(value)))
    return {d: {"pop": max(v["pop"]), "sky": next((s for s in ("눈", "비나 눈", "비", "소나기") if s in v["sky"]), ""),
                "low": min(v["temp"], default=None), "high": max(v["temp"], default=None)} for d, v in days.items() if v["pop"]}


def latest(data, key, now=None):
    """3시간에 한 번만 새로 받고 그 사이에는 weather.json을 쓴다. (날씨, 상태 줄)"""
    now, path = now or datetime.now(), data / "weather.json"
    saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if saved and now - datetime.fromisoformat(saved["made"]) < KEEP:
        return saved, ""
    fresh = saved if saved and now - datetime.fromisoformat(saved["made"]) < timedelta(hours=12) else {}
    if not key:
        return fresh, ""
    day, hour = base(now)
    q = urllib.parse.urlencode({"numOfRows": 1500, "pageNo": 1, "dataType": "JSON", "base_date": day, "base_time": hour, **GRID})
    try:
        days = parse(web.get(f"{URL}?serviceKey={_quote(key)}&{q}"))
    except web.FetchError as e:
        return fresh, f"날씨 조회 실패: {e}. 날씨 없이 만듭니다."
    made = {"made": now.isoformat(timespec="minutes"), "days": days}
    path.write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
    return made, f"날씨 {len(days)}일"
