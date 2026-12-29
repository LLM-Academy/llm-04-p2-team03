// 바로예약과 키움뜰의 빈자리를 브라우저 없이 읽는다. 화면이 달력을 그릴 때 받는 자료를 같은 순서로 받는다.
// 로그인과 예약 신청 주소는 부르지 않는다. 표시 규칙은 watcher/parse.py, sites.py와 같다.
// 국립광주과학관은 접속 대기열을 거쳐야 해서 넣지 않았다.
const BASE = "https://www.gwangju.go.kr";
const PLAY = "https://www.gjicare.or.kr/page/playground/play_list";
const AGENT = "gwangju-kids-watch/0.1 (student project; every 10 min)";
const DAYS_AHEAD = 40;
const GAP = 150; // 요청 사이 간격(ms)

export type Row = { venue: string; date: string; term: number | null; start: string; end: string; status: string; remaining: number };
type Item = Record<string, unknown>;
type Open = (date: string, left: number) => boolean; // 그날 회차까지 열어 볼지

const SAFETY: Record<string, string> = {
  bitgoeul_sprout: "A", bitgoeul_mountain: "B", bitgoeul_rain: "C", bitgoeul_quake: "D",
  bitgoeul_living: "E", bitgoeul_fire: "F", bitgoeul_first_aid: "G", bitgoeul_health: "H",
};
export const VENUES = [...Object.keys(SAFETY), "city_hall", "kiumtteul"];

const num = (v: unknown) => Number(String(v ?? "").trim()) || 0;
const word = (v: unknown) => String(v ?? "").trim();
const state = (left: number, open: boolean, closed = "예약불가") => !open ? closed : left > 0 ? "열림" : "마감";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (day: string, n: number) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const monthEnd = (y: number, m: number) => iso(new Date(Date.UTC(y, m, 0))); // m은 1~12, 넘치면 다음 해
export const todayInKorea = (now = new Date()) => iso(new Date(now.getTime() + 9 * 3600e3));

function months(today: string) {
  const last = plus(today, DAYS_AHEAD).slice(0, 7), out: [number, number][] = [];
  let [y, m] = today.split("-").map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` <= last && out.length < 3) { out.push([y, m]); if (++m > 12) { m = 1; y++; } }
  return out;
}

/** 쿠키를 이어 가며 한 번에 하나씩 요청한다. */
class Site {
  jar = new Map<string, string>();
  count = 0;
  async text(url: string, form?: Record<string, string | number>, headers: Record<string, string> = {}) {
    if (this.count++) await new Promise((r) => setTimeout(r, GAP));
    const res = await fetch(url, {
      method: form ? "POST" : "GET",
      headers: {
        "User-Agent": AGENT, Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(form ? { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } : {}), ...headers,
      },
      body: form ? new URLSearchParams(Object.entries(form).map(([k, v]) => [k, String(v)])).toString() : undefined,
      signal: AbortSignal.timeout(20000),
    });
    for (const c of res.headers.getSetCookie()) { const [k, ...v] = c.split(";")[0].split("="); this.jar.set(k.trim(), v.join("=")); }
    if (!res.ok) throw new Error(`응답 ${res.status}`); // 막히면 우회하지 않고 멈춘다
    return res.text();
  }
}

async function open(site: Site, url: string) {
  const page = await site.text(url), token = page.match(/name="_csrf"[^>]*content="([^"]+)/)?.[1];
  if (!token) throw new Error("화면 구조가 바뀜");
  const ask = async (path: string, form: Record<string, string | number>) => {
    const data = JSON.parse(await site.text(BASE + path, form, { "X-CSRF-TOKEN": token, Referer: url }));
    if (data.error !== "N") throw new Error(`${path} 오류 응답`);
    return data;
  };
  const field = (id: string) => page.match(new RegExp(`<input[^>]*id="${id}"[^>]*value="([^"]*)"`))?.[1] ?? "";
  return { ask, field, token };
}

async function safety(venue: string, today: string, open_: Open): Promise<Row[]> {
  const { ask, field } = await open(new Site(), `${BASE}/reserve/safetyCalendar.do?ctgryCd=${SAFETY[venue]}&typeCd=GNRL&pageId=reserve45`);
  const safetySn = field("safetySn"), [y, m] = today.split("-").map(Number), last = plus(today, DAYS_AHEAD);
  if (!safetySn) throw new Error("화면 구조가 바뀜");
  const firstOpen = field("dtYn") === "Y" ? plus(today, 2) : today, rows: Row[] = [];
  for (const [yy, mm] of months(today)) {
    const first = `${yy}-${String(mm).padStart(2, "0")}-01`, from = firstOpen > first ? firstOpen : first, to = monthEnd(yy, mm);
    if (from > to) continue;
    const data = await ask("/getSafetyCalendarList.do", { rsvtBgngYmd: from, rsvtEndYmd: to, safetySn, ctgryCd: SAFETY[venue] });
    const openEnd = [monthEnd(y, m + num(field("gnrlOpenCnt"))), word(data.safetyData.rsvtEndYmd)].sort()[0];
    const holidays = new Set(word(data.safetyData.hdlySe) === "E" ? (data.safetyHoliday ?? []).filter((h: Item) => num(h.cyclSn) === 0).map((h: Item) => word(h.hldyYmd)) : []);
    for (const d of data.list as Item[]) {
      const date = word(d.dday);
      if (date <= today || date > last) continue;
      const off = ["W", "H"].includes(word(d.holyday)) || holidays.has(date), able = !off && word(d.dateYn) === "Y" && openEnd >= date;
      const left = able ? Math.max(num(d.gnrlRemain), 0) : 0;
      const noTerms = "cyclExclGnrlPsncpaCnt" in d && num(d.cyclExclGnrlPsncpaCnt) + num(d.cyclExclGnrlHoliyPsncpaCnt) === 0;
      rows.push({ venue, date, term: null, start: "", end: "", remaining: left, status: noTerms && !left ? "예약불가" : off ? "휴무" : able ? state(left, true) : "예약대기" });
      if (!left || !open_(date, left)) continue;
      const weekday = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][new Date(date + "T00:00:00Z").getUTCDay()];
      for (const [i, s] of ((await ask("/getSafetyCalendarCyclList.do", { safetySn, dday: date })).list as Item[]).entries()) {
        // 사회적 배려 대상자용 회차. 예약 화면은 그 요일(목요일)의 4번째까지를 일반 예약에서 숨기지만 응답에는 자리가 남은 것처럼 온다.
        const reserved = word(s.socCndrtTrprDayYn) === "Y" && word(s.socCndrtTrprDay).includes(weekday) && i < 4;
        // 휴관 회차이거나 학교 예약이 들어온 회차는 자리가 남아도 일반 예약을 받지 않는다.
        const ok = word(s.timeYn) === "Y" && word(s.addHolyday) !== "H" && num(s.schlBookCnt) === 0 && !reserved;
        const n = ok ? Math.max(num(s.psncpaCnt) - num(s.applicntCnt), 0) : 0;
        rows.push({ venue, date, term: num(s.cycl), start: word(s.bgngHr), end: word(s.endHr), remaining: n, status: state(n, ok) });
      }
    }
  }
  return rows;
}

async function city(venue: string, today: string, open_: Open): Promise<Row[]> {
  const { ask, token } = await open(new Site(), `${BASE}/reserve/bookingList.do?pageId=reserve44&searchCate1=B`);
  const list = (await ask("/reserve/getBookingList.do", { _csrf: token, pageId: "reserve44", movePage: 1, searchCate1: "B", bookingCode: 0 })).dataMap.list as Item[];
  if (!list?.length) throw new Error("예약 목록이 비어 있음");
  const wanted = months(today).map(([y, m]) => `${y}-${m}`), last = plus(today, DAYS_AHEAD), rows: Row[] = [];
  for (const it of list) {
    const t = word(it.eduNm).match(/어린이\s*안전체험관\s*(\d{4})년\s*(\d{1,2})\s*\.?\s*월/);
    if (!t || !wanted.includes(`${+t[1]}-${+t[2]}`) || word(it.status) !== "S" || word(it.acceptDiv) === "E") continue;
    const bookingCode = num(it.bookingCode), from = `${t[1]}-${t[2].padStart(2, "0")}-01`;
    for (const d of (await ask("/reserve/getBookingCalendarList.do", { searchSdt: from, searchEdt: monthEnd(+t[1], +t[2]), bookingCode })).list as Item[]) {
      const date = word(d.dday);
      if (date <= today || date > last) continue;
      // ableCnt는 꽉 찬 날에도 3으로 나온다. 빈자리는 정원 - 신청 인원으로 계산한다.
      const off = ["W", "H"].includes(word(d.holyday)), ok = !off && word(d.dateYn) === "Y" && num(d.ableCnt) > 0;
      const left = ok ? Math.max(num(d.limit) - num(d.applicantCnt), 0) : 0;
      rows.push({ venue, date, term: null, start: "", end: "", remaining: left, status: state(left, ok, off ? "휴무" : "예약불가") });
      if (!left || !open_(date, left)) continue;
      for (const s of (await ask("/reserve/getBookingCalendarTermList.do", { bookingCode, startEdu: date })).list as Item[]) {
        const yes = word(s.timeYn) === "Y", n = yes ? Math.max(num(s.limit) - num(s.applicantCnt), 0) : 0;
        rows.push({ venue, date, term: num(s.term), start: word(s.eduStarttime), end: word(s.eduEndtime), remaining: n, status: state(n, yes) });
      }
    }
  }
  return rows;
}

// 달력에는 회차 번호만 나온다. 2027년 1월부터 120분으로 늘었다 (2026-12-29 공지). 또 바뀌면 watcher/parse.py와 함께 고친다.
type Hours = Record<number, [string, string]>;
const HOURS: Hours = { 1: ["09:30", "11:30"], 2: ["13:00", "15:00"], 3: ["15:30", "17:30"] };
const HOURS_2026: Hours = { 1: ["10:00", "11:30"], 2: ["13:30", "15:00"], 3: ["15:30", "17:00"] };

async function play(venue: string, today: string): Promise<Row[]> {
  const site = new Site(), last = plus(today, DAYS_AHEAD), rows: Row[] = [], totals = new Map<string, number>();
  await site.text(PLAY);
  let cells = 0;
  for (const [i, [y, m]] of months(today).entries()) {
    const page = await site.text(`${PLAY}.calendar.date`, { set_date: i ? `${y}-${String(m).padStart(2, "0")}-01` : "" }, { Referer: PLAY });
    for (const [, tag, body] of page.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<a\b([^>]*\bos_link\b[^>]*)>([\s\S]*?)<\/a>/g)) {
      const date = tag.match(/data-date="([^"]+)/)?.[1] ?? "", term = num(tag.match(/data-date2="([^"]+)/)?.[1]);
      const seat = body.replace(/<[^>]+>/g, " ").match(/(\d+)\s*명\s*\/\s*(\d+)\s*명/);
      if (!seat || !HOURS[term]) continue;
      cells++;
      if (date <= today || date > last) continue;
      // 평일 1회차는 단체용이다. 예약마감 표시는 숫자보다 우선한다.
      const n = Math.max(+seat[2] - +seat[1], 0), group = term === 1 && new Date(date + "T00:00:00Z").getUTCDay() !== 6;
      const ok = !group && (/\brs_ing\b/.test(body) || !n), left = ok ? n : 0, hours = (date >= "2027" ? HOURS : HOURS_2026)[term];
      rows.push({ venue, date, term, start: hours[0], end: hours[1], remaining: left, status: state(left, ok) });
      totals.set(date, (totals.get(date) ?? 0) + left);
    }
  }
  if (!cells) throw new Error("키움뜰 달력이 비어 있음");
  return [...[...totals].map(([date, n]) => ({ venue, date, term: null, start: "", end: "", remaining: n, status: state(n, true) })), ...rows];
}

export const read = (venue: string, today = todayInKorea(), open_: Open = () => true) =>
  venue === "city_hall" ? city(venue, today, open_) : venue === "kiumtteul" ? play(venue, today) : safety(venue, today, open_);
