import json

from watcher import finder, score

GOLD = json.loads(score.GOLD.read_text(encoding="utf-8"))


def answer(g):
    low, high = g["ages"]
    grade = lambda a: a - 6 if low >= 7 else 0
    return {"title": g["title"], "url": g["url"], "target_quote": f"초등 {grade(low)}~{grade(high)}학년" if low >= 7 else f"{low}~{high}세", "age_from": 0 if low >= 7 else low, "age_to": 0 if low >= 7 else high, "grade_from": grade(low), "grade_to": grade(high),
            "start": g["start"], "end": g["end"], "apply_from": g["apply_from"] + " 09:00", "apply_to": g["apply_to"][-1], "full": g["full"]}


def test_gold_is_consistent():
    keep = [g for g in GOLD["programs"] if g["keep"]]
    assert (len(keep), len(GOLD["programs"])) == (14, 34) and len({g["url"] for g in GOLD["programs"]}) == 34
    assert all(g["start"] <= g["end"] and g["end"] >= GOLD["today"] and g["ages"][0] <= g["ages"][1] for g in keep)


def test_perfect_answers_score_full():
    r = score.compare(GOLD, [answer(g) for g in GOLD["programs"] if g["keep"]])
    assert (r["kept"], r["saved"], r["want"]) == (14, 14, 14) and not r["misses"] and all(a == b == 14 for a, b in r["fields"].values())


def test_mistakes_are_counted():
    keep = [answer(g) for g in GOLD["programs"] if g["keep"]]
    ended = next(g for g in GOLD["programs"] if not g["keep"])
    keep[0]["grade_to"] += 1
    keep[1]["url"] = "https://lib.namgu.gwangju.kr/main/clturReq"  # 목록 주소로 담아도 제목으로 찾는다
    r = score.compare(GOLD, [*keep[:-1], keep[2], {**keep[0], "title": ended["title"], "url": ended["url"]}, {**keep[0], "url": GOLD["ignore"][0]}])
    assert (r["kept"], r["saved"], len(r["missed"])) == (13, 15, 1)
    assert r["fields"]["ages"] == [12, 13] and [w["why"] for w in r["wrong"]] == ["같은 것을 두 번 담음", "이미 끝남"]
