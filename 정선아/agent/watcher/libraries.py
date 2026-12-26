"""남구·서구 도서관, 과학관, 빛누리과학체험관의 어린이 프로그램과 남은 자리를 읽는다. 목록 화면만 보고 신청은 하지 않는다."""
import html
import re
from dataclasses import asdict, dataclass
from datetime import date

from . import sites, web

NAMGU = "https://lib.namgu.gwangju.kr"
SEOGU = "https://library.seogu.gwangju.kr"
SOURCES = {
    "namgu": f"{NAMGU}/main/clturReq",
    "seogu_regular": f"{SEOGU}/course/18788668475.kb",
    "seogu_special": f"{SEOGU}/course/14914463584.kb",
    "gice": "https://gice.jge.go.kr/apply.es?mid=a10310030300&pid=PROG041",
    "science": f"{sites.SCIENCE}/kor/edu/index.do?menuId=285&mode=list",
}
CHILD = re.compile(r"유아|어린이|아동|초등|가족|북스타트|\d\s*세")


@dataclass
class Program:
    id: str
    library: str
    title: str
    target: str      # 나이 표현이 제각각이라 원문 그대로 둔다
    when: str
    apply: str
    status: str      # 접수예정, 접수중, 대기자접수, 접수마감, 종료
    remaining: int | None  # None은 화면에 숫자가 없다는 뜻. 0과 다르다
    waiting_left: int | None
    url: str


def _text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def _find(pattern, s):
    m = re.search(pattern, s, re.S)
    return m.group(1) if m else ""


def _left(m):
    return max(int(m.group(2)) - int(m.group(1)), 0) if m else None


def _status(word):
    word = word.replace(" ", "")
    for key, value in (("예정", "접수예정"), ("대기", "대기자접수"), ("접수중", "접수중"), ("마감", "접수마감"), ("종료", "종료")):
        if key in word:
            return value
    return word or "모름"


def parse_namgu(page):
    out = []
    for li in re.split(r'<li>\s*<div class="num">', page)[1:]:
        field = {_text(k): _text(v) for k, v in re.findall(r"<dt>(.*?)</dt>\s*<dd>(.*?)</dd>", li, re.S)}
        no = _find(r"/read/(\d+)", li)
        out.append(Program(
            f"namgu:{no}", "남구 " + _text(_find(r'<span class="cat\d+">(.*?)</span>', li)),
            _text(_find(r'<a [^>]*title="([^"]*)"', li)), field.get("대상", ""), field.get("교육기간", ""),
            field.get("접수일정", ""), _status(_text(_find(r'<p class="state\w*">(.*?)</p>', li))),
            _left(re.search(r"신청\s*:\s*\(?(\d+)\s*/\s*(\d+)", li)),
            _left(re.search(r"대기\s*:\s*\(?(\d+)\s*/\s*(\d+)", li)), f"{NAMGU}/main/clturReq/1/read/{no}"))
    return out


def parse_seogu(page, today=None):
    out = []
    for li in re.split(r'<li class="sp-p(?:row|item)\b[^"]*">', page)[1:]:
        field = {_text(k): _text(v) for k, v in re.findall(r"<dt>(.*?)</dt>\s*<dd>(.*?)</dd>", li, re.S)}
        field.update({_text(k): _text(v) for k, v in re.findall(r"<b>(.*?)</b>\s*<span>(.*?)</span>", li, re.S)})
        path = html.unescape(_find(r'<h3[^>]*>\s*<a href="([^"]+)"', li))
        title = _text(_find(r"<h3[^>]*>(.*?)</h3>", li))
        text = _text(li)
        seat = re.search(r"신청\s*(\d+)\s*/\s*정원\s*(\d+)", text)
        remaining = _left(seat) if seat else 0 if "정원 마감" in text else None
        when = " ".join(filter(None, (field.get("일정"), field.get("시간")))) or _title_date(title, today)
        out.append(Program(
            "seogu:" + _find(r"rsvp=(\w+)", path), "서구 " + _text(_find(r'<span class="sp-p\w+__lib">(.*?)</span>', li)),
            title, field.get("대상", ""), when, field.get("접수기간", ""),
            _status(_text(_find(r'__flag[^"]*">.*?<span class="sr-only">(.*?)</span>', li))), remaining,
            _left(re.search(r"대기\s*(\d+)\s*/\s*(\d+)", text)), SEOGU + path))
    return out


def parse_gice(page, today=None):
    """제목이 '(1월 14일, 초고B)겨울방학 특별프로그램' 모양이다."""
    out = []
    for no, title, apply, seat, state in re.findall(
            r"move_view\('(\d+)'\).*?>(.*?)</a>\s*</td>\s*<td>(.*?)</td>\s*<td>(.*?)</td>\s*<td>(.*?)</td>", page, re.S):
        title, state = _text(title), _text(state)
        m = re.match(r"\((\d+)월 (\d+)일,\s*초(저|고)(\w*)\)(.*)", title)
        out.append(Program(
            f"gice:{no}", "빛누리과학체험관", m[5].strip() if m else title, f"초등 {m[3]}학년 {m[4]}반" if m else "",
            _title_date(f"{m[1]}/{m[2]}", today) if m else "", _text(apply).replace("-", "."),
            "접수예정" if state == "접수대기" else _status(state), _left(re.search(r"(\d+)\s*/\s*(\d+)", _text(seat))), None,
            SOURCES["gice"]))
    return out


def parse_science(rows):
    """단체교육과 연간 일정표는 가족이 신청할 것이 아니라 뺀다. 남은 자리는 화면에 없다."""
    out = []
    for r in rows:
        title, text = _text(r["title"]), _text(r["text"])
        if "[단체교육]" in title or "일정표" in title:
            continue
        dates = lambda name: re.sub(r"(\d{4})년 (\d\d)월 (\d\d)일", r"\1.\2.\3", _find(name + r"\s*(\d{4}년.*?~ \d{4}년 \d\d월 \d\d일)", text))
        fee = _find(r"교육비\s*([\d,]+원|무료)", text)
        out.append(Program(
            "science:" + _find(r"eduSEQ=(\d+)", r["url"]), "국립광주과학관",
            re.sub(r"^(\[[^\]]*\]\s*)+", "", title) + (f" ({fee})" if fee else ""),
            _find(r"모집대상\s*(.*?)\s*(?:\(\d+명\)|교육비|$)", text), dates("교육기간"), dates("접수기간"),
            _status(_text(r["status"])), None, None, sites.SCIENCE + r["url"]))
    return out


def _title_date(title, today=None):
    """'1/24(일) 생태체험'처럼 제목에만 날짜가 있을 때. 두 달 넘게 지난 달이면 내년으로 본다."""
    m = re.match(r"\s*(\d{1,2})/(\d{1,2})\b", title)
    if not m:
        return ""
    today = today or date.today()
    try:
        d = date(today.year, int(m.group(1)), int(m.group(2)))
        if (today - d).days > 60:
            d = d.replace(year=today.year + 1)
    except ValueError:
        return ""
    return d.strftime("%Y.%m.%d")


def is_open_child(p):
    return p.status not in ("접수마감", "종료") and bool(CHILD.search(p.target + p.title))


_details = {}  # 상세 화면은 프로그램마다 한 번만 연다


def exact_target(p):
    """서구 목록의 '6~8세 아동'은 만 나이가 아니라 태어난 해로 정한 것일 수 있다. 상세 화면에 태어난 해가 있으면 그 문장을 쓴다."""
    if not is_open_child(p) or not re.search(r"\d\s*세", p.target) or re.search(r"만\s*\d|년생", p.target):
        return p
    if p.id not in _details:
        try:
            _details[p.id] = _find(r"대상\s*:\s*([^○●■※]*?년생\s*\)?)", _text(web.get(p.url)))
        except web.FetchError:
            return p  # 다음 조회 때 다시 본다
    p.target = _details[p.id] or p.target
    return p


def read(name):
    if name == "science":
        try:
            programs = parse_science(sites.science_pages())
        except sites.SiteError as e:
            raise web.FetchError(str(e)) from e
    elif name == "gice":
        programs = [p for n in (1, 2) for p in parse_gice(web.get(f"{SOURCES[name]}&act=list&nPage={n}"))]
    else:
        page = web.get(SOURCES[name])
        programs = parse_namgu(page) if name == "namgu" else [exact_target(p) for p in parse_seogu(page)]
    if not programs or any(p.id.endswith(":") or not p.title for p in programs):
        raise web.FetchError("프로그램 목록을 읽지 못함 (화면이 바뀌었을 수 있음)")
    return programs


def compare(old, programs):
    """이전 기록과 비교한다. old가 None이면 첫 조회라서 지금 신청할 수 있는 것만 알린다."""
    events = []
    for p in programs:
        before = None if old is None else old.get(p.id)
        if not is_open_child(p):
            continue
        bookable = p.status == "접수중" and p.remaining != 0
        if before is None:
            if old is not None:
                events.append(("새 프로그램", p))
            elif bookable:
                events.append(("신청 가능", p))
        elif bookable and before["status"] == "접수예정":
            events.append(("접수 시작", p))
        elif bookable and (before["status"] != "접수중" or before["remaining"] == 0):
            events.append(("빈자리 발생", p))
        elif p.status == "대기자접수" and p.waiting_left and before["waiting_left"] == 0:
            events.append(("대기 자리 발생", p))
    return events, {**(old or {}), **{p.id: asdict(p) for p in programs}}
