"""AI 찾기를 정답표(gold.json)로 채점한다.

누리집은 날마다 바뀌므로 정답을 정한 날 저장해 둔 화면(data/eval/pages.json)을 AI에게 보여 준다. 그래서 언제 다시 해도 같은 조건이다.
"""
import json
from datetime import date, datetime
from pathlib import Path

from . import finder, web

GOLD = Path(__file__).parent / "gold.json"
FIELDS = {"ages": "나이", "start": "시작일", "end": "끝나는 날", "apply_from": "접수 시작", "apply_to": "접수 마감", "full": "정원 마감 여부"}


def right(field, want, got, today):
    if field == "ages":
        return finder.scale(got, today) == want
    if field == "full":
        return got["full"] == want
    return got[field][:10] in (want if isinstance(want, list) else [want])


def compare(gold, found):
    """정답과 AI가 담은 것을 맞춰 본다. 목록 주소로 담았으면 제목으로 찾는다."""
    by_url, by_title = {g["url"]: g for g in gold["programs"]}, {finder.squash(g["title"]): g for g in gold["programs"]}
    today = date.fromisoformat(gold["today"])
    kept, wrong, fields, misses = {}, [], {k: [0, 0] for k in FIELDS}, []
    for p in found:
        if p["url"] in gold["ignore"]:
            continue
        g = by_url.get(p["url"]) or by_title.get(finder.squash(p["title"]))
        if not g or not g["keep"] or g["url"] in kept:
            wrong.append({"title": p["title"], "url": p["url"], "why": "정답표에 없음" if not g else g["why"] if not g["keep"] else "같은 것을 두 번 담음"})
            continue
        kept[g["url"]] = p
        for k in FIELDS:
            ok = right(k, g[k], p, today)
            fields[k][0] += ok
            fields[k][1] += 1
            if not ok:
                misses.append({"title": g["title"], "field": FIELDS[k], "want": g[k], "got": finder.scale(p, today) if k == "ages" else p[k]})
    want = [g for g in gold["programs"] if g["keep"]]
    return {"kept": len(kept), "saved": len(kept) + len(wrong), "want": len(want), "fields": fields, "misses": misses, "wrong": wrong,
            "missed": [{"title": g["title"], "why": g["why"]} for g in want if g["url"] not in kept]}


def share(a, b):
    return f"{b}개 중 {a}개 ({a / b:.0%})" if b else "해당 없음"


def report(r):
    total = [sum(v[i] for v in r["fields"].values()) for i in (0, 1)]
    return [f"담은 것 중 맞은 것: {share(r['kept'], r['saved'])}", f"담아야 할 것 중 찾은 것: {share(r['kept'], r['want'])}",
            f"찾은 것의 나이·날짜·마감 칸: {share(*total)}", *(f"  {FIELDS[k]}: {share(*v)}" for k, v in r["fields"].items()),
            *(f"  [칸 틀림] {m['title']} / {m['field']}: 정답 {m['want']}, AI {m['got']}" for m in r["misses"]),
            *(f"  [잘못 담음] {w['title']}: {w['why']}" for w in r["wrong"]), *(f"  [놓침] {m['title']}: {m['why']}" for m in r["missed"])]


def run(data, client, only=None):
    """누리집마다 AI를 돌려 결과를 바로 저장한다. 이미 끝난 누리집은 건너뛰므로 막히면 나중에 이어서 할 수 있다."""
    gold = json.loads(GOLD.read_text(encoding="utf-8"))
    pages = json.loads((data / "eval" / "pages.json").read_text(encoding="utf-8"))["pages"]
    path, today = data / "eval" / "result.json", date.fromisoformat(gold["today"])
    done = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}

    def fetch(url):
        if url not in pages:
            raise web.FetchError("채점용으로 저장해 두지 않은 페이지")
        return pages[url]

    for place in gold["places"]:
        if place["id"] in done or only and place["id"] not in only:
            continue
        log = []

        def note(what, **more):
            log.append({"what": what, **more})
            with (data / "eval" / "trace.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps({"at": datetime.now().strftime("%H:%M:%S"), "place": place["id"], **log[-1]}, ensure_ascii=False) + "\n")

        site = finder.Site(place, fetch, 0)
        try:
            site.open(place["start"])
            found, used = finder.explore(client, site, place, note, today)
        except RuntimeError as e:
            print(f"{place['name']}: 못 끝냄 ({e})", flush=True)
            continue
        done[place["id"]] = {"at": datetime.now().strftime("%Y-%m-%d %H:%M"), "pages": len(site.pages), "used": used, "programs": found, "log": log}
        path.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{place['name']}: {len(found)}개 담음, 페이지 {len(site.pages)}개, {used}", flush=True)
    gold["programs"] = [g for g in gold["programs"] if g["place"] in done]
    if done:
        print(f"채점한 누리집 {len(done)}/{len(gold['places'])}곳")
        print("\n".join(report(compare(gold, [p for d in done.values() for p in d["programs"]]))))
    return 0 if len(done) == len(gold["places"]) else 1
