const $ = (id) => document.getElementById(id);
const WEEK = "일월화수목금토";
const SAVED = "gwangju-kids-family";
// 틀린 정보를 받을 곳. 팀이 정하면 주소를 넣는다. 비어 있으면 설정에 안내만 보인다.
const REPORT_URL = "";
// 오래된 휴대폰(iOS 15, 크롬 100 이전)에 없는 기능을 채운다.
if (!Array.prototype.at) Array.prototype.at = function (i) { return this[i < 0 ? this.length + i : i]; };
const until = (ms) => { if (AbortSignal.timeout) return AbortSignal.timeout(ms); const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

// 움직임 줄이기를 켠 사람에게는 움직임 없이 결과만 바로 보여 준다.
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// 남은 자리 숫자. 눈에는 0에서 올라오는 숫자를, 화면낭독기에는 최종 값만 준다.
const seats = (n, move = true) => `<b aria-hidden="true"${move ? ` data-n="${n}"` : ""}>${n}</b><span class="sr">${n}</span>자리 남음`;
function countUp(root) {
  for (const b of root.querySelectorAll("b[data-n]")) {
    const n = +b.dataset.n, t0 = performance.now();
    if (calm() || !n) continue;
    const up = (t) => { const k = Math.min(Math.max(t - t0, 0) / 400, 1); b.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1 && b.isConnected) requestAnimationFrame(up); };
    b.textContent = 0;
    requestAnimationFrame(up);
    setTimeout(() => { b.textContent = n; }, 600);  // 화면이 가려져 그리기가 멈춰도 끝 값은 남긴다
  }
}
// 한 번만 보여 주는 움직임을 다시 튼다.
const replay = (el, name) => { if (!el) return; el.classList.remove(name); void el.offsetWidth; el.classList.add(name); };
// 외부에서 읽은 글은 모두 이 함수를 거쳐 화면에 넣는다.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (url) => (/^https?:\/\//.test(url || "") ? esc(url) : "");
const won = (n) => `${n.toLocaleString("ko-KR")}원`;
const parts = (iso) => { const [y, m, d] = iso.split("-").map(Number); return { m, d, w: WEEK[new Date(y, m - 1, d).getDay()] }; };
const short = (iso) => { const p = parts(iso); return `${p.m}/${p.d} ${p.w}`; };

const AGES = { 2: "만 2세", 3: "만 3세", 4: "만 4세", 5: "만 5세", 6: "만 6세", 7: "초1", 8: "초2", 9: "초3", 10: "초4", 11: "초5", 12: "초6" };
const MAX_KIDS = 5, MAX_PEOPLE = 9;
// 아이는 태어난 해로 저장하고 눈금(AGES)은 볼 때마다 오늘 날짜로 센다. 그래서 해나 학년이 바뀌어도 고칠 것이 없다.
// 만 6세가 된 다음 해 3월에 입학한다고 본다. 조기 입학과 입학 연기는 반영하지 못한다.
const schoolYear = (now) => now.getFullYear() - (now.getMonth() < 2);
const inSchool = (year, now = new Date()) => schoolYear(now) - year >= 7;
function ageOf(k, now = new Date()) {
  if (!k.year) return k.age;  // 태어난 해를 받기 전에 저장한 미취학 아이
  if (inSchool(k.year, now)) return schoolYear(now) - k.year;
  return Math.min(now.getFullYear() - k.year - (now.getMonth() + 1 < k.month), 6);
}
const grade = (k) => { const a = ageOf(k); return AGES[a] || (a < 2 ? `만 ${Math.max(a, 0)}세` : a <= 15 ? `중${a - 12}` : "중학교 졸업"); };
// 대상에 드는 아이. 안내에 태어난 해가 적혀 있으면 나이 대신 그 해로 바로 비교한다.
const who = (x) => family.kids.filter((k) => {
  if (x.born && k.year) return x.born[0] <= k.year && k.year <= x.born[1];
  const a = ageOf(k); return !x.ages || (x.ages[0] <= a && a <= x.ages[1]);
});
// 공원이나 거리처럼 공식 안내에 나이 조건이 없는 곳. 갈 수는 있지만 "누구나"라고 적힌 것은 아니어서 말을 달리한다.
const noLimit = (x) => NO_LIMIT.test(x.target || "");
const names = (kids) => kids.map((k) => k.name || grade(k)).join(", ");
// 일부만 갈 수 있을 때만 누가 되는지 알린다.
const only = (x) => { const k = who(x); return x.ages && k.length < family.kids.length ? `${names(k)}만 대상이에요` : ""; };
const timeFits = (s, time) => time === "any" || (time === "am" ? s.start < "12:00" : s.start >= "12:00");

let data, day;
// 처음 온 사람에게는 초등 1학년 한 명을 예시로 보여 주고, 아이를 넣어 달라고 한다.
const sample = () => ({ kids: [{ year: schoolYear(new Date()) - 7 }], people: 3, time: "pm" });
let family = sample(), example = true;
const goodKid = (k) => k && (k.year ? Number.isInteger(k.year) && (inSchool(k.year) || k.month >= 1 && k.month <= 12) : AGES[k.age]);
try {
  const f = JSON.parse(localStorage.getItem(SAVED));
  // 예전에는 나이만 저장했다. 학년은 태어난 해를 알 수 있지만 만 나이로는 알 수 없어 다시 묻는다.
  if (f?.ages) f.kids = f.ages.map((a) => (a >= 7 ? { year: schoolYear(new Date()) - a } : { age: a }));
  if (f?.kids?.length && f.kids.every(goodKid) && f.people > f.kids.length) { family = { kids: f.kids, people: f.people, time: f.time, home: f.home || "" }; example = false; }
} catch { /* 저장소를 못 쓰면 예시 조건으로 */ }

// 필요한 자리 수. 보호자를 인원에 넣지 않는 곳은 아이만 센다. 확인 못 한 곳은 모자라지 않게 보호자까지 센다.
const need = (s) => (s.guardian === false ? who(s).length : family.people);

// 우리 집 조건과 안내에 적힌 규정을 하나씩 맞춰 본다. 안내에 없거나 우리가 모르는 것은 짐작하지 않고 ask(확인 필요)로 둔다.
function checks(x) {
  const kids = who(x), adults = family.people - family.kids.length, out = [], add = (state, text, brief, small = false) => out.push({ state, text, brief, small });  // small: 확인하면 좋지만 갈 수 있는지를 가르지는 않는 것
  const more = (x.rules || []).find((r) => r.kind === "per_adult_more");  // 조건이 맞으면 더 데려갈 수 있는 예외. 신청한 보호자 한 명에게만 쓴다
  if (!x.ages) add("ask", "대상 나이");
  else if (kids.length < family.kids.length) add("part", `${names(kids)}만 대상`);
  else add("ok", noLimit(x) ? "나이 제한 안내 없음" : "나이");
  if (x.venue) x.guardian === null ? add("ask", "보호자도 인원에 넣는지", "", true) : add("ok", x.guardian ? `보호자까지 ${family.people}명 예약` : `아이만 ${kids.length}명 예약`);
  for (const r of x.rules || []) {
    if (r.kind === "under" && kids.some((k) => ageOf(k) < r.n)) add("ask", r.text);  // 어린 아이가 있을 때만 물어볼 것
    if (r.kind === "ask") add("ask", r.text, "", !!r.small);
    // 만 나이로도 세는 나이로도 대상이면 물어볼 것이 없다.
    if (r.kind === "age_basis" && x.ages && kids.some((k) => { const n = k.year && new Date().getFullYear() - k.year + 1; return !n || n < x.ages[0] || n > x.ages[1]; })) add("ask", "적힌 나이가 만 나이인지");
    if (r.kind === "per_adult") kids.length <= adults * r.n ? add("ok", `보호자 1명이 아이 ${r.n}명까지`)
      : more && kids.length <= more.n + (adults - 1) * r.n ? add("if", `${more.who}라면 보호자 1명이 아이 ${more.n}명까지 돼요.${more.papers.length ? ` ${more.papers.join(", ")}를 꼭 챙기세요.` : ""}`, `${more.who}만${more.papers.length ? ", 서류 필요" : ""}`)
      : add("no", `보호자 1명이 아이 ${r.n}명까지라 보호자가 ${Math.ceil(kids.length / r.n)}명 필요`);
    if (r.kind === "age_only" && x.ages && kids.length && kids.length < family.kids.length) add("part", `${names(family.kids.filter((k) => !kids.includes(k)))}는 함께 들어갈 수 없음`);
    if (r.kind === "home") family.home === "gwangju" ? add("ok", "광주 아이만") : family.home === "other" ? add("no", "광주 아이만 이용") : add("ask", family.home ? "전남에 사는 아이도 되는지" : "광주 아이만 이용, 사는 곳을 골라 주세요", "", !family.home);
    if (r.kind === "team") family.people === r.n ? add("ok", `${r.n}명 한 팀`) : add("ask", `${r.n}명이 한 팀인데 ${family.people}명도 되는지`);
  }
  return out;
}
const FIT = { no: "안 맞음", part: "일부만 맞음", if: "조건부 가능", ask: "확인 필요", ok: "맞음" };
// 답의 상태 네 가지. 갈 수 있는지 모르는 것이 하나라도 있으면 자리가 있어도 "조건 확인필요"다.
const STATE = { ready: ["예약 가능", "now"], visit: ["바로 방문", "now"], seat: ["자리는 직접 확인", "wait"], ask: ["조건 확인필요", "wait"] };
const stateOf = (x) => (!x.ages || checks(x).some((c) => c.state === "if" || c.state === "ask" && !c.small) ? "ask" : x.how === "현장" ? "visit" : x.how || x.remaining === null ? "seat" : "ready");
const stateTag = (x) => { const [text, color] = STATE[stateOf(x)]; return `<b class="tag ${color}">${text}</b>`; };
const clash = (x) => checks(x).some((c) => c.state === "no");
const chip = (state, text) => `<span class="fit"><b class="${state}">${FIT[state]}</b> ${esc(text)}</span>`;
// 포스터 그림에서 읽은 것은 누리집 글과 맞춰 보지 못했으므로 원문을 보게 한다. 줄 전체가 원문 링크다.
const POSTER = `<span class="fit"><b class="ask">포스터에서 읽음, 확인 필요</b> 원문 보기</span>`;
// 목록 한 줄에는 가장 조심할 것만 보여 준다. 일부만 맞을 때는 물어볼 것도 같이 보여 준다.
function verdict(x) {
  const list = checks(x), of = (state) => list.filter((c) => c.state === state).map((c) => c.brief || c.text).join(", ");
  const first = Object.keys(FIT).find(of);
  return chip(first, of(first)) + (["part", "if"].includes(first) && of("ask") ? chip("ask", of("ask")) : "");
}

// 모두 함께 갈 수 있는 자리
// after: 늦어서 이 시각 뒤만, not: 이미 정했던 자리는 빼고 (trip.js가 다시 찾을 때만 쓴다)
const together = (d) => data.slots.filter((s) => s.date === d && !(family.after && s.start < family.after) && slotKey(s) !== family.not && who(s).length === family.kids.length && s.remaining >= need(s) && timeFits(s, family.time));
const matches = (d) => together(d).filter((s) => !clash(s));
const once = (s, i, all) => all.findIndex((x) => x.venue === s.venue) === i;
// 나이와 자리는 되지만 규정에 걸리는 곳. 추천하지 않고 이유와 함께 맨 뒤에 보여 준다.
const blocked = (d) => together(d).filter(clash).filter(once);
// 아이 일부만 갈 수 있는 자리. 그 아이들과, 인원에 넣는 곳이면 보호자 한 명까지 들어갈 수 있어야 한다. 장소마다 가장 빠른 하나만 보여 준다.
const partly = (d) => data.slots.filter((s) => { const n = who(s).length; return s.date === d && n && n < family.kids.length && s.remaining >= n + (s.guardian !== false) && timeFits(s, family.time) && !clash(s); }).filter(once);

const go = (url, text) => (link(url) ? `<a href="${link(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : "");
const call = (phone) => (phone ? `<a href="tel:${esc(phone.replace(/~.*/, ""))}">${esc(phone)} 전화</a>` : "");

// 그날 하는 프로그램인지. 제목에 토요일반처럼 요일이 있으면 그 요일만 본다.
const runs = (p, d) => { if (p.days) return p.days.includes(d); const w = [...p.title.matchAll(/([월화수목금토일])요일/g)].map((m) => m[1]); return !!p.start && p.start <= d && d <= p.end && (!w.length || w.includes(parts(d).w)); };
const weekend = (d) => "토일".includes(parts(d).w);
const course = (name) => { const m = name.match(/^(빛고을국민안전체험관) (.+)$/); return m ? [m[2], m[1]] : [name, ""]; };

// 지켜보기. 마감됐거나 우리 가족에게 자리가 모자란 것을 골라 두면, 새 자료를 받을 때마다 자리가 났는지 본다.
const WATCH = "gwangju-kids-watch", REFRESH = 5 * 60 * 1000;
let watching = {};
try { const w = JSON.parse(localStorage.getItem(WATCH)); if (w && typeof w === "object" && !Array.isArray(w)) watching = w; } catch { /* 저장소를 못 쓰면 이번 화면에서만 */ }
// 키움뜰은 2027년 1월부터 회차 시간이 바뀌었다. 옛 시간으로 켜 둔 알림이 끊기지 않게 새 시간으로 옮긴다.
for (const [key, w] of Object.entries(watching)) {
  const m = /^(kiumtteul\|2027-\d\d-\d\d\|)(10:00|13:30)$/.exec(key), to = m && { "10:00": "09:30", "13:30": "13:00" }[m[2]];
  if (to) { delete watching[key]; watching[m[1] + to] = { ...w, when: w.when.replace(m[2], to) }; }
}
const saveWatch = () => { try { localStorage.setItem(WATCH, JSON.stringify(watching)); } catch { /* 저장 없이 계속 */ } };
const slotKey = (s) => `${s.venue}|${s.date}|${s.start}`;

function fullItems() {
  const slots = [...data.full, ...data.slots.filter((s) => s.remaining < need(s))]
    .filter((s) => who(s).length && !clash(s) && (!s.start || timeFits(s, family.time)))
    .map((s) => ({ key: slotKey(s), date: s.date, left: s.remaining, need: need(s), name: s.name, when: `${short(s.date)} ${s.start || "하루 전체"}`, only: only(s), src: s }));
  const programs = data.programs.filter((p) => p.remaining === 0 && ["접수중", "대기자접수"].includes(p.status) && who(p).length)
    .map((p) => ({ key: `program|${p.id}`, date: p.start || "9", left: 0, name: p.title, when: `${p.start ? short(p.start) : "날짜 미확인"} · ${p.library}`, only: only(p), src: p }));
  return [...slots, ...programs].sort((a, b) => a.date.localeCompare(b.date) || a.when.localeCompare(b.when));
}
// 지켜보던 것 가운데 지금 신청할 수 있는 것
function hit(key) {
  const [venue, date, start] = key.split("|");
  if (venue === "program") {
    const p = data.programs.find((x) => key === `program|${x.id}` && x.status === "접수중" && x.remaining > 0);
    return p && { left: p.remaining, name: p.title, when: p.start ? short(p.start) : "날짜 미확인", url: p.url };
  }
  const s = data.slots.find((x) => x.venue === venue && x.date === date && (!start || x.start === start) && x.remaining >= watching[key].people);
  return s && { left: s.remaining, name: s.name, when: `${short(s.date)} ${s.start}`, url: s.url };
}

// 마감된 자리 대신 같은 날 갈 만한 곳. 날짜, 나이, 이용 규정을 정해 둔 순서로 맞춰 고르고, 맞는 곳이 없으면 채우지 않는다.
const showing = (e, d) => parts(d).w !== "월" && !d.endsWith("-01-01") && e.start <= d && d <= e.end;  // 미술관은 월요일과 1월 1일에 쉰다
// 공연과 키즈카페 안내에 적힌 이용 나이. 읽지 못하면 null이고 "나이 확인 필요"로 둔다.
function ageLimit(text) {
  if (/전체\s*관람|^나이 제한 안내 없음/.test(text || "")) return [0, 99];
  const range = /(\d+)\s*(개월|세)\s*~\s*(\d+)\s*세/.exec(text || ""), upto = /^(\d+)세 이하(?=,|$)/.exec(text || "");
  if (range) return [range[2] === "세" ? +range[1] : Math.ceil(range[1] / 12), +range[3]];
  if (upto) return [0, +upto[1]];
  const m = /(\d+)\s*(개월|세)\s*이상/.exec(text || "");
  return m && [m[2] === "세" ? +m[1] : Math.ceil(m[1] / 12), 99];
}
// 남은 자리를 읽지 않는 시설. 그날 여는 곳만 쓰고, 예매가 필요한지 그냥 가도 되는지를 먼저 말한다.
const SPOT = { 예매: "신청처에서 확인", 현장: "예약 없이 가요" };
// 나들이 DB에서 온 곳(db)은 손으로 확인한 시설 뒤에 둔다. 그 안에서는 나이가 적힌 곳, 나이 제한 안내가 없는 곳, 나이를 모르는 곳, 겨울에 덜 맞는 곳(later) 순서로 놓고, 한 장소가 줄줄이 나오지 않게 장소마다 하나씩 돌아가며 놓는다.
const spotsOn = (d) => {
  const on = (data.spots || []).filter((s) => !s.closed[d] && who(s).length).map((s) => (s.ask?.[d] ? { ...s, rules: [...(s.rules || []), { kind: "ask", text: s.ask[d] }] } : s));
  const met = {}, back = (s) => (s.later ? 3 : 0) + (!s.ages ? 2 : noLimit(s) ? 1 : 0), more = on.filter((s) => s.db).sort((a, b) => back(a) - back(b)).map((s) => ({ s, nth: met[s.at] = (met[s.at] || 0) + 1 }));
  return [...on.filter((s) => !s.db), ...more.sort((a, b) => back(a.s) - back(b.s) || a.nth - b.nth).map((x) => x.s)];
};
const unsureOf = (s) => checks(s).filter((c) => c.state === "ask" && !c.small).map((c) => c.text).join(", ");
const spotView = (s, doubt = unsureOf(s)) => ({ other: { kind: doubt ? STATE.ask[0] : SPOT[s.how], ask: doubt, phone: doubt && s.phone, title: s.name, facts: spotFacts(s), seen: `${short(s.checked)} ${s.db ? "안내" : "공식 안내"}에서 확인한 내용이에요.`, url: s.url, action: s.how === "예매" && !doubt ? "예매 화면에서 자리 보기" : "이용 안내 보기",
  sub: s.how === "예매" ? "남은 자리는 신청처에서 확인해 주세요." : "붐비면 기다릴 수 있어요. 갑자기 쉬는 날도 있으니 가기 전에 공식 안내를 봐 주세요." } });
// 자동으로 읽는 전시는 시립미술관 것이다. 2026-12-31에 본 관람 안내에 나이 조건이 없었다.
const EXHIBIT_AGE = { ages: [0, 99], target: "나이 제한 안내 없음" };
const showView = (s) => ({ other: { kind: "공연", title: s.title, facts: [["📍", "장소", s.place], ["🕘", "시간", s.times], ["💳", "요금", feeAs(s.fee)], ["👧", "나이", ageAs(s.target)]], url: s.url, action: "예매 안내" } });
const exhibitionView = (e) => ({ other: { kind: "전시", title: e.title, facts: [["📍", "장소", e.place], ["📅", "기간", `${short(e.end)}까지`], ["💳", "요금", feeAs(e.fee)], ["👧", "나이", ageAs(EXHIBIT_AGE.target)]], url: e.url, action: "전시 안내" } });
// 안내에 적힌 시간으로 오전이나 오후에 여는지 본다. "평일 …, 토요일 …"이나 "화~금 …, 주말 …"이면 그 요일 것만, "10:00~17:00"이면 그 사이를 모두 여는 것으로 본다.
function hoursOn(hours, d) {
  const text = hours.replace(/\([^)]*\)/g, ""), marks = [...text.matchAll(/(^|[\s,])(평일|주말|[월화수목금토일](?:요일)?(?:[~·][월화수목금토일](?:요일)?)*)(?:·공휴일)?(?=\s)/g)], w = parts(d).w;
  const has = (label) => (label === "평일" ? !weekend(d) : label === "주말" ? weekend(d) : label.replace(/요일/g, "").split("·").some((x) => { const [a, b = a] = x.split("~").map((c) => WEEK.indexOf(c)), n = WEEK.indexOf(w); return a <= b ? a <= n && n <= b : n >= a || n <= b; }));
  return marks.filter((m) => has(m[2])).map((m) => text.slice(m.index + m[0].length, marks[marks.indexOf(m) + 1]?.index)).join(" ") || text;
}
function openAt(hours, d, time) {
  if (time === "any") return true;
  const list = hoursOn(hours, d).match(/\d\d:\d\d(?:~\d\d:\d\d)?/g) || [];
  return !list.length || list.some((t) => { const [from, to = from] = t.split("~"); return time === "am" ? from < "12:00" : from >= "12:00" || to > "13:00"; });
}
// 자리를 읽지 않지만 갈 수 있는 곳. 공연과 전시는 부모가 그 종류를 찾을 때와, 종류를 말하지 않아 두루 추천할 때(talk.js) 넣는다.
const SEE = ["공연·영화", "전시"], seesOn = (d) => SEE.flatMap((k) => visitsOn(d, k));
const outside = (x) => !!x.outdoor || prepOf(x).where === "실외";
const visitsOn = (d, kind = "") => [
  ...spotsOn(d).filter((s) => !s.db).map((s) => ({ ...s, ...spotView(s) })),
  ...(kind !== "공연·영화" ? [] : data.shows.filter((s) => s.days.includes(d)).map((s) => ({ kind: "show", days: s.days, name: s.title, gu: s.place, hours: s.times, how: "예매", ages: ageLimit(s.target), kinds: [kind], ...showView(s) }))),
  ...(kind !== "전시" ? [] : data.exhibitions.filter((e) => showing(e, d)).map((e) => ({ kind: "exhibit", name: e.title, gu: e.place, hours: "", how: "현장", ...EXHIBIT_AGE, kinds: [kind], ...exhibitionView(e) }))),
  ...spotsOn(d).filter((s) => s.db).map((s) => ({ ...s, ...spotView(s) })),
].filter((x) => who(x).length === family.kids.length && `visit|${x.name}|${d}` !== family.not && !(family.dry && (outside(x) || x.kinds?.includes("동물"))) && openAt(x.hours, d, family.after >= "12:00" ? "pm" : family.time) && (!kind || x.kinds?.includes(kind)));
// 키즈카페. 빈자리는 읽지 못하므로 남은 자리를 모르는 것(null)으로 둔다. 키로만 제한하는 곳은 나이를 몰라 "조건 확인필요"가 된다.
// 부모가 키즈카페를 찾으면 여는 곳을 모두, 아니면 이용 나이를 알고 요금이 후기에서 온 값이 아닌 곳(sure)만 쓴다.
const cafeVisit = (c, d) => { const ages = ageLimit(c.limit); return { kind: "cafe", name: c.name, gu: [c.gu, c.address].filter(Boolean).join(" "), hours: weekend(d) && c.weekend_hours || "", how: "", tip: c.limit, url: c.url, what: "키즈카페", kinds: ["놀이"], ages, target: c.limit || "", outdoor: false, remaining: null, sure: !!ages && !c.fee_from }; };
const cafeOther = (c, d) => {
  const shut = c.closed[d], lines = shut ? [c.gu, shut] : weekend(d) ? [`${c.gu} · ${c.weekend_hours || "시간은 확인 못 함"}`, c.weekend_2h_fee ? `주말 2시간 ${won(c.weekend_2h_fee)}${c.fee_from ? ` (${c.fee_from})` : ""}` : c.fee_note, cafeLimit(c)] : [c.gu, c.fee_note?.startsWith("평일") ? c.fee_note : "평일 시간과 요금은 확인 못 함", cafeLimit(c), c.ask?.[d] && `확인 필요: ${c.ask[d]}`];
  return { kind: shut ? "쉬는 날" : "키즈카페", title: c.name, lines, sub: `${short(c.checked)}에 확인한 내용이에요. 빈자리는 알 수 없어요.`, url: c.url, action: "업체 안내" };
};
const cafesOn = (d, all) => data.cafes.filter((c) => !c.closed[d]).map((c) => ({ ...cafeVisit(c, d), other: cafeOther(c, d) }))
  .filter((x) => (all || x.sure) && who(x).length === family.kids.length && `visit|${x.name}|${d}` !== family.not && openAt(x.hours, d, family.after >= "12:00" ? "pm" : family.time));
function instead({ src, date: d }) {
  if (!src || !data.days.includes(d)) return [];
  const kids = who(src), fits = (x) => kids.every((k) => who(x).includes(k)), whom = names(kids);
  const minutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const far = (s) => (src.venue && src.start ? Math.abs(minutes(s.start) - minutes(src.start)) : minutes(s.start));
  const unsure = (x) => checks(x).filter((c) => ["ask", "if"].includes(c.state)).length;
  const aged = (x) => (noLimit(x) ? "나이 제한 안내 없음" : x.ages ? `대상(${x.target})에 ${whom} 포함` : "");
  const slots = [...matches(d), ...partly(d)].filter((s) => fits(s) && s.remaining >= need(s) && s !== src)
    .sort((a, b) => (b.venue === src.venue) - (a.venue === src.venue) || unsure(a) - unsure(b) || far(a) - far(b) || b.remaining - a.remaining).filter(once)
    .map((s) => ({ x: s, group: course(s.name)[1] || s.name, big: s.remaining, unit: "자리", title: s.name, url: s.url, action: "신청",
      why: [s.venue === src.venue ? "같은 체험, 다른 시간" : "같은 날", `${s.start} ${s.remaining}자리 남음`, aged(s)] }));
  // 며칠 이어지는 강좌는 하루 나들이를 대신하지 못하고, 중간에 들어갈 수도 없어 뺀다.
  const books = data.programs.filter((p) => p !== src && (p.days || p.start === p.end) && !p.open_end && p.status === "접수중" && p.remaining !== 0 && runs(p, d) && fits(p) && !clash(p))
    .map((p) => ({ x: p, group: p.library, big: p.remaining ?? "?", unit: p.remaining === null ? "자리 미확인" : "자리", title: p.title, url: p.url, action: p.poster ? "원문" : "신청",
      why: [`같은 날 ${p.library}`, p.remaining === null ? "신청 받는 중" : `${p.remaining}자리 남음`, aged(p)] }));
  let list = [...slots, ...books];
  if (!list.length) {
    const other = (group, x, title, url, why) => ({ x, group, big: "", unit: group, title, url, action: "안내", why });
    list = [
      ...spotsOn(d).sort((a, b) => !!a.db - !!b.db || (b.how === "현장") - (a.how === "현장")).map((s) => other(SPOT[s.how], s, s.name, s.url, [s.hours, s.fee, s.target])),
      ...data.shows.filter((s) => s.days.includes(d) && s.times.split(",").some((t) => timeFits({ start: t.trim() }, family.time)))
        .map((s) => other("공연", { ages: ageLimit(s.target) }, s.title, s.url, [`같은 날 ${s.times}`, s.place, s.target])),
      ...data.exhibitions.filter((e) => showing(e, d)).sort((a, b) => /어린이/.test(b.title) - /어린이/.test(a.title))
        .map((e) => other("전시", EXHIBIT_AGE, e.title, e.url, ["같은 날 여는 전시", e.place, e.fee])),
      ...data.cafes.filter((c) => !c.closed[d] && !c.ask?.[d]).map((c) => other("키즈카페", { ages: ageLimit(c.limit) }, c.name, c.url, ["확인된 휴무 없음", c.gu, cafeLimit(c)])),
    ].filter((o) => fits(o.x)).sort((a, b) => !a.x.ages - !b.x.ages);
  }
  const [first] = list, second = first && (list.find((o) => o.group !== first.group && !o.x.ages === !first.x.ages) || list[1]);  // 두 번째는 되도록 다른 곳에서
  return [first, second].filter(Boolean);
}
// 자리 나면 알림을 켜는 종
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
// 마감된 자리는 시설 하나에 카드 하나로 묶고, 그 안에 날짜와 시간을 한 줄씩 둔다.
// 부모가 맡겨 둔 것을 가까운 날부터 보여 주고, 그 아래에 아직 맡기지 않은 마감 자리를 몇 개만 둔다.
const CAN = 3;
function showWatch() {
  const items = fullItems(), off = (attr, key, name) => `<button type="button" ${attr}="${esc(key)}" aria-label="${esc(`${name} 알림 끄기`)}">끄기</button>`;
  // 조건을 바꿨거나 그 사이트를 못 읽은 동안에도 맡긴 것은 남긴다.
  const seats = Object.entries(watching).map(([key, w]) => {
    const i = items.find((x) => x.key === key), h = hit(key), left = i ? i.left : data.full.some((s) => key.startsWith(`${s.venue}|${s.date}|`)) ? 0 : null;
    const [color, state] = h ? [" now", `${h.left}자리 났어요`] : left === null ? ["", "확인 중"] : left ? [" wait", `${left}자리뿐`] : ["", "아직 마감"];
    return { date: w.date, html: `<li class="item"><button type="button" class="what" data-alt="${esc(key)}"><strong>${esc(w.name)}</strong><span>${esc(w.when)}</span><span><b class="tag${color}">${state}</b>${esc(i?.only || "")}</span></button>${off("data-watch", key, `${w.name} ${w.when}`)}</li>` };
  });
  const opens = Object.entries(opening).map(([key, w]) => {
    const n = stage(w);
    return { date: opensAt(w.apply).day, html: `<li class="item"><a class="what" href="${link(w.url)}" target="_blank" rel="noopener"><strong>${esc(w.name)}</strong><span>${esc(`${w.library} · ${openWhen(w)}`)}</span><span><b class="tag${n === 3 ? " now" : ""}">${n ? label(w, n) : "신청 전"}</b></span></a>${off("data-open", key, `${w.name} 접수 시작`)}</li>` };
  });
  const list = [...seats, ...opens].sort((a, b) => a.date.localeCompare(b.date));
  const free = items.filter((i) => !watching[i.key]), first = free.filter((i, n) => free.findIndex((x) => x.name === i.name) === n).slice(0, CAN);  // 앞의 몇 개는 서로 다른 곳으로
  const can = [...first, ...free.filter((i) => !first.includes(i))].map((i) => `<li class="item"><button type="button" class="what" data-alt="${esc(i.key)}"><strong>${esc(i.name)}</strong><span>${esc(i.when)}</span><span><b class="tag">${i.left ? `${i.left}자리뿐` : "마감"}</b>${esc(i.only || "")}</span></button><button type="button" data-watch="${esc(i.key)}" aria-pressed="false" aria-label="${esc(`${i.name} ${i.when} 자리 나면 알림 받기`)}">${BELL}알림 받기</button></li>`);
  const spread = $("canlist").querySelector("details")?.open;  // 펼쳐 둔 것은 다시 그려도 펼친 채로 둔다
  $("canwatch").hidden = !can.length;
  $("canlist").innerHTML = can.length ? `<li class="place"><ul>${can.slice(0, CAN).join("")}</ul>${can.length > CAN ? `<details${spread ? " open" : ""}><summary>${can.length - CAN}개 더 보기</summary><ul>${can.slice(CAN).join("")}</ul></details>` : ""}</li>` : "";
  $("watch-title").textContent = list.length ? `맡겨 둔 알림 ${list.length}개` : "맡겨 둔 알림이 없어요";
  $("watch-note").textContent = list.length ? KEEP_OPEN : can.length ? "아래에서 알림 받기를 누르면 여기에 모여요." : "지금은 마감된 곳이 없어요. 둘러보기에서 갈 곳을 골라 봐요.";
  $("watch-note").classList.toggle("lone", !list.length);
  $("full").innerHTML = list.length ? `<li class="place"><ul>${list.map((x) => x.html).join("")}</ul></li>` : "";
  $("watch-find").hidden = !!(list.length || can.length);
  showCount();
}
// 켜 둔 알림 수는 알림 탭에 붙인다.
function showCount() {
  const n = Object.keys(watching).length + Object.keys(opening).length;
  $("count").hidden = !n;
  $("count").textContent = n;
  $("count").parentElement.setAttribute("aria-label", n ? `알림, 켜 둔 알림 ${n}개` : "알림");
}
// 알림을 켜고 끈다. 둘러보기의 마감된 곳, 기다리는 화면, 알림 탭이 함께 쓴다.
function watchClick(e) {
  const alt = e.target.closest("[data-alt]")?.dataset.alt;
  if (alt) return open({ name: "wait", key: alt });
  const key = e.target.closest("[data-watch]")?.dataset.watch;
  if (!key) return;
  if (watching[key]) delete watching[key];
  else {
    const i = fullItems().find((x) => x.key === key);
    watching[key] = { name: i.name, when: i.when, date: i.date, people: i.need ?? 1, told: false };
    askNotice();
  }
  const on = !!watching[key];
  saveWatch(); showWatch(); showFresh(); showList();
  if (stack.at(-1)?.name === "wait") drawWait();
  // 누른 버튼이 다른 자리로 옮겨 가도 초점이 따라가게 한다.
  const again = [...document.querySelectorAll("[data-watch]")].filter((b) => b.dataset.watch === key && b.offsetHeight);
  (again.find((b) => e.currentTarget.contains(b)) || again[0] || $("watch-title")).focus({ preventScroll: true });
  // 켰을 때만 종이 한 번 흔들리고 알림 탭 숫자가 톡 커진다. 끌 때는 조용히.
  if (on) { for (const b of again) b.classList.add("rang"); replay($("count"), "pop"); navigator.vibrate?.(10); }
}
$("scr-wait").onclick = watchClick;
$("watch").onclick = (e) => (e.target.closest("[data-open]") ? openClick(e) : watchClick(e));
$("canwatch").onclick = watchClick;
$("watch-find").onclick = () => goTab("find");
$("list").addEventListener("click", (e) => { if (e.target.closest("[data-watch]")) watchClick(e); });
// 새로 난 자리만 한 번 알린다. 다시 마감되면 다음에 또 알릴 수 있게 되돌린다.
function tell() {
  for (const [key, w] of Object.entries(watching)) {
    if (w.date < data.days[0]) { delete watching[key]; continue; }
    const h = hit(key);
    if (h && !w.told) notice("지켜보던 자리가 났어요", `${h.name} ${h.when} · ${h.left}자리`, key);
    w.told = !!h;
  }
  saveWatch();
}

// 접수 시작 알림. 같은 곳에서 같은 때 열리는 것은 한 번에 켠다.
const OPENS = "gwangju-kids-opens";
let opening = {};
try { const o = JSON.parse(localStorage.getItem(OPENS)); if (o && typeof o === "object" && !Array.isArray(o)) opening = o; } catch { /* 저장소를 못 쓰면 이번 화면에서만 */ }
const saveOpening = () => { try { localStorage.setItem(OPENS, JSON.stringify(opening)); } catch { /* 저장 없이 계속 */ } };
const KEEP_OPEN = "앱을 켜 둔 동안만 알려 드려요. 휴대폰에서는 화면 맨 위에만 나올 수 있어요.";
const askNotice = () => { if ("Notification" in window && Notification.permission === "default") return Notification.requestPermission(); };
// 휴대폰 크롬은 이 방식의 알림을 막는다. 그때는 화면 맨 위 안내만 나온다.
const notice = (title, body, tag) => { try { if (Notification.permission === "granted") new Notification(title, { body, tag }); } catch { /* 화면 안내로 대신 */ } };
// "2027.01.05 09:00 ~ ..."에서 시작 때를 읽는다. 시각이 없으면 timed가 false다. 모두 한국 시각.
function opensAt(apply) {
  const m = /^(\d{4})\.(\d\d)\.(\d\d)(?: (\d\d:\d\d))?/.exec(apply || "");
  return m && { day: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] || "", timed: !!m[4], at: Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4] || "00:00"}:00+09:00`) };
}
const openKey = (p) => { const o = opensAt(p.apply); return o ? `${p.library}|${o.day} ${o.time}` : ""; };
const HOUR = 3600 * 1000;
// 지금 알릴 것. 0 아직, 1 내일 시작, 2 곧 시작(시각을 모르면 오늘 시작), 3 신청 중, 4 끝났거나 자리 없음
function stage(w, now = Date.now()) {
  const o = opensAt(w.apply), list = data.programs.filter((p) => w.ids.includes(p.id));
  const made = Date.parse(`${data.made.replace(" ", "T")}:00+09:00`), started = o.timed ? now >= o.at : list.some((p) => p.status !== "접수예정");
  if (list.some((p) => p.status === "접수중" && p.remaining !== 0)) return 3;
  // 시작한 뒤에 읽은 자료인데도 신청 중인 것이 없으면 찬 것이다. 손으로 적은 곳은 알 수 없어 신청 중으로 둔다.
  if (made > o.at + (o.timed ? HOUR : 24 * HOUR) && !list.some((p) => p.status === "접수예정" || p.status.startsWith("신청 가능"))) return 4;
  if (started && list.every((p) => p.status === "대기자접수" || p.remaining === 0) && list.length) return 4;
  if (o.timed && now >= o.at) return 3;
  if (now >= (o.timed ? o.at - HOUR / 6 : o.at + 8 * HOUR)) return 2;
  return now >= o.at - (o.timed ? 24 : 16) * HOUR ? 1 : 0;
}
const openWhen = (w) => { const o = opensAt(w.apply); return `${short(o.day)} ${o.time || "(시각은 누리집 확인)"}`; };
const SAY = ["", "내일 신청이 열려요", "곧 신청이 열려요", "신청이 열렸어요", "벌써 찼거나 끝났어요"];
const LABEL = ["", "내일", "곧", "열림", "마감"];
// 시각을 모르는 곳은 그날이 지나도 접수 중인지 확인되지 않을 수 있다.
const undated = (w, n) => n === 2 && !opensAt(w.apply).timed && (Date.now() < opensAt(w.apply).at + 24 * HOUR ? ["오늘 신청이 열려요", "오늘"] : ["신청이 시작됐는지 확인해 보세요", "확인"]);
const say = (w, n) => (undated(w, n) || [SAY[n]])[0], label = (w, n) => (undated(w, n) || [, LABEL[n]])[1];
// 단계가 넘어갈 때마다 한 번씩만 알린다.
function tellOpening() {
  let changed = false;
  for (const [key, w] of Object.entries(opening)) {
    const o = opensAt(w.apply), n = stage(w);
    if (Date.now() > o.at + 7 * 24 * HOUR) { delete opening[key]; changed = true; continue; }
    if (n === w.stage) continue;
    if (n > w.stage) notice(say(w, n), `${w.name} · ${w.library} · ${openWhen(w)}`, `open|${key}`);
    w.stage = n; changed = true;
  }
  if (changed) saveOpening();
  return changed;
}
function openClick(e) {
  const key = e.target.closest("[data-open]")?.dataset.open;
  if (!key) return;
  if (opening[key]) delete opening[key];
  else {
    const list = data.programs.filter((p) => who(p).length && openKey(p) === key), [p] = list;
    opening[key] = { ids: list.map((x) => x.id), apply: p.apply, library: p.library, url: p.url, name: list.length > 1 ? `${p.title} 외 ${list.length - 1}개` : p.title };
    opening[key].stage = stage(opening[key]);
    askNotice();
  }
  saveOpening(); showFresh(); showWatch(); showPrograms();
  const again = [...$("early").querySelectorAll("[data-open]")].find((b) => b.dataset.open === key);
  (again || $("watch-title")).focus({ preventScroll: true });
  if (opening[key]) { again?.classList.add("rang"); replay($("count"), "pop"); navigator.vibrate?.(10); }
}
$("early").onclick = openClick;

// 꽉 찼다가 다시 열린 자리. 날짜와 상관없이 우리 가족 조건에 맞으면 맨 위에 알린다.
function showFresh() {
  const hits = Object.keys(watching).map((key) => ({ key, ...hit(key) })).filter((h) => h.url);
  const list = data.days.flatMap(matches).filter((s) => s.reopened && !hits.some((h) => h.name === s.name && h.when === `${short(s.date)} ${s.start}`)).slice(0, 3);
  const opens = Object.values(opening).map((w) => ({ w, n: stage(w) })).filter((x) => x.n).sort((a, b) => (a.n === 4) - (b.n === 4) || b.n - a.n);
  const seats = hits.length || list.length, live = opens.filter((x) => x.n === 3).length;
  $("fresh").hidden = !seats && !opens.length;
  document.title = hits.length ? `자리 났어요 (${hits.length}) · 갈랑가` : live ? `신청 열렸어요 (${live}) · 갈랑가` : "갈랑가";
  // 홈에는 부모가 맡겨 둔 것만 하나 알린다. 맡기지 않은 새 빈자리는 알림 탭에서만 보여 준다.
  const head = hits.length ? "지켜보던 자리가 났어요" : opens.length ? say(opens[0].w, opens[0].n) : "";
  const [h] = hits, [o] = opens;
  news = head ? h ? { say: head, name: h.name, info: h.when, it: { wait: h.key } } : { say: head, name: o.w.name, info: `${o.w.library} · ${openWhen(o.w)}`, it: { tab: "alert" } } : null;
  showHome();
  const openHtml = opens.length ? `<h2>${say(opens[0].w, opens[0].n)}</h2><ul class="open">${opens.map(({ w, n }) => row(label(w, n), "", w.name, `${w.library} · ${openWhen(w)}`, w.url, n === 3 ? "신청" : "보기")).join("")}</ul>` : "";
  const part = (title, rows) => (rows.length ? `<h2>${title}</h2><ul class="open">${rows.join("")}</ul>` : "");
  // 맡긴 것을 먼저, 맡기지 않았지만 새로 난 자리는 맨 뒤에 둔다.
  $("fresh").innerHTML = part("지켜보던 자리가 났어요", hits.map((h) => row(h.left, "자리", h.name, h.when, h.url))) + openHtml
    + part("새로 빈자리가 생겼어요", list.map((s) => row(s.remaining, "자리", s.name, `${short(s.date)} ${s.start} · ${short(s.reopened.slice(0, 10))} ${s.reopened.slice(11)} 발견`, s.url)));
}

// 신청할 수 있는 곳 한 줄: 남은 자리, 이름, 시간, 신청 단추
const row = (big, unit, title, sub, url, action = "신청", fit = "") => `<li><a href="${link(url)}" target="_blank" rel="noopener"><span class="left${/^[\d?]*$/.test(big) ? "" : " word"}"><b>${esc(big)}</b>${esc(unit)}</span>
  <span class="what"><strong>${esc(title)}</strong><span>${esc(sub)}</span>${fit}</span><span class="apply">${esc(action)}</span></a></li>`;

// 그날 신청할 수 있는 것. 체험은 장소마다 한 줄로 묶고, 가장 빠른 시간의 자리를 크게 보여 준다.
function openOn(d) {
  const groups = new Map();
  for (const s of [...matches(d), ...partly(d)]) groups.set(s.venue, [...(groups.get(s.venue) || []), s]);
  const plays = [...groups.values()].map((list) => {
    const [s] = list, [title, site] = course(s.name);
    return { slot: s, site, list, all: who(s).length === family.kids.length, html: row(s.remaining, "자리", title, list.map((x) => x.start).join(", "), s.url, "신청", verdict(s)) };
  });
  const books = data.programs.filter((p) => runs(p, d) && p.status === "접수중" && p.remaining !== 0 && who(p).length)
    .map((p) => ({ x: p, bad: clash(p), all: who(p).length === family.kids.length && (p.remaining === null || p.remaining >= family.kids.length), html: row(p.remaining ?? "?", p.remaining === null ? "자리 미확인" : "자리", p.title, [p.library, p.target, p.open_end && "이날 개강", p.ai && "AI가 찾음"].filter(Boolean).join(" · "), p.url, p.poster ? "원문" : "신청", verdict(p) + (p.poster ? POSTER : "")) }));
  const no = blocked(d).map((s) => ({ slot: s, bad: true, html: row(s.remaining, "자리", course(s.name)[0], s.start, s.url, "보기", verdict(s)) }));
  return [...plays, ...books, ...no];
}

// 모두 함께 갈 수 있는 것과 아이 일부만 갈 수 있는 것을 나눠 센다.
function canGo(d) {
  const list = openOn(d).filter((o) => !o.bad), all = list.filter((o) => o.all).length;
  return { n: list.length, all, some: list.length - all };
}

// 가장 최근에 확인한 때. 지난 시간은 1분마다 다시 적는다.
let lastSeen = 0, news = null;
const ago = () => { const m = Math.max(Math.floor((Date.now() - lastSeen) / 60000), 0); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : `${Math.floor(m / 60)}시간 전`; };
function tick() { for (const el of document.querySelectorAll("[data-ago]")) el.textContent = ago(); if (data) showQuick(); }

// 목록 한 줄. 홈, 둘러보기, 기다리는 화면이 같은 모양을 쓴다. 왼쪽은 남은 자리 큰 숫자, 가운데는 이름과 정보 한 줄, 오른쪽은 열기.
// 빈 화면에 두는 작은 선 그림. 꾸밈이라 화면낭독기에는 읽히지 않는다.
const art = (path) => `<svg class="art" viewBox="0 0 64 64" aria-hidden="true">${path}</svg>`;
const ART = { day: art('<rect x="10" y="14" width="44" height="40" rx="6"/><path d="M10 26h44M22 8v10M42 8v10M24 40h16"/>'), find: art('<circle cx="28" cy="28" r="16"/><path d="m40 40 14 14M22 28h12"/>'), bell: art('<path d="M16 44V30a16 16 0 0 1 32 0v14l4 6H12zM27 54a5 5 0 0 0 10 0M32 10v4"/>') };
const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const reg = [];  // 줄을 눌렀을 때 열 것. 줄의 data-i가 가리킨다
const ref = (it) => reg.push(it) - 1;
const shortSite = (t) => (t || "").replace("빛고을국민안전체험관", "빛고을").replace("시청 어린이 안전체험관", "시청").replace(" 실내놀이터", "");
const mini = (text, label = "") => (text ? `<b class="mini"${label ? ` role="img" aria-label="${esc(label)}"` : ""}>${esc(text)}</b>` : "");
// 확인할 것이 있으면 문장 대신 노란 점 하나, 남매면 누가 갈 수 있는지 짧은 꼬리표
const flag = (x) => (checks(x).some((c) => ["ask", "if"].includes(c.state)) ? '<i class="yd" role="img" aria-label="확인 필요"></i>' : "") + (family.kids.length > 1 ? mini(who(x).length === family.kids.length ? "함께" : `${names(who(x))}만`) : "");
function line(it, { big = "", unit = "", icon = "", name, info = [], raw = "", tags = "", tag = "", dim = false, ok = false, watch = null }) {
  // 정보 줄은 스무 자를 넘지 않게 뒤쪽 정보부터 덜어 낸다.
  info = info.filter(Boolean);
  while (info.length > 1 && info.join(" · ").length > 20) info.pop();
  if (info[0]?.length > 20) info[0] = `${info[0].slice(0, 19)}…`;
  const on = watch && !!watching[watch.key];
  return `<li class="r${dim ? " dim" : ""}${ok ? " ok" : ""}${tag ? " tall" : ""}"><button type="button" class="rm" data-i="${ref(it)}"><span class="n${/^[\d?]+$/.test(big) ? "" : " word"}">${icon || `<b>${esc(big)}</b>`}${unit ? `<small>${esc(unit)}</small>` : ""}</span>
    <span class="t">${tag ? `<small class="tg">${esc(tag)}</small>` : ""}<strong>${esc(name)}</strong><span class="s"><span>${esc(info.join(" · "))}${raw}</span>${tags}</span></span>${CHEV}</button>
    ${watch ? `<button type="button" class="ib" data-watch="${esc(watch.key)}" aria-pressed="${on}" aria-label="${esc(`${watch.name} ${watch.when} ${on ? "알림 끄기" : "자리 나면 알림 받기"}`)}">${BELL}<span>${on ? "켜짐" : "알림 받기"}</span></button>` : ""}</li>`;
}

// 홈 아래쪽. 맡겨 둔 곳은 가장 급한 것 하나만, 내 나들이는 가장 최근 메시지 하나만 보여 준다.
let hitsSeen = null;
function showHome() {
  const keys = Object.keys(watching).sort((a, b) => watching[a].date.localeCompare(watching[b].date)), hits = keys.filter((k) => hit(k)), more = (n) => (n > 1 ? `외 ${n - 1}` : "");
  const bellIcon = BELL.replace("<svg", '<svg class="pic"'), opens = Object.keys(opening).length;
  const done = Object.keys(applied).filter((k) => applied[k].state === "done" && applied[k].date >= today()).sort((a, b) => applied[a].date.localeCompare(applied[b].date));
  let kept = "";
  const mineLine = trip ? tripHome() : "";
  if (hits.length) { const h = hit(hits[0]); kept = line({ wait: hits[0] }, { big: `${h.left}`, unit: "자리", tag: "자리 났어요 · 신청", name: course(h.name)[0], info: [h.when, more(hits.length)], ok: true }); }
  else if (mineLine) kept = "";  // 정한 나들이가 있으면 자리가 난 것만 함께 보여 준다
  else if (news) kept = line(news.it, { icon: bellIcon, tag: news.say, name: course(news.name)[0], info: [news.info], ok: true });
  else if (done.length) { const a = applied[done[0]], when = [short(a.date), a.start].filter(Boolean).join(" ");
    kept = line({ other: { kind: "신청함", title: course(a.name)[0], lines: [when, "신청했다고 적어 둔 곳이에요. 확정됐는지는 공식 누리집에서 봐요."], url: a.url, action: "공식 누리집 보기" } }, { icon: bellIcon.replace(/<path[^>]*>/, '<path d="m5 12 5 5 9-10"/>'), tag: "신청함", name: course(a.name)[0], info: [when, more(done.length)], ok: true }); }
  else if (keys.length) { const w = watching[keys[0]]; kept = line({ wait: keys[0] }, { icon: bellIcon, tag: "맡겨 둔 곳", name: course(w.name)[0], info: [w.when, "아직 없음"], raw: ` · <span data-ago>${ago()}</span>${keys.length > 1 ? ` · ${more(keys.length)}` : ""}` }); }
  else if (opens) kept = line({ tab: "alert" }, { icon: bellIcon, tag: "맡겨 둔 곳", name: `접수 시작 알림 ${opens}개`, info: ["열리면 알려 줄게요"] });
  $("kept").innerHTML = (kept || mineLine) && `<ul class="rows">${kept}${mineLine}</ul>`;
  // 화면을 보고 있는 동안 자리가 난 순간에만 한 번 움직인다. 처음 그릴 때는 가만히 둔다.
  if (hitsSeen !== null && hits.length > hitsSeen) {
    const b = $("kept").querySelector(".n b");
    $("kept").querySelector(".r").classList.add("won");
    b.dataset.n = b.textContent;
    countUp($("kept"));
    if (!calm()) navigator.vibrate?.(200);
  }
  hitsSeen = hits.length;
  $("pick").innerHTML = "";  // 자료를 받지 못했을 때의 안내만 여기에 둔다
}

// 키는 받지 않으므로 키 제한은 부모가 보고 판단하게 한다.
const cafeLimit = (c) => (/키 \d/.test(c.limit || "") ? `확인 필요: ${c.limit}` : c.limit);
// 둘러보기. 고른 날에 갈 수 있는 것을 종류와 함께 한 줄씩 만든다. 설명은 줄을 눌러 여는 화면에 둔다.
// 종류는 AI 추천이 쓰는 11가지(talk.js의 TYPES)와 같고, 키즈카페만 따로 둔다. 두 종류에 드는 곳은 두 군데에 다 나온다.
const KINDS = {
  all: ["전체", '<path d="M4 6h16M4 12h16M4 18h16"/>'],
  놀이: ["놀이", '<path d="M5 20V5h6v15M5 10h6M5 15h6M11 6c5 0 3 13 9 13"/>'],
  키즈카페: ["키즈카페", '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5v.5M15 9.5v.5"/>'],
  자연: ["자연", '<path d="M12 3l6 8h-3l4 6H5l4-6H6zM12 17v4"/>'],
  동물: ["동물", '<path d="M12 12c-3 0-5 3-5 5.5s3 2.5 5 1.5c2 1 5 1 5-1.5S15 12 12 12z"/><circle cx="5.5" cy="11" r="1.5"/><circle cx="9.5" cy="6.5" r="1.5"/><circle cx="14.5" cy="6.5" r="1.5"/><circle cx="18.5" cy="11" r="1.5"/>'],
  운동: ["운동", '<path d="M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10"/>'],
  만들기: ["만들기", '<path d="M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3"/>'],
  과학: ["과학", '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9"/>'],
  전시: ["전시", '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-2 4 3"/>'],
  "공연·영화": ["공연·영화", '<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/>'],
  역사문화: ["역사문화", '<path d="M3 10c4 0 7-2 9-5 2 3 5 5 9 5M6 10v9M18 10v9M12 10v9M4 19h16"/>'],
  안전체험: ["안전체험", '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4"/>'],
  교육: ["교육", '<path d="M4 5a2 2 0 0 1 2-2h5v16H6a2 2 0 0 0-2 2zM20 5a2 2 0 0 0-2-2h-5v16h5a2 2 0 0 1 2 2z"/>'],
};
// 도서관 프로그램인데 제목으로 종류를 못 정한 것은 교육에 둔다. 거리처럼 종류가 없는 곳은 전체에만 나온다.
const kindsIn = (x) => (x.kinds?.length ? x.kinds : x.library ? ["교육"] : []);
let kind = "all";
// 둘러보기 맨 위에서 찾는 말. 띄어쓰기는 보지 않고, 적은 낱말이 모두 들어 있는 것만 남긴다. 적은 말은 어디에도 보내거나 저장하지 않는다.
let seek = "";
const seekFlat = (t) => t.toLowerCase().replace(/[\s·]/g, "");
const sought = (o) => !seek || seek.split(/\s+/).every((w) => o.text.includes(seekFlat(w)));
const seekText = (kinds, it, row) => [...kinds, row.name, ...row.info, ...[it.slot, it.program, it.visit].flatMap((x) => (x ? [x.name, x.title, x.library, x.at, x.gu, x.place, x.what] : []))].filter(Boolean).map(seekFlat).join("|");
function listOf(d) {
  const out = [], add = (kinds, it, row, { more = false, later = false, off = !!row.dim } = {}) => out.push({ kinds, more, later, off, text: seek ? seekText(kinds, it, row) : "", name: row.name, html: line(it, row) });  // off: 그날 갈 수 있는 수로 세지 않는 것(마감, 휴무, 다른 날 자리)
  // 함께 갈 자리가 없는 날은 나눠 가는 방법과 조건 하나만 바꾼 자리를 맨 위에 둔다.
  if (!matches(d).length) {
    const split = splitPlan(d);
    if (split) add([...new Set(split.parts.flatMap(({ slot }) => kindsIn(slot)))], { split, date: d }, { big: "나눠", name: "나눠서 들어가면 갈 수 있어요", info: split.parts.map(({ slot }) => `${course(slot.name)[0]} ${slot.start}`) });
    for (const o of relaxPlans(d)) add(kindsIn(o.slot), { slot: o.slot, date: o.date }, { big: `${o.slot.remaining}`, unit: "자리", name: o.say, info: [`${short(o.date)} ${o.slot.start}`, course(o.slot.name)[0]], tags: flag(o.slot) }, { off: true });
  }
  for (const o of openOn(d)) {
    if (o.slot) { const s = o.slot, [title, site] = course(s.name);
      add(kindsIn(s), { slot: s, date: d, bad: !!o.bad }, o.bad ? { big: "규정", name: title, info: [s.start, shortSite(site), "규정에 안 맞음"], dim: true }
        : { big: `${s.remaining}`, unit: "자리", name: title, info: [o.list.length > 1 ? `${s.start} 외 ${o.list.length - 1}` : s.start, shortSite(site), s.fee], tags: flag(s) }); }
    else { const p = o.x;
      add(kindsIn(p), { program: p, date: d, bad: o.bad }, { big: o.bad ? "규정" : `${p.remaining ?? "?"}`, unit: o.bad ? "" : "자리", name: p.title, info: [p.library, p.open_end && "이날 개강"], dim: o.bad,
        tags: flag(p) + (p.ai ? mini("AI", "AI가 찾음") : "") + (p.poster ? mini("포스터", "포스터에서 읽음, 확인 필요") : "") }); }
  }
  // 마감됐거나 자리가 모자란 것은 흐리게 두고, 종으로 맡겨 둘 수 있게 한다.
  // 날짜가 안 적혔거나 고를 수 있는 날 밖인 마감 프로그램은 "다른 날"에 둔다.
  for (const i of fullItems().filter((x) => x.date === d || !data.days.includes(x.date))) add(kindsIn(i.src), { wait: i.key }, { big: i.left ? `${i.left}뿐` : "마감", name: course(i.name)[0], info: [i.src.venue ? i.src.start || "하루 전체" : i.src.library, shortSite(course(i.name)[1]), i.only], dim: true, watch: i }, { later: i.date !== d });
  for (const s of data.shows.filter((x) => x.days.includes(d))) add(["공연·영화"], { ...showView(s), date: d, visit: { kind: "show", name: s.title, gu: s.place, hours: s.times, how: "예매", url: s.url } }, { big: "공연", name: s.title, info: [s.times, s.place] });
  for (const e of data.exhibitions.filter((x) => showing(x, d))) add(["전시"], { ...exhibitionView(e), date: d, visit: { kind: "exhibit", name: e.title, gu: e.place, how: "현장", ...EXHIBIT_AGE, url: e.url } }, { big: "전시", name: e.title, info: [e.place, e.fee] });
  for (const e of data.events.filter((x) => x.start <= d && d <= x.end)) add(["공연·영화"], { date: d, visit: { kind: "event", name: e.title, gu: e.place, how: "", tip: `${short(e.end)}까지` }, other: { kind: "행사", title: e.title, lines: [e.place.replace("전남광주통합특별시 ", ""), `${short(e.end)}까지`, "아이가 볼 만한지는 확인 못 함"], phone: e.phone } }, { big: "행사", name: e.title, info: [`${short(e.end)}까지`] });
  for (const s of spotsOn(d)) add(kindsIn(s), { ...spotView(s), date: d, visit: s }, { big: s.how, name: s.name, info: [SPOT[s.how], s.fee.length < 9 ? s.fee : s.gu], tags: flag(s) }, { more: !!s.db });
  for (const c of data.cafes) {
    const shut = c.closed[d];
    add(["키즈카페"], { date: d, ...(!shut && { visit: cafeVisit(c, d) }), other: cafeOther(c, d) },
      { big: shut ? "휴무" : "카페", name: c.name, info: [c.gu, !shut && weekend(d) && c.weekend_hours], dim: !!shut, tags: !shut && /키 \d/.test(c.limit || "") ? '<i class="yd" role="img" aria-label="확인 필요"></i>' : "" });
  }
  // 다른 날 하는 프로그램 가운데 지금 신청 받는 것. 종류를 골랐을 때만 아래에 잇는다.
  for (const p of data.programs.filter((x) => who(x).length && x.status === "접수중" && x.remaining !== 0 && !runs(x, d)))
    add(kindsIn(p), { program: p }, { big: `${p.remaining ?? "?"}`, unit: "자리", name: p.title, info: [p.library, p.start ? `${short(p.start)}${p.open_end ? "부터" : ""}` : "날짜 미확인"], tags: flag(p) + (p.ai ? mini("AI", "AI가 찾음") : "") + (p.poster ? mini("포스터", "포스터에서 읽음, 확인 필요") : "") }, { later: true });
  // 접수가 시작됐지만 아직 받는지 읽지 못한 것. 신청 가능으로 세지 않고 "확인"이라고만 적는다.
  for (const p of data.programs.filter((x) => who(x).length && (x.status.startsWith("신청 가능한지") || x.status === "대기자접수" && x.remaining !== 0)))
    add(kindsIn(p), { program: p, date: p.start && runs(p, d) ? d : undefined }, { big: p.status === "대기자접수" ? "대기" : "확인", name: p.title, info: [p.library, p.start ? `${short(p.start)}${p.open_end ? "부터" : ""}` : "날짜 미확인"], tags: flag(p) + (p.ai ? mini("AI", "AI가 찾음") : "") + (p.poster ? mini("포스터", "포스터에서 읽음, 확인 필요") : "") }, { later: !(p.start && runs(p, d)) });
  return out;
}
// 나들이 DB에서 온 곳은 하루에 백 곳이 넘어, 앞의 몇 곳만 보이고 나머지는 눌러서 편다.
const MORE = 10;
let wide = "";  // 다 펴 둔 날과 종류
// 고른 날에는 없지만 다른 날에 있는 곳. 가까운 날부터 이름이 다른 세 곳까지 찾는다.
function otherDays(days, shown) {
  const out = [], names = new Set(shown), full = fullItems();
  for (const d of days) {
    const list = [...openOn(d).map((o) => o.slot || o.x), ...full.filter((i) => i.date === d).map((i) => i.src), ...spotsOn(d)].map((x) => [x.name || x.title, kindsIn(x), x]);
    for (const x of data.shows) if (x.days.includes(d)) list.push([x.title, ["공연·영화"], x]);
    for (const x of data.exhibitions) if (showing(x, d)) list.push([x.title, ["전시"], x]);
    for (const x of data.cafes) if (!x.closed[d]) list.push([x.name, ["키즈카페"], x]);
    for (const [name, kinds, x] of list) {
      const title = course(name)[0];
      if (names.has(title) || !(kind === "all" || kinds.includes(kind)) || !sought({ text: seekText(kinds, { visit: x }, { name, info: [] }) })) continue;
      names.add(title);
      if (out.push({ d, title }) === 3) return out;
    }
  }
  return out;
}
function showList() {
  const all = listOf(day).filter(sought), mine = kind === "all" ? all : all.filter((o) => o.kinds.includes(kind)), now = mine.filter((o) => !o.later), later = kind === "all" && !seek ? [] : mine.filter((o) => o.later);
  const p = parts(day), count = canGo(day), away = (x) => Math.abs(Date.parse(x) - Date.parse(day)), nearest = data.days.filter((x) => x !== day).sort((a, b) => away(a) - away(b));
  const others = seek ? otherDays(nearest, mine.map((o) => o.name)) : [], next = !seek && nearest.find((x) => (kind === "all" ? canGo(x).n : openOn(x).some((o) => !o.bad && kindsIn(o.slot || o.x).includes(kind))));
  const can = now.filter((o) => !o.off).length, counted = !count.n ? "신청할 수 있는 자리 없음" : family.kids.length > 1 ? `함께 ${count.all}개 · 따로 ${count.some}개` : `${count.n}개 신청 가능`;
  $("day-note").textContent = `${p.m}월 ${p.d}일 ${p.w}요일 · ${seek ? `${kind === "all" ? "" : `${KINDS[kind][0]} `}"${seek}" ${now.length ? `${now.length}개` : "없음"}` : kind === "all" ? counted : `${KINDS[kind][0]} ${can ? `${can}개` : "없음"}`}`;
  for (const b of $("kinds").children) b.setAttribute("aria-pressed", b.dataset.kind === kind);
  const near = now.filter((o) => !o.more), far = now.filter((o) => o.more), cut = wide === `${day}|${kind}` ? far.length : MORE;
  const rest = far.length ? `<li class="sep">${near.length ? "더 " : ""}가 볼 곳 ${far.length}곳</li>${far.slice(0, cut).map((o) => o.html).join("")}${far.length > cut ? `<li><button type="button" class="go ghost" data-wide>${far.length - cut}곳 더 보기</button></li>` : ""}` : "";
  $("list").innerHTML = (near.map((o) => o.html).join("") + rest || `<li class="nothing">${ART.day}<p>${seek ? `${others.length ? "이날은 " : ""}"${esc(seek)}"에 맞는 곳이 없어요.` : `이날은 ${kind === "all" ? "보여 드릴 곳이" : `${KINDS[kind][0]} 정보가`} 없어요.`}</p>${next ? `<button type="button" class="go ghost" data-day="${next}">${esc(short(next))} 보기</button>` : ""}</li>`)
    + (later.length ? `<li class="sep">다른 날 프로그램 ${later.length}개</li>${later.map((o) => o.html).join("")}` : "")
    + (others.length ? `<li class="sep">다른 날에 있는 곳</li>${others.map((o) => `<li><button type="button" class="go ghost away" data-day="${o.d}"><span>${esc(o.title)}</span><b>${esc(short(o.d))} 보기</b></button></li>`).join("")}` : "");
}
$("kinds").innerHTML = Object.entries(KINDS).map(([k, [text, path]]) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>${text}</button>`).join("");
$("kinds").onclick = (e) => { const k = e.target.closest("[data-kind]")?.dataset.kind; if (k) { kind = k; showList(); e.target.closest("[data-kind]").scrollIntoView({ inline: "center", block: "nearest", behavior: calm() ? "auto" : "smooth" }); } };

let typing = 0;
$("seek").oninput = () => { clearTimeout(typing); typing = setTimeout(() => {
  const was = seek;
  seek = $("seek").value.trim(); wide = "";
  if (!was && seek) kind = "all";  // 찾기 시작하면 모든 종류에서 찾고, 그 뒤에 종류를 고르면 더 좁힌다
  if (data) showList();
}, 200); };
$("seek").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) e.target.blur(); };  // 휴대폰 자판을 내린다

// 홈 위에 쌓는 화면. 화면이 통째로 바뀌고, 왼쪽 위 뒤로와 휴대폰의 뒤로 가기가 같은 일을 한다. 주소는 바꾸지 않는다.
const stack = [];
let after = null;  // 뒤로 간 다음에 할 일
function show(dir = 1, plain = false) {
  const top = stack.at(-1);
  document.body.classList.toggle("deep", !!top);
  for (const n of ["talk", "detail", "wait"]) $(`scr-${n}`).hidden = top?.name !== n;
  // 뒤로 와서 홈이 다시 보일 때는 왼쪽에서 들어온다.
  if (!top) return void (dir < 0 && replay($(`tab-${document.body.dataset.tab}`), "back-in"));
  if (top.name === "detail") drawDetail();
  if (top.name === "wait") drawWait();
  const el = $(`scr-${top.name}`);
  el.classList.toggle("from-back", dir < 0);
  if (plain) el.classList.remove("enter"); else replay(el, "enter");
  scrollTo(0, 0);
  if (dir > 0) el.querySelector(".bk").focus({ preventScroll: true });
}
function open(view, plain) {
  view.y = scrollY;
  stack.push(view);
  history.pushState({ n: stack.length }, "");
  show(1, plain);
}
// 누른 카드의 남은 자리 숫자와 이름이 자세히 화면의 같은 자리로 이어진다. 브라우저가 지원할 때만 쓰고, 아니면 옆에서 들어오는 전환을 쓴다.
function openFrom(el, view) {
  if (!el || view.name !== "detail" || !document.startViewTransition || calm()) return open(view);
  const name = (list, on) => list.forEach((x, i) => { if (x) x.style.viewTransitionName = on ? ["seat", "name"][i] : ""; });
  const from = [el.querySelector(".n b"), el.querySelector("strong")];
  let to = [];
  name(from, true);
  const move = document.startViewTransition(() => {
    name(from, false);  // 같은 이름이 한 화면에 둘 있으면 안 된다
    open(view, true);
    to = [from[0] && $("detail").querySelector(".stub"), $("detail").querySelector(el.classList.contains("rc") ? ".big" : ".where")];
    name(to, true);
  });
  move.finished.catch(() => {}).then(() => name(to, false));
}
const back = () => history.back();
// 쌓인 화면을 모두 닫고 나서 할 일을 한다.
function leave(then) {
  if (!stack.length) return then();
  after = then;
  history.go(-stack.length);
}
addEventListener("popstate", (e) => {
  const gone = stack.splice(Math.min(e.state?.n || 0, stack.length)), then = after;
  after = null;
  if (gone.some((v) => v.name === "talk")) endTalk();
  show(-1);
  if (gone.length && !stack.length) scrollTo(0, gone[0].y || 0);
  then?.();
});
history.replaceState({ n: 0 }, "");
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-back]")) return back();
  const it = reg[e.target.closest("[data-i]")?.dataset.i];
  if (!it) return;
  if (it.trip) return goTab("trip");
  if (it.tab) return leave(() => goTab(it.tab));
  openFrom(e.target.closest("[data-i]"), it.wait ? { name: "wait", key: it.wait } : { name: "detail", ...it });
});
// 3. 왼쪽 끝에서 밀어 뒤로 가기. 브라우저 안에서는 브라우저의 뒤로 가기 손짓과 겹쳐 두 번 뒤로 갈 수 있어, 홈 화면에 추가해 앱처럼 연 경우에만 켠다.
const ownSwipe = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let swipe = null;
addEventListener("touchstart", (e) => { const t = e.touches[0]; swipe = stack.length && e.touches.length === 1 && t.clientX <= 24 && ownSwipe() ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
addEventListener("touchend", (e) => {
  if (!swipe) return;
  const t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = Math.abs(t.clientY - swipe.y);
  swipe = null;
  if (dx > 80 && dy < dx / 2) back();  // 세로로 움직인 것은 스크롤로 본다
}, { passive: true });
addEventListener("touchcancel", () => { swipe = null; }, { passive: true });

// 시간 칩. 같은 시설, 같은 날의 회차를 모은다. 마감됐거나 자리가 모자란 회차는 누를 수 없게 글자로만 둔다.
function rounds(best) {
  const open = matches(best.date).filter((s) => s.venue === best.venue);
  if (!open.some((s) => slotKey(s) === slotKey(best))) return "";
  const shut = [...data.full, ...data.slots.filter((s) => s.remaining < need(s))].filter((s) => s.venue === best.venue && s.date === best.date && s.start && who(s).length && timeFits(s, family.time));
  return [...open, ...shut].sort((a, b) => a.start.localeCompare(b.start)).map((s) => (open.includes(s)
    ? `<button type="button" data-at="${esc(slotKey(s))}" aria-pressed="${slotKey(s) === slotKey(best)}">${esc(s.start)}<small>${s.remaining}자리</small></button>`
    : `<span>${esc(s.start)}<small>${s.remaining ? `${s.remaining}자리뿐` : "마감"}</small></span>`)).join("");
}
// 자세히 보는 화면은 하나다. AI의 결과, 홈의 한 줄, 둘러보기의 줄이 모두 여기로 온다. 신청은 맨 아래 버튼에서 한다.
const dayTitle = (d) => { const p = parts(d); return `${p.m}월 ${p.d}일 ${p.w}요일`; };
const CARE = "자리는 그사이 찰 수 있어요. 신청은 각 누리집에서 직접 해 주세요. 자료 출처와 확인 시각은 설정에 있어요.";
function warn(list) {
  const no = list.some((c) => c.state === "no"), terms = no ? [] : [...new Set(list.filter((c) => c.state === "if").map((c) => c.text))];
  const care = list.filter((c) => !["ok", "if"].includes(c.state));
  return (terms.length ? `<div class="warn yes"><b>조건이 맞으면 갈 수 있어요</b><p>${esc(terms.join(" "))}</p></div>` : "") + (care.length ? `<div class="warn${no ? " no" : ""}"><b>${no ? "이용 규정에 맞지 않아요" : "신청 전에 확인하세요"}</b><p>${esc([...new Set(care.map((c) => c.text))].join(", "))}</p></div>` : "");
}
// 규정의 근거. 안내에 적힌 문장과 주소를 그대로 보여 준다.
const proof = (x) => { const list = (x.rules || []).filter((r) => r.quote); return list.length ? `<li>${go(list[0].url, "공식 이용안내")} (${short(list[0].read)} 확인)${list.map((r) => `<br>“${esc(r.quote)}”`).join("")}</li>` : ""; };
const seenLine = (x) => (x.checked ? `<li>${esc(`${short(x.checked.slice(0, 10))} ${x.checked.slice(11)}`)}에 확인한 자리예요.</li>` : "");
const before = (x, first = "") => `<details><summary>가기 전에 볼 것</summary>${first}<ul class="fits">${checks(x).map((c) => `<li>${chip(c.state, c.text)}</li>`).join("")}</ul><ul class="notes">${(x.notes || []).map((n) => `<li>${esc(n)}</li>`).join("")}${x.phone ? `<li>문의 ${esc(x.phone)}</li>` : ""}${proof(x)}${seenLine(x)}<li>${CARE}</li></ul></details>`;
const applyTo = (url, text, ghost, x) => (link(url) ? `<a class="go${ghost ? " ghost" : ""}" href="${link(url)}" target="_blank" rel="noopener"${x ? ` data-apply data-key="${esc(x.key)}" data-name="${esc(x.name)}" data-date="${esc(x.date)}" data-start="${esc(x.start || "")}"` : ""}>${esc(text)}</a>` : "");
const seatOf = (s) => ({ key: slotKey(s), name: s.name, date: s.date, start: s.start });
function slotView(it) {
  const s = it.slot, [title, site] = course(s.name), chips = rounds(s), same = it.want ? samePlaceHtml(it.want, s.date) : "";
  return [`<div class="dh"><div><p class="kicker">${it.bad ? "규정에 안 맞는 곳" : "지금 신청 가능"}</p><h2 class="big">${dayTitle(s.date)}</h2><p class="where">${esc([title, site].filter(Boolean).join(" · "))}</p></div><p class="stub">${seats(s.remaining)}</p></div>
    ${chips ? `<div class="times" id="times" role="group" aria-label="시간 고르기">${chips}</div>` : `<p class="when">${esc(`${s.start}~${s.end}`)}</p>`}
    ${warn(checks(s))}${whyBox(it.why, it.miss)}${factsHtml([["🕘", "시간", `${s.start}~${s.end}`], ["📍", "위치", s.place], ["💳", "요금", feeAs(s.fee)], ["👧", "나이", ageAs(s.target)], ["🅿️", "주차", prepOf(s).parking || "", true], ["🎒", "준비물", (prepOf(s).bring || []).join(", "), true]])}
    ${before(s)}${same ? `<details><summary>꼭 이곳이면</summary><div class="alts">${same}</div></details>` : ""}`,
  `<div class="acts">${applyTo(s.url, `${s.start} 신청하러 가기`, it.bad, seatOf(s))}<button type="button" class="share" data-share>공유</button></div><p class="sub note">공식 누리집에서 ${esc(s.start)} 시간을 다시 골라 주세요. <span role="status"></span></p>`];
}
function splitView(it) {
  const sp = it.split, each = (f) => sp.parts.map((p) => withFamily(p.family, () => f(p))).join("");
  return [`<p class="kicker">아이별로 나눠 가기</p><h2 class="big">${dayTitle(sp.date)}</h2><p class="meta">${esc(splitNote(sp))}</p>
    <ol class="tl">${each(({ slot, family: f }) => `<li><b>${esc(`${slot.start} ${course(slot.name)[0]}`)}</b><span>${esc(names(f.kids))} · <em>${slot.remaining}자리</em> 남음 · ${esc(shortSite(course(slot.name)[1]) || slot.fee)}</span></li>`)}</ol>
    ${warn(sp.parts.flatMap((p) => withFamily(p.family, () => checks(p.slot))))}${it.why ? `<p class="why ai">${esc(it.why)}</p>` : ""}
    ${each(({ slot }) => before(slot, `<p>${esc(`${course(slot.name)[0]} ${slot.start}~${slot.end} · ${slot.place}`)}</p>`).replace("가기 전에 볼 것", `${esc(course(slot.name)[0])} 가기 전에 볼 것`))}`,
  `${each(({ slot, family: f }) => applyTo(slot.url, `${names(f.kids)} ${slot.start} 신청하러 가기`, false, seatOf(slot)))}<p class="sub note">공식 누리집에서 시간을 다시 골라 주세요.</p>`];
}
function programView(it) {
  const p = it.program, d = it.date || p.start, known = typeof p.remaining === "number" && p.status === "접수중";
  const state = p.status === "접수중" ? (p.remaining === null ? "신청 중 · 남은 자리 미확인" : "신청 중") : p.status === "대기자접수" ? `대기 신청만 가능${p.waiting ? ` · 대기 ${p.waiting}자리` : ""}` : p.status;
  return [`<div class="dh"><div><p class="kicker">${esc(p.library)}</p><h2 class="big">${d ? dayTitle(d) : "날짜 미확인"}</h2><p class="where">${esc(p.title)}</p></div>${known ? `<p class="stub">${seats(p.remaining)}</p>` : ""}</div>
    ${factsHtml([["📝", "신청", state], ["👧", "나이", ageAs(p.target)], ["🕘", "시간", p.when || ""], ["📅", "기간", [p.open_end && "이날 개강", p.days?.length > 1 && `모두 ${p.days.length}일`], true], ["👪", "보호자", p.guardian || "", true]])}
    ${it.bad ? warn(checks(p)) : warn(checks(p).filter((c) => c.state !== "no"))}${p.poster ? '<div class="warn"><b>포스터에서 읽었어요</b><p>누리집 글과 맞춰 보지 못했어요. 원문을 확인해 주세요.</p></div>' : ""}${p.ai ? '<p class="meta">AI가 찾은 프로그램이에요. 날짜와 대상을 원문에서 확인해 주세요.</p>' : ""}
    ${whyBox(it.why, it.miss)}${before(p)}`,
  `${applyTo(p.url, p.poster ? "원문 보기" : "신청하러 가기", it.bad, { key: `program|${p.id}`, name: p.title, date: d || "9999-12-31" })}<p class="sub note">신청은 공식 누리집에서 해 주세요.</p>`];
}
// AI가 고른 이유. 찾던 체험이 아니면 그 말을 먼저 하고, 왜 권하는지를 이어 말한다.
const whyBox = (why, miss) => (why || miss ? `<div class="pickwhy"><b>${miss ? `${esc(josa(miss, "은", "는"))} 아니지만 이래서 골랐어요` : "이래서 골랐어요"}</b><p>${esc(why && why !== "다른 나들이" ? why : "같은 날 갈 수 있는 곳이에요.")}</p></div>` : "");
const otherView = ({ other: o, why, miss, date }) => [`<p class="kicker">${esc([o.kind, why !== undefined && date && dayTitle(date)].filter(Boolean).join(" · "))}</p><h2 class="big">${esc(o.title)}</h2>${o.ask ? `<div class="warn"><b>가기 전에 전화로 확인하세요</b><p>${esc(o.ask)}</p></div>` : ""}${whyBox(why, miss)}${o.facts ? factsHtml(o.facts) : (o.lines || []).filter(Boolean).map((l) => `<p class="meta">${esc(l)}</p>`).join("")}<p class="sub">${esc([o.seen, o.sub || "남은 자리는 여기서 알 수 없어요."].filter(Boolean).join(" "))}</p>`,
  (o.phone ? `<a class="go ghost" href="tel:${esc(o.phone.replace(/~.*/, ""))}">${esc(o.phone)} 전화</a>` : "") + (o.phone && !o.url ? "" : applyTo(o.url, o.action || "안내 보기", true))];
function drawDetail() {
  const it = stack.at(-1), [html, foot] = withFamily(it.family || family, () => (it.split ? splitView(it) : it.slot ? slotView(it) : it.program ? programView(it) : otherView(it)));
  $("detail").innerHTML = html;
  $("detail-foot").innerHTML = foot + decideButton(it);
  countUp($("detail"));
}
$("scr-detail").onclick = (e) => {
  const it = stack.at(-1), key = e.target.closest("[data-at]")?.dataset.at, b = e.target.closest("[data-share]"), a = e.target.closest("a[data-apply]");
  if (a) return applyClick(e, a);
  if (e.target.closest("[data-decide]")) return decide(it);
  if (b) return share(it.slot, b);
  if (!key) return;
  // 다른 시간을 고르면 같은 화면에서 숫자와 버튼만 바뀐다.
  const left = $("times").scrollLeft;
  it.slot = withFamily(it.family || family, () => matches(it.slot.date).find((s) => slotKey(s) === key)) || it.slot;
  drawDetail();
  $("times").scrollLeft = left;
  $("times").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
};

// 기다리는 화면. 마감된 자리를 맡겨 두고, 기다리는 동안 대신 갈 수 있는 곳을 한두 개 보여 준다.
function drawWait() {
  const { key, gone } = stack.at(-1), real = fullItems().find((x) => x.key === key), src = !real && gone && [...data.slots, ...data.full].find((x) => slotKey(x) === key);
  const i = real || (src ? { key, date: src.date, left: null, name: src.name, when: `${short(src.date)} ${src.start}`, only: "", src } : null);
  const w = watching[key], h = w && !gone && hit(key), name = i?.name || w?.name || gone?.name, when = i?.when || w?.when || (gone && `${short(gone.date)} ${gone.start}`);
  if (!name) { $("wait").innerHTML = `<div class="wt">${ART.bell}<h2 class="big">이 자리는 이제<br>목록에 없어요</h2></div>`; $("wait-foot").innerHTML = ""; return; }
  const alts = i?.src && data.days.includes(i.date) ? instead(i).filter((o) => o.x !== i.src) : [], seat = alts.length && (alts[0].x.status || alts[0].x.venue), split = i && !seat && data.days.includes(i.date) ? splitPlan(i.date) : null;
  const rows = alts.map((o) => line(o.x.venue ? { slot: o.x, date: i.date, want: i.src } : o.x.status ? { program: o.x, date: i.date } : { other: { kind: o.group, title: o.title, lines: o.why, url: o.url, action: "안내 보기" } },
    { big: o.big === "" ? o.group.replace("키즈", "") : `${o.big}`, unit: o.big === "" ? "" : "자리", name: course(o.title)[0], info: o.why.slice(0, 2), tags: o.x.ages ? flag(o.x) : mini("나이 확인") + (o.x.poster ? mini("포스터", "포스터에서 읽음, 확인 필요") : "") }));
  if (split) rows.unshift(line({ split, date: i.date }, { big: "나눠", name: "나눠서 가면 자리가 있어요", info: split.parts.map(({ slot }) => `${course(slot.name)[0]} ${slot.start}`) }));
  const same = i?.src?.venue ? relaxPlans(i.date, [i.src.venue]).filter((o) => o.date !== i.date).slice(0, 2).map((o) => line({ slot: o.slot, date: o.date }, { big: `${o.slot.remaining}`, unit: "자리", name: o.say, info: [`${short(o.date)} ${o.slot.start}`], tags: flag(o.slot) })) : [];
  $("wait").innerHTML = `<div class="wt"><span class="bellc${h ? " ok" : ""}">${BELL}</span><h2 class="big">${gone ? gone.just ? "방금 마감됐어요" : "자리가 없었군요" : h ? "자리가 났어요" : w ? "자리가 나면<br>알려드릴게요" : "자리가 나면<br>알려드릴까요?"}</h2>
    <p class="where">${esc(name)}</p><p class="meta">${esc([when, i?.only].filter(Boolean).join(" · "))} ${gone && !real ? "" : `<b class="tag${h ? " now" : i?.left ? " wait" : ""}">${h ? `${h.left}자리` : !i || i.left === null ? "확인 중" : i.left ? `${i.left}자리뿐` : "마감"}</b>`}</p>
    <p class="sub"><span data-ago>${ago()}</span> 확인 · 이 화면을 켜 둔 동안만 알려 드려요.</p></div>
    ${rows.length ? `<h3>${seat ? "같은 날 대신 갈 수 있는 곳" : split ? "함께는 어렵지만 이런 선택이 있어요" : "이날 다른 선택 (남은 자리는 알 수 없어요)"}</h3><ul class="rows">${rows.join("")}</ul>` : i?.src && data.days.includes(i.date) ? '<p class="sub mid">이날 우리 아이에게 맞는 다른 곳을 찾지 못했어요.</p>' : ""}
    ${same.length ? `<h3>꼭 이곳이면 다른 날</h3><ul class="rows">${same.join("")}</ul>` : ""}`;
  $("wait-foot").innerHTML = `${h ? applyTo(h.url, "신청하러 가기") : ""}${w ? `<button type="button" class="txt" data-watch="${esc(key)}">그만 기다리기</button>` : real ? `<button type="button" class="go" data-watch="${esc(key)}">자리 나면 알림 받기</button>` : gone ? '<p class="sub note">자료에는 아직 자리가 있다고 나와요. 마감으로 바뀌면 둘러보기에서 알림을 켤 수 있어요.</p>' : ""}`;
}

// 같이 갈 사람에게 보낸다. 화면에 보이는 자리 정보만 담고 가족 정보는 넣지 않는다.
async function share(s, button) {
  const [title, site] = course(s.name), url = /^https?:\/\//.test(s.url || "") ? s.url : "";
  const text = [[title, site].filter(Boolean).join(" · "), `${short(s.date)} ${s.start}~${s.end}`, `${s.remaining}자리 남음${s.checked ? ` (${short(s.checked.slice(0, 10))} ${s.checked.slice(11)} 확인)` : ""}`].join("\n");
  const note = button.closest(".scr")?.querySelector("[role=status]"), say = (t) => { if (note) note.textContent = t; };
  try {
    if (navigator.share) await navigator.share({ title: "갈랑가", text, ...(url && { url }) });
    else {
      await navigator.clipboard.writeText(`${text}${url ? `\n신청: ${url}` : ""}`);
      say("복사했어요.");
      // 버튼 글자도 잠깐 바뀌어 눌린 것을 알린다.
      button.textContent = "복사됨";
      setTimeout(() => { if (button.isConnected) button.textContent = "공유"; }, 1600);
    }
  } catch (err) { if (err?.name !== "AbortError") say("보내지 못했어요."); }
}

// 신청하러 간 곳. 돌아오면 신청했는지 한 번만 묻는다. 이 기기에만 두고 서버로 보내지 않는다.
const APPLIED = "gwangju-kids-applied", ASK_AFTER = 30 * 1000, STALE = 10 * 60 * 1000;
let applied = {}, asking = "";
try { const a = JSON.parse(localStorage.getItem(APPLIED)); if (a && typeof a === "object" && !Array.isArray(a)) applied = a; } catch { /* 저장소를 못 쓰면 묻지 않는다 */ }
const saveApplied = () => { try { localStorage.setItem(APPLIED, JSON.stringify(applied)); } catch { /* 저장 없이 계속 */ } };
const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
function went(a) {
  const { key, name, date, start } = a.dataset;
  if (!key || applied[key]) return;  // 같은 자리는 한 번만 묻는다
  applied[key] = { name, date, start, url: a.href, at: Date.now(), state: "went" };
  saveApplied();
}
function askApplied() {
  if (trip && applied[trip.key]?.state === "went") applied[trip.key].state = "later";  // 정한 나들이는 내 나들이에서 묻는다
  if (!data || asking || document.hidden || $("sheet").open) return;
  for (const k of Object.keys(applied)) if (applied[k].date < today()) delete applied[k];  // 그날이 지나면 지운다
  const key = Object.keys(applied).find((k) => applied[k].state === "went" && Date.now() - applied[k].at >= ASK_AFTER);
  if (key) {
    asking = key;
    applied[key].state = "later";  // 답하지 않고 닫아도 다시 묻지 않는다
    $("asked-title").textContent = `${[course(applied[key].name)[0], applied[key].start].filter(Boolean).join(" ")}, 신청하셨나요?`;
    $("asked").showModal();
  }
  saveApplied();
}
function answered(did) {
  const key = asking, a = applied[key], d = $("asked");
  asking = "";
  if (d.open) { if (calm()) d.close(); else { d.classList.add("bye"); setTimeout(() => { d.classList.remove("bye"); d.close(); }, 160); } }
  if (!a) return;
  a.state = did;
  saveApplied();
  // 신청했으면 그 자리의 알림은 정리한다.
  if (did === "done" && watching[key]) { delete watching[key]; saveWatch(); showWatch(); }
  showFresh();
  // 자리가 없었으면 자료를 한 번 새로 받고 대신 갈 곳을 보여 준다.
  if (did === "full") load().catch(() => {}).then(() => open({ name: "wait", key, gone: a }));
}
$("asked").onclick = (e) => { const did = e.target.closest("[data-did]")?.dataset.did; if (did) answered(did); else if (e.target === $("asked")) answered("later"); };
let pull = null;
$("asked-grab").onpointerdown = (e) => { pull = e.clientY; e.target.setPointerCapture?.(e.pointerId); };
$("asked-grab").onpointermove = (e) => { if (pull !== null) $("asked").style.transform = `translateY(${Math.max(0, e.clientY - pull)}px)`; };
$("asked-grab").onpointerup = $("asked-grab").onpointercancel = (e) => {
  const far = pull !== null && e.clientY - pull > 60;
  pull = null;
  $("asked").style.transform = "";
  if (far) answered("later");
};
$("asked").addEventListener("cancel", (e) => { e.preventDefault(); answered("later"); });
document.addEventListener("visibilitychange", () => setTimeout(askApplied, 300));
addEventListener("pageshow", () => setTimeout(askApplied, 300));

// 신청 직전에 다시 확인한다. 확인한 지 10분이 넘은 자리만, 길어도 2초까지만 기다린다.
// 확인이 필요 없으면 링크를 그대로 따라가 새 탭이 열린다. 확인한 뒤에는 누름에서 바로 여는 것이 아니라 새 탭이 막힐 수 있어 같은 탭에서 옮겨 간다.
async function applyClick(e, a) {
  if (a.getAttribute("aria-busy")) return e.preventDefault();
  const it = stack.at(-1), key = a.dataset.key, s = [it.slot, ...(it.split?.parts.map((p) => p.slot) || [])].find((x) => x && slotKey(x) === key);
  const age = s?.checked ? Date.now() - Date.parse(`${s.checked.replace(" ", "T")}:00+09:00`) : 0;
  if (age < STALE) return went(a);
  e.preventDefault();
  const label = a.textContent, t0 = Date.now();
  a.setAttribute("aria-busy", "true");
  a.textContent = "확인 중";
  const ok = await Promise.race([load().then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 2000))]);
  await new Promise((r) => setTimeout(r, Math.max(0, 500 - (Date.now() - t0))));
  if (stack.at(-1) !== it) return;
  a.removeAttribute("aria-busy");
  a.textContent = label;
  const part = it.split?.parts.find((p) => slotKey(p.slot) === key), now = data.slots.find((x) => slotKey(x) === key);
  const gone = ok && withFamily(part?.family || it.family || family, () => !now || now.remaining < need(now));
  if (!gone) { went(a); return location.assign(a.href); }
  // 그사이 마감됐으면 넘어가지 않고 대신 갈 곳을 보여 준다.
  stack[stack.length - 1] = { name: "wait", key, gone: { name: s.name, date: s.date, start: s.start, just: true }, y: it.y };
  show();
}

// 인터넷이 끊기면 머리 아래 한 줄로 알린다. 이미 받은 목록은 그대로 보인다.
let down = false;
function net(off) {
  down = off;
  $("net").hidden = !off;
  const d = new Date(lastSeen), at = lastSeen ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "";
  if (off) $("net").textContent = `연결이 끊겼어요${at ? ` · 마지막 확인 ${at}` : ""}`;
}
const nudge = () => replay($("net"), "shake");
addEventListener("offline", () => net(true));
// 다시 연결되면 줄을 지우고 자료를 한 번 새로 받는다.
addEventListener("online", () => { net(false); load().catch(() => net(true)); });

// 같은 곳에서 같은 날 접수하는 반이 여러 개면 한 줄로 묶는다.
function bundle(list) {
  const groups = new Map();
  for (const p of list) { const k = `${p.library}|${p.apply}|${p.status}|${!!p.poster}`; groups.set(k, [...(groups.get(k) || []), p]); }
  return [...groups.values()].flatMap((g) => g.length < 3 ? g.map((p) => [p]) : [g]);
}
function programRows(list) {
  const state = (p) => p.status === "접수중" ? (p.remaining === null ? "신청 중 · 남은 자리 미확인" : `신청 중 · ${p.remaining}자리`)
    : p.status === "대기자접수" ? `대기 신청만 가능${p.waiting ? ` · 대기 ${p.waiting}자리` : ""}`
    : p.status === "접수예정" && p.apply ? `${short(p.apply.slice(0, 10).replaceAll(".", "-"))} ${/^.{10} (\d\d:\d\d)/.exec(p.apply)?.[1] || ""} 접수 시작`.replace("  ", " ") : p.status;
  return bundle(list).map((g) => {
    const [p] = g, many = g.length > 1, from = g.map((x) => x.start).filter(Boolean).sort()[0];
    const key = p.status === "접수예정" ? openKey(p) : "", on = !!opening[key];
    return `<li${key ? ' class="bell"' : ""}><a href="${link(p.url)}" target="_blank" rel="noopener"><span class="state">${esc(state(p))}</span><strong>${esc(p.title)}${many ? ` 외 ${g.length - 1}개` : ""}</strong><span>${esc(p.library)} · ${esc(from ? `${short(from)}${many || p.open_end ? "부터" : p.days?.length > 1 ? ` 외 ${p.days.length - 1}일` : ""}` : p.ai ? `개강일 확인 필요${p.when && !many ? ` · ${p.when}` : ""}` : "날짜 미확인")}${many ? "" : ` · ${esc(p.target)}`}${p.ai ? " · AI가 찾음" : ""}</span>${!many && p.guardian ? `<span>${esc(p.guardian)}</span>` : ""}${many ? "" : verdict(p)}${p.poster ? POSTER : ""}</a>${key ? `<button type="button" data-open="${esc(key)}" aria-pressed="${on}" aria-label="${esc(`${p.library} ${p.title} ${on ? "접수 시작 알림 끄기" : "접수 시작 알림 켜기"}`)}">${BELL}${on ? "알림 켜짐" : "알림 받기"}</button>` : ""}</li>`;
  });
}
const SOON = 3;
function showPrograms() {
  const fit = data.programs.filter((p) => who(p).length);
  // 곧 열리는 신청은 처음 몇 개만 보여 주고, 펼쳐 둔 것은 다시 그려도 펼친 채로 둔다.
  const soon = programRows(fit.filter((p) => p.status === "접수예정").sort((a, b) => a.apply.localeCompare(b.apply))), open = $("early").querySelector("details")?.open;
  $("early").innerHTML = soon.length ? soon.slice(0, SOON).join("") + (soon.length > SOON ? `<li class="fold"><details${open ? " open" : ""}><summary>${soon.length - SOON}개 더 보기</summary><ul class="early">${soon.slice(SOON).join("")}</ul></details></li>` : "") : '<li class="empty">아이 나이에 맞는 예정 프로그램이 아직 없어요.</li>';
  $("early-note").textContent = "아이 나이에 맞는 것만 모았어요. 켜 두면 접수 전날과 시작할 때 알려 드려요.";
}

const kidsLine = () => family.kids.map((k) => (k.name ? `${k.name}(${grade(k)})` : grade(k))).join(", ");
const familyLine = () => `${kidsLine()} · ${family.people}명 · ${{ any: "언제든", am: "오전", pm: "오후" }[family.time]}`;
// 검색창 아래 버튼 네 칸. 칸마다 역할이 정해져 있고, 내용은 날짜와 자료로 정한다. 갈 곳이 있는 것만 띄운다.
// 1 가까운 쉬는 날, 2 그다음 날, 3 지금 아니면 놓치는 것, 4 날씨와 우리 가족
const HOLIDAY = { "2027-01-01": "새해 첫날", "2027-02-06": "설 연휴", "2027-02-07": "설날", "2027-02-08": "설 연휴", "2027-02-09": "설 대체 휴일", "2027-03-01": "삼일절" };  // 주말이 아닌 쉬는 날도 여기에 적는다
const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86400000);
const onDay = (d) => { const p = parts(d); return `${p.m}월 ${p.d}일`; };
// "이번 토요일"은 이번 주일 때만 쓴다. 일요일에 보는 다음 토요일은 날짜로 적는다.
const dayWord = (d) => { const n = daysTo(d), p = parts(d); return HOLIDAY[d] || (n === 1 ? "내일" : n + (new Date().getDay() || 7) <= 7 ? `이번 ${p.w}요일` : `${p.m}/${p.d} ${p.w}요일`); };
const dayAsk = (d) => {
  if (matches(d).length || visitsOn(d).length) return { label: `${dayWord(d)} 갈 곳`, ask: `${dayTitle(d)} 갈 곳`, date: d };
  const see = SEE.find((k) => visitsOn(d, k).length), say = see === "전시" ? "전시" : "공연";
  return see ? { label: `${dayWord(d)} ${say}`, ask: `${dayTitle(d)} ${say} 볼 곳`, date: d } : null;
};
function missing(days) {
  const out = [], seeOn = (d, name) => { const x = seesOn(d).find((v) => v.name === name); return x && { visit: x, other: x.other, date: d }; };
  for (const e of data.exhibitions) {
    const last = days.filter((d) => showing(e, d)).at(-1), it = last && daysTo(e.end) <= 7 && seeOn(last, e.title);
    if (it) out.push({ n: daysTo(last) - (/어린이/.test(e.title) ? 0.5 : 0), label: daysTo(e.end) === 1 ? "내일 끝나는 전시" : `${parts(e.end).m}/${parts(e.end).d}까지 하는 전시`, it });
  }
  // 신청이 곧 열리는 프로그램
  for (const p of data.programs) {
    const open = p.status === "접수예정" && p.apply ? p.apply.slice(0, 10).replaceAll(".", "-") : "", n = open ? daysTo(open) : 0;
    if (n >= 1 && n <= 3 && who(p).length === family.kids.length) out.push({ n, label: `${n === 1 ? "내일" : `${parts(open).m}/${parts(open).d}`} 신청 여는 수업`, it: { program: p } });
  }
  // 여러 날 하는 공연은 급하지 않으므로 이틀까지만 하는 공연을 고른다.
  for (const title of new Set(data.shows.map((x) => x.title))) {
    const on = data.shows.filter((x) => x.title === title).flatMap((x) => x.days), d = on.length <= 2 && days.find((x) => on.includes(x) && daysTo(x) <= 14), it = d && seeOn(d, title);
    if (it) out.push({ n: daysTo(d), label: `${parts(d).m}/${parts(d).d} ${title.length <= 7 ? title : "공연"}`, it });
  }
  return out.sort((a, b) => a.n - b.n)[0];
}
function quickList() {
  const days = data.days.filter((d) => daysTo(d) > 0), off = days.filter((d) => weekend(d) || HOLIDAY[d]).map(dayAsk).filter(Boolean), tomorrow = days[0] && daysTo(days[0]) === 1 ? dayAsk(days[0]) : null;
  const out = [], put = (...list) => { const x = list.flat(2).find((c) => c && !out.some((o) => o.label === c.label || o.date && o.date === c.date)); if (x) out.push(x); };
  const spare = () => [...days.map(dayAsk), { label: "직접 둘러보기", tab: "find" }, { label: "마감된 곳 보기", tab: "find" }];
  put(off, tomorrow, spare());
  // 쉬는 날이 아직 멀면 내일을, 바로 앞이면 이어지는 다음 쉬는 날을 둔다.
  put(out[0].date && daysTo(out[0].date) > 2 ? [tomorrow, off] : [off, tomorrow], spare());
  const full = fullItems().find((i) => i.src?.venue && days.includes(i.date) && daysTo(i.date) <= 14 && matches(i.date).length), place = full && full.name.replace(/^동구 ?/, "").split(" ")[0];
  put(missing(days), full && { label: `${parts(full.date).m}/${parts(full.date).d} ${place} 대신`, ask: `${onDay(full.date)} ${place} 가고 싶어` }, spare());
  // 예시 가족일 때는 날씨 칸을 쓰지 않는다. 나이를 모르는 채로 찾게 된다.
  const wet = example ? null : [out[0].date, out[1].date, ...days].find((d) => d && data.weather?.days?.[d] && skyOf({ date: d }).wet && withFamily({ ...family, dry: true }, () => matches(d).length || visitsOn(d).length));
  const together = days.filter((d) => matches(d).length).slice(0, 3), split = !together.length && days.find((d) => splitPlan(d));
  // 아이가 어리면 놀이부터, 학교에 다니면 만들기와 과학부터 본다.
  const likes = (family.kids.every((k) => ageOf(k) < 6) ? ["놀이", "만들기", "동물"] : ["만들기", "과학", "안전체험", "놀이"]).map((k) => {
    const on = days.filter((d) => matches(d).some((s) => s.kinds?.includes(k)) || visitsOn(d, k).length).slice(0, 3), say = { 만들기: "만들기 할 곳", 과학: "과학 체험할 곳", 안전체험: "안전체험할 곳", 놀이: "뛰어놀 곳", 동물: "동물 보러 갈 곳" }[k];
    return on.length && { label: say, ask: `${on.map(onDay).join(", ")} 가운데 ${say}` };
  });
  put(wet && { label: `${daysTo(wet) === 1 ? "내일" : `${parts(wet).w}요일`} ${/눈/.test(data.weather.days[wet].sky) ? "눈" : "비"} 와도 갈 곳`, ask: `${dayTitle(wet)} 갈 곳`, dry: true },
    family.kids.length > 1 && together.length && { label: `${["둘이", "셋이", "넷이"][family.kids.length - 2] || "모두"} 같이 갈 곳`, ask: `${together.map(onDay).join(", ")} 가운데 아이들이 다 같이 갈 곳` },
    split && { label: "나눠서 갈 곳", ask: `${dayTitle(split)} 아이들이 나눠서 갈 곳` },
    likes, spare());
  return out;
}
let quick = "", quicks = [];
function showQuick() {
  const last = parts(data.days.at(-1));
  $("talk-days").textContent = `내일부터 ${last.m}월 ${last.d}일까지 찾을 수 있어요.`;
  $("talk-days").hidden = false;
  $("talk-last").hidden = !lastSaved();
  quicks = quickList();
  const html = quicks.map((q, i) => `<button type="button" data-q="${i}">${esc(q.label)}</button>`).join("");
  if (html === quick) return;
  $("talk-quick").innerHTML = quick = html;
}
// 고른 날짜가 띠의 가운데로 온다. 누른 직후에만 부드럽게 옮긴다.
function seeDay(move) {
  const box = $("days"), on = box.querySelector("[aria-pressed=true]");
  if (!on?.offsetWidth) return;
  const left = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  if (move && !calm() && box.scrollTo) box.scrollTo({ left, behavior: "smooth" }); else box.scrollLeft = left;
}
function render() {
  const several = family.kids.length > 1, left = $("days").scrollLeft, ask = !example && family.kids.some((k) => !k.year);
  $("ask").textContent = "AI에게 말로 물어 빈자리 찾기";
  // 날짜 띠: 요일 한 글자, 날짜, 신청할 수 있는 개수. 없는 날은 흐리게.
  $("days").innerHTML = data.days.map((d) => { const n = canGo(d), p = parts(d);
    return `<button type="button" data-day="${d}" aria-pressed="${d === day}"${n.n ? "" : ' class="none"'} aria-label="${p.m}월 ${p.d}일 ${p.w}요일, ${!n.n ? "없음" : several ? `함께 ${n.all}개 따로 ${n.some}개` : `${n.n}개`}"><small>${p.w}</small><b>${p.d}</b><i>${n.n || "–"}</i></button>`; }).join("");
  $("days").scrollLeft = left;
  seeDay();
  $("family").innerHTML = example ? "<u>우리 아이 넣기</u><span>지금은 초1 한 명 예시로 찾아요</span>" : `${ask ? '<b class="tag wait">태어난 해 필요</b>' : ""}<span>${esc(familyLine())}</span><u>바꾸기</u>`;
  $("privacy").hidden = told;
  showQuick();
  showFresh();
  showWatch();
  showList();
  showPrograms();
  showSet();
  drawTrip();
  if (stack.at(-1)?.name === "wait") drawWait();
}

// 하단 탭. 숨긴 탭은 hidden으로 읽기와 초점도 막고, 탭을 바꾸면 맨 위에서 시작한다.
const TABS = ["pick", "find", "trip", "alert", "more"];
let lastTab = "pick";
function goTab(name) {
  for (const b of $("tabs").children) b.dataset.tab === name ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  for (const t of TABS) $(`tab-${t}`).hidden = t !== name;
  // 탭 위 표시 막대가 고른 탭으로 미끄러진다. 설정에서는 숨긴다.
  $("tabs").style.setProperty("--tab", Math.min(TABS.indexOf(name), 3));
  $("tabs").classList.toggle("none", name === "more");
  document.body.dataset.tab = name;
  scrollTo(0, 0);
  if (name === "find") seeDay();
  if (name === "trip") { drawTrip(); if (trip) scrollTo(0, document.documentElement.scrollHeight); }  // 대화는 가장 최근 말부터 보인다
  if (name === "more") { sure = ""; wiped = false; showSet(); } else lastTab = name;
}
$("tabs").onclick = (e) => { const t = e.target.closest("[data-tab]")?.dataset.tab; if (t) goTab(t); };

// 설정. 하단 탭에 넣지 않고 머리의 톱니로 연다. 큰 글자와 어두운 화면은 html 속성만 바꾸고 색과 크기는 style.css의 변수가 맡는다.
const LOOK = "gwangju-kids-look", darkPhone = matchMedia("(prefers-color-scheme: dark)");
let look = { size: "", theme: "light" }, sure = "", wiped = false, told = false;  // sure: 한 번 더 묻는 중인 것, told: AI로 보낸다는 안내를 이미 봤는지
try { const l = JSON.parse(localStorage.getItem(LOOK)); if (l && typeof l === "object") told = !!l.told, look = { size: l.size === "big" ? "big" : "", theme: ["auto", "dark"].includes(l.theme) ? l.theme : "light" }; } catch { /* 저장소를 못 쓰면 기본 화면으로 */ }
function applyLook() {
  const root = document.documentElement, dark = look.theme === "dark" || look.theme === "auto" && darkPhone.matches;
  if (dark) root.dataset.look = "dark"; else delete root.dataset.look;
  if (look.size) root.dataset.size = look.size; else delete root.dataset.size;
  document.querySelector("meta[name=theme-color]").content = dark ? "#0E0F1A" : "#F3F4F8";
}
darkPhone.addEventListener?.("change", applyLook);
// AI로 보낸다는 한 줄은 처음 말을 보낼 때까지만 홈에 둔다. 전문은 설정에 늘 있다.
function sawNote() {
  if (told) return;
  told = true;
  try { localStorage.setItem(LOOK, JSON.stringify({ ...look, told })); } catch { /* 저장 없이 계속 */ }
  $("privacy").hidden = true;
}
applyLook();
const NOTICE = {
  granted: ["now", "켜짐", "<p class=\"sub\">자리가 나거나 신청이 열리면 알림 창으로 알려 드려요. 휴대폰 브라우저에서는 알림 창 대신 홈의 맡겨 둔 곳 줄로만 보일 수 있어요.</p>"],
  default: ["wait", "아직 안 물어봄", "<p class=\"sub\">알림을 켜면 자리가 나거나 신청이 열릴 때 알림 창으로도 알려 드려요.</p>"],
  denied: ["no", "막힘", "<p class=\"sub\">브라우저에서 이 사이트의 알림이 막혀 있어요.</p><ol><li>주소창 옆 자물쇠(사이트 정보)를 눌러요.</li><li>알림을 '허용'으로 바꿔요.</li><li>이 화면을 다시 열어요.</li></ol>"],
  none: ["", "지원 안 함", "<p class=\"sub\">이 브라우저는 알림 창을 띄울 수 없어요. 홈의 맡겨 둔 곳 줄로 알려 드려요.</p>"],
};
const sureRow = (kind, ask, yes) => `<p role="alert">${ask}</p><div class="pair"><button type="button" class="btn warn" data-yes="${kind}">${yes}</button><button type="button" class="btn" data-no="${kind}">그대로 두기</button></div>`;
function showSet() {
  const state = "Notification" in window ? Notification.permission : "none", [color, name, how] = NOTICE[state] || NOTICE.none;
  const w = Object.keys(watching).length, o = Object.keys(opening).length;
  $("set-notice").innerHTML = `<p><b class="tag ${color}">${name}</b></p>${how}
    ${state === "default" ? '<button type="button" class="btn" id="notice-on">알림 켜기</button>' : ""}
    <p class="sub"><b>이 화면을 켜 둔 동안에만 알려 드려요.</b> 화면을 닫으면 확인을 멈춰요.</p>
    <p>켜 둔 알림: 마감 자리 ${w}개 · 접수 시작 ${o}개</p>
    ${sure === "alerts" ? sureRow("alerts", "켜 둔 알림을 모두 끌까요?", "모두 끄기") : w + o ? '<button type="button" class="btn" data-sure="alerts">알림 모두 끄기</button>' : ""}`;
  $("set-family").innerHTML = `<p>${example ? "아직 넣지 않았어요. 지금은 예시로 보여 드려요." : esc(familyLine())}</p><button type="button" class="btn" id="set-kids">바꾸기</button>`;
  for (const b of $("tab-more").querySelectorAll("[data-size]")) b.setAttribute("aria-pressed", b.dataset.size === look.size);
  for (const b of $("tab-more").querySelectorAll("[data-theme]")) b.setAttribute("aria-pressed", b.dataset.theme === look.theme);
  $("every").textContent = data ? data.live ? "약 10분마다 빈자리를 다시 확인해요. 도서관은 약 30분마다예요." : "약 30분마다 빈자리를 다시 확인해요." : "지금은 자료를 받지 못했어요.";
  $("set-wipe").innerHTML = `${wiped ? '<p role="status"><b>이 기기에 저장한 정보를 모두 지웠어요.</b></p>' : ""}${sure === "wipe" ? sureRow("wipe", "아이 정보, 내 나들이와 적은 말, 켜 둔 알림, 화면 설정을 모두 지워요. 되돌릴 수 없어요.", "모두 지우기") : '<button type="button" class="btn" data-sure="wipe">내 정보 모두 지우기</button>'}`;
  $("set-report").innerHTML = `<p class="sub">자리 수나 시간이 다르면 공식 누리집에서 확인해 주세요.</p>${link(REPORT_URL) ? `<a class="btn" href="${link(REPORT_URL)}" target="_blank" rel="noopener">틀린 정보 알리기</a>` : ""}`;
}
const redraw = () => (data ? render() : showSet());
$("gear").onclick = () => goTab("more");
$("tab-more").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { sure: ask, yes, no, size, theme } = b.dataset, focus = (q) => $("tab-more").querySelector(q)?.focus({ preventScroll: true });
  if (b.id === "back") { goTab(lastTab); $("gear").focus({ preventScroll: true }); }
  if (b.id === "notice-on") Promise.resolve(askNotice()).then(showSet, showSet);
  if (b.id === "set-kids") openSheet(example ? [{}] : family.kids);
  if (ask) { sure = ask; showSet(); focus(`[data-no="${ask}"]`); }
  if (no) { sure = ""; showSet(); focus(`[data-sure="${no}"]`); }
  if (yes) {
    sure = "";
    watching = {}; opening = {};
    saveWatch(); saveOpening();
    if (yes === "wipe") {
      applied = {}; try { sessionStorage.removeItem(LAST); } catch { /* 없으면 그만 */ }
      forgetVisit();
      forgetKids();
      trip = null;
      for (const k of [SAVED, WATCH, OPENS, LOOK, APPLIED, TRIP, PAST]) try { localStorage.removeItem(k); } catch { /* 저장소를 못 쓰면 화면만 처음으로 */ }
      family = sample(); example = true; look = { size: "", theme: "light" }; told = false; wiped = true;
      applyLook();
    }
    redraw();
    focus(yes === "wipe" ? '[data-sure="wipe"]' : "#set1 + .in .btn, #back");
  }
  if (size !== undefined || theme) {
    look = { size: size ?? look.size, theme: theme || look.theme };
    try { localStorage.setItem(LOOK, JSON.stringify({ ...look, told })); } catch { /* 저장 없이 계속 */ }
    // 어두운 화면으로 바꾸는 순간에만 색이 부드럽게 바뀐다.
    if (theme && !calm()) { document.documentElement.classList.add("shift"); setTimeout(() => document.documentElement.classList.remove("shift"), 320); }
    applyLook(); showSet();
  }
};

$("days").onclick = (e) => {
  const d = e.target.closest("[data-day]")?.dataset.day;
  if (!d) return;
  const left = $("days").scrollLeft;
  day = d; render();
  $("days").scrollLeft = left;
  $("days").querySelector("[aria-pressed=true]").focus({ preventScroll: true });
  seeDay(true);
};
// 빈 날에서 가까운 다른 날로
$("list").addEventListener("click", (e) => { if (e.target.closest("[data-wide]")) { wide = `${day}|${kind}`; showList(); } });
$("list").addEventListener("click", (e) => { const d = e.target.closest("[data-day]")?.dataset.day; if (d) { day = d; render(); scrollTo(0, 0); } });
// 조건 창. 미취학은 만 나이를 알아야 해서 태어난 달까지 받는다.
const options = (list, value, unit, ask) => `<option value="">${ask}</option>` + list.map((v) => `<option value="${v}"${v === value ? " selected" : ""}>${v}${unit}</option>`).join("");
function drawKids(kids, people) {
  const now = new Date(), years = Array.from({ length: now.getFullYear() - schoolYear(now) + 13 }, (_, i) => now.getFullYear() - i);
  $("kids").innerHTML = kids.map((k, i) => `<div class="kid"><div class="born">
    <select name="year" aria-label="${i + 1}번째 아이 태어난 해" required>${options(years, k.year, "년생", "태어난 해")}</select>
    <select name="month" aria-label="${i + 1}번째 아이 태어난 달"${k.year && !inSchool(k.year) ? " required" : " hidden"}>${options([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], k.month, "월", "태어난 달")}</select>
    ${kids.length > 1 ? `<button type="button" data-drop="${i}" aria-label="${i + 1}번째 아이 빼기">빼기</button>` : ""}</div>
    <input name="nick" maxlength="8" autocomplete="off" aria-label="${i + 1}번째 아이 별명" placeholder="별명 (안 적어도 돼요)" value="${esc(k.name)}">
    <p class="grade" aria-live="polite"></p></div>`).join("");
  tellGrade();
  $("add").hidden = kids.length >= MAX_KIDS;
  // 보호자가 적어도 한 명은 있어야 하므로 아이 수보다 한 명 많은 데서 시작한다.
  const least = kids.length + 1, select = $("form").elements.people;
  select.innerHTML = Array.from({ length: MAX_PEOPLE - least + 1 }, (_, i) => `<option>${least + i}</option>`).join("");
  select.value = Math.min(Math.max(people, least), MAX_PEOPLE);
}
const chosen = () => [...$("kids").children].map((el) => {
  const [year, month] = ["year", "month"].map((n) => +el.querySelector(`[name=${n}]`).value), name = el.querySelector("[name=nick]").value.trim();
  return { ...(year && { year }), ...(year && !inSchool(year) && month && { month }), ...(name && { name }) };
});
// 고른 해로 센 지금 나이를 바로 보여 준다.
function tellGrade() {
  chosen().forEach((k, i) => { $("kids").children[i].querySelector(".grade").textContent = k.year && (k.month || inSchool(k.year)) ? `지금 ${grade(k)}${inSchool(k.year) ? "" : " (미취학)"}` : ""; });
}
$("kids").onchange = (e) => {
  if (e.target.name === "year") {
    const month = e.target.parentElement.querySelector("[name=month]"), ask = !!e.target.value && !inSchool(+e.target.value);
    month.hidden = !ask; month.required = ask;
  }
  tellGrade();
};
$("add").onclick = () => {
  drawKids([...chosen(), {}], +$("form").elements.people.value + 1);
  $("kids").lastElementChild.querySelector("select").focus();
};
$("kids").onclick = (e) => {
  if (e.target.dataset.drop === undefined) return;
  drawKids(chosen().filter((_, i) => i !== +e.target.dataset.drop), +$("form").elements.people.value - 1);
  $("add").focus();
};
function openSheet(kids) {
  drawKids(kids, family.people);
  $("form").elements.time.value = family.time;
  $("form").elements.home.value = family.home || "";
  $("sheet").showModal();
}
$("family").onclick = () => openSheet(example ? [{}] : family.kids);
// 조건을 저장하고 다시 찾는다.
function setFamily(f) {
  family = f;
  example = false;
  try { localStorage.setItem(SAVED, JSON.stringify(family)); } catch { /* 저장 없이 계속 */ }
  render();
}
// 조건 창은 아래로 가라앉으며 닫힌다.
function shut() {
  const d = $("sheet");
  if (!d.open) return;
  if (calm()) return d.close();
  d.classList.add("bye");
  setTimeout(() => { d.classList.remove("bye"); d.close(); }, 160);
}
// dialog가 없는 브라우저에서는 속성으로 열고 닫는다.
for (const d of [$("sheet"), $("asked")]) if (!d.showModal) {
  d.classList.add("old");
  Object.defineProperty(d, "open", { get: () => d.hasAttribute("open") });
  d.showModal = () => d.setAttribute("open", "");
  d.close = () => { d.removeAttribute("open"); d.dispatchEvent(new Event("close")); };
}
$("sheet").onclick = (e) => { if (e.target === $("sheet")) shut(); };
$("sheet").addEventListener("cancel", (e) => { e.preventDefault(); shut(); });
$("form").onsubmit = (e) => {
  const f = $("form").elements;
  e.preventDefault();
  setFamily({ kids: chosen().sort((a, b) => ageOf(a) - ageOf(b)), people: +f.people.value, time: f.time.value, home: f.home.value });
  shut();
};

// 빈자리는 10분마다 확인하는 Supabase에서 받고, 못 받거나 data.json이 더 새것이면 그 장소는 data.json을 그대로 쓴다. 누구나 읽는 주소라 키가 없다.
const LIVE = "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-watch";
const getJson = (url, wait) => fetch(url, { cache: "no-cache", signal: until(wait) }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
function withLive(d, live) {
  const old = [...d.slots, ...d.full], newest = {}, back = {};
  for (const s of old) { if (s.checked > (newest[s.venue] || "")) newest[s.venue] = s.checked; back[slotKey(s)] = s.reopened; }
  const use = new Set(Object.keys(live.checked).filter((v) => d.venues?.[v] && live.checked[v] >= (newest[v] || "")));
  const rows = live.rows.map(([venue, date, start, end, status, remaining, checked, reopened]) => ({ venue, date, start, end, status, remaining, checked, reopened }))
    .filter((s) => use.has(s.venue) && d.days.includes(s.date)).map((s) => ({ ...d.venues[s.venue], ...s, reopened: s.reopened || (s.status === "열림" && back[slotKey(s)]) || "" }));
  const pick = (list, status) => [...list.filter((s) => !use.has(s.venue)), ...rows.filter((s) => s.status === status)]
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  return { ...d, slots: pick(d.slots, "열림"), full: pick(d.full, "마감"), live: use.size ? Object.values(live.checked).sort().at(-1) : "" };
}
const load = () => Promise.all([getJson("data.json", 20000), getJson(LIVE, 8000).catch(() => null)]).then(([d, live]) => {
  if (down && navigator.onLine !== false) net(false);
  if (live?.rows) d = withLive(d, live);
  if (data && (d.made === data.made && d.live === data.live || $("sheet").open)) return;
  data = d;
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  data.days = data.days.filter((x) => x > today);
  if (!data.days.length) throw new Error("old");
  if (!data.days.includes(day)) day = data.days.find((x) => matches(x).length) || data.days[0];
  const checks = [...data.slots, ...data.full, ...data.programs.filter((p) => p.checked.length > 10 && p.remaining !== null)].map((x) => x.checked).sort(), oldest = checks[0] || data.made, newest = checks.at(-1) || data.made;
  $("checked").textContent = `${short(newest.slice(0, 10))} ${newest.slice(11)}`;
  lastSeen = Date.parse(`${newest.replace(" ", "T")}:00+09:00`);
  $("foot").textContent = "자리는 그사이 찰 수 있어요. 신청은 각 누리집에서 직접 해 주세요. 자료 출처와 확인 시각은 설정에 있어요.";
  $("source").textContent = `자리는 ${oldest}부터 ${newest.slice(11)} 사이에 확인한 값이라 그사이 찰 수 있어요. 신청은 각 누리집에서 직접 해 주세요. ${data.shows.some((s) => s.kopis) ? "공연은 공연예술통합전산망(KOPIS, 예술경영지원센터)에서 받고, 거기에 없는 공연과 " : "공연, "}국립아시아문화전당, 키즈카페 정보는 2026-12-25에 손으로 모았어요.`;
  tell();
  tellOpening();
  care();
  render();
});
load().then(() => {
  // 새 자료가 왔는지 5분마다, 그리고 화면으로 돌아올 때 본다. 못 받으면 보던 화면을 그대로 둔다.
  setInterval(() => load().catch(() => net(true)), REFRESH);
  if (navigator.onLine === false) net(true);
  askApplied();
  if (lastSaved()?.open) showLast();
  // 접수 시작은 시각만으로 알 수 있어 새 자료를 기다리지 않는다.
  setInterval(() => { if (tellOpening()) showFresh(); }, 20 * 1000);
  setInterval(tick, 60 * 1000);
  setInterval(() => { const m = trip?.msgs.at(-1); care(); if (trip?.msgs.at(-1) !== m) { showHome(); drawTrip(); } }, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load().catch(() => net(true)); });
}).catch(() => {
  // 빈 버튼과 빈 제목이 남지 않게 자료가 필요한 곳은 숨기고, 탭마다 안내와 다시 시도만 둔다.
  document.body.classList.add("off");
  $("ask").textContent = "빈자리를 불러오지 못했어요";
  for (const el of document.querySelectorAll("#pick, .lost")) el.innerHTML = '<h2>자료가 없거나 오래됐어요</h2><p class="sub">잠시 뒤에 다시 시도해 주세요.</p><button class="go" type="button" data-again>다시 시도</button>';
  document.body.onclick = (e) => { if (e.target.dataset.again !== undefined) location.reload(); };
});
