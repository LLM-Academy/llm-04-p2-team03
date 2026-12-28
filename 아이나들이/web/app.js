const $ = (id) => document.getElementById(id);
const WEEK = "일월화수목금토";
const SAVED = "gwangju-kids-family";

// 직접 그린 캐릭터. 몸 모양 4가지에 같은 눈을 붙인다.
const BODY = {
  cloud: "M22 74C6 66 8 44 25 41 24 21 48 12 59 26 75 16 94 30 87 47 103 57 95 80 77 79 66 94 38 94 22 74Z",
  drop: "M50 8C62 8 68 24 78 40 90 60 86 92 50 92 14 92 10 60 22 40 32 24 38 8 50 8Z",
  bean: "M20 30C28 8 62 6 78 22 96 40 92 82 66 90 48 96 44 82 32 82 10 80 10 52 20 30Z",
  bun: "M10 62C8 32 30 14 52 14 76 14 94 34 90 64 88 86 72 90 50 90 28 90 12 86 10 62Z",
};
const MOUTH = {
  smile: '<path d="M42 66Q50 75 58 66" fill="none" stroke="#15153A" stroke-width="3.5" stroke-linecap="round"/>',
  open: '<path d="M41 64H59Q58 77 50 77 42 77 41 64Z" fill="#15153A"/>',
  oh: '<ellipse cx="50" cy="69" rx="4.5" ry="5.5" fill="#15153A"/>',
  flat: '<path d="M43 69H57" stroke="#15153A" stroke-width="3.5" stroke-linecap="round"/>',
};
const face = (body, color, mouth = "smile", look = 2) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${BODY[body]}" fill="${color}"/>
<g class="blink"><circle cx="39" cy="49" r="10" fill="#fff"/><circle cx="61" cy="49" r="10" fill="#fff"/>
<circle cx="${39 + look}" cy="51" r="5" fill="#15153A"/><circle cx="${61 + look}" cy="51" r="5" fill="#15153A"/></g>${MOUTH[mouth]}</svg>`;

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
const grade = (k) => { const a = ageOf(k); return AGES[a] || (a < 2 ? `만 ${Math.max(a, 0)}세` : "초등 졸업"); };
// 대상에 드는 아이. 안내에 태어난 해가 적혀 있으면 나이 대신 그 해로 바로 비교한다.
const who = (x) => family.kids.filter((k) => {
  if (x.born && k.year) return x.born[0] <= k.year && k.year <= x.born[1];
  const a = ageOf(k); return !x.ages || (x.ages[0] <= a && a <= x.ages[1]);
});
const names = (kids) => kids.map((k) => k.name || grade(k)).join(", ");
// 일부만 갈 수 있을 때만 누가 되는지 알린다.
const only = (x) => { const k = who(x); return x.ages && k.length < family.kids.length ? `${names(k)}만 대상이에요` : ""; };
const timeFits = (s, time) => time === "any" || (time === "am" ? s.start < "12:00" : s.start >= "12:00");

let data, day;
// 처음 온 사람에게는 초등 1학년 한 명을 예시로 보여 주고, 아이를 넣어 달라고 한다.
let family = { kids: [{ year: schoolYear(new Date()) - 7 }], people: 3, time: "pm" }, example = true;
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
  const kids = who(x), adults = family.people - family.kids.length, out = [], add = (state, text) => out.push({ state, text });
  if (!x.ages) add("ask", "대상 나이");
  else if (kids.length < family.kids.length) add("part", `${names(kids)}만 대상`);
  else add("ok", "나이");
  if (x.venue) x.guardian === null ? add("ask", "보호자도 인원에 넣는지") : add("ok", x.guardian ? `보호자까지 ${family.people}명 예약` : `아이만 ${kids.length}명 예약`);
  for (const r of x.rules || []) {
    if (r.kind === "ask") add("ask", r.text);
    // 만 나이로도 세는 나이로도 대상이면 물어볼 것이 없다.
    if (r.kind === "age_basis" && x.ages && kids.some((k) => { const n = k.year && new Date().getFullYear() - k.year + 1; return !n || n < x.ages[0] || n > x.ages[1]; })) add("ask", "적힌 나이가 만 나이인지");
    if (r.kind === "per_adult") kids.length <= adults * r.n ? add("ok", `보호자 1명이 아이 ${r.n}명까지`) : add("no", `보호자 1명이 아이 ${r.n}명까지라 보호자가 ${Math.ceil(kids.length / r.n)}명 필요`);
    if (r.kind === "home") family.home === "gwangju" ? add("ok", "광주 아이만") : family.home === "other" ? add("no", "광주 아이만 이용") : add("ask", family.home ? "전남에 사는 아이도 되는지" : "광주 아이만 이용, 사는 곳을 골라 주세요");
    if (r.kind === "team") family.people === r.n ? add("ok", `${r.n}명 한 팀`) : add("ask", `${r.n}명이 한 팀인데 ${family.people}명도 되는지`);
  }
  return out;
}
const FIT = { no: "안 맞음", part: "일부만 맞음", ask: "확인 필요", ok: "맞음" };
const clash = (x) => checks(x).some((c) => c.state === "no");
const chip = (state, text) => `<span class="fit"><b class="${state}">${FIT[state]}</b> ${esc(text)}</span>`;
// 포스터 그림에서 읽은 것은 누리집 글과 맞춰 보지 못했으므로 원문을 보게 한다. 줄 전체가 원문 링크다.
const POSTER = `<span class="fit"><b class="ask">포스터에서 읽음, 확인 필요</b> 원문 보기</span>`;
// 목록 한 줄에는 가장 조심할 것만 보여 준다. 일부만 맞을 때는 물어볼 것도 같이 보여 준다.
function verdict(x) {
  const list = checks(x), of = (state) => list.filter((c) => c.state === state).map((c) => c.text).join(", ");
  const first = Object.keys(FIT).find(of);
  return chip(first, of(first)) + (first === "part" && of("ask") ? chip("ask", of("ask")) : "");
}

// 모두 함께 갈 수 있는 자리
const together = (d) => data.slots.filter((s) => s.date === d && who(s).length === family.kids.length && s.remaining >= need(s) && timeFits(s, family.time));
const matches = (d) => together(d).filter((s) => !clash(s));
const once = (s, i, all) => all.findIndex((x) => x.venue === s.venue) === i;
// 나이와 자리는 되지만 규정에 걸리는 곳. 추천하지 않고 이유와 함께 맨 뒤에 보여 준다.
const blocked = (d) => together(d).filter(clash).filter(once);
// 아이 일부만 갈 수 있는 자리. 그 아이들과, 인원에 넣는 곳이면 보호자 한 명까지 들어갈 수 있어야 한다. 장소마다 가장 빠른 하나만 보여 준다.
const partly = (d) => data.slots.filter((s) => { const n = who(s).length; return s.date === d && n && n < family.kids.length && s.remaining >= n + (s.guardian !== false) && timeFits(s, family.time) && !clash(s); }).filter(once);

function card(kind, label, title, lines, action, mouth) {
  const looks = { show: ["bean", "#1746F5"], event: ["cloud", "#FFC933"], cafe: ["bun", "#F59AC6"], closed: ["bun", "#B9B2A6"] };
  return `<li class="card ${kind}"><span class="tag">${esc(label)}</span><h3>${esc(title)}</h3>${lines.filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("")}${action}${face(...looks[kind], mouth || "smile", -2)}</li>`;
}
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
  if (/전체\s*관람/.test(text || "")) return [0, 99];
  const range = /(\d+)\s*(개월|세)\s*~\s*(\d+)\s*세/.exec(text || ""), upto = /^(\d+)세 이하(?=,|$)/.exec(text || "");
  if (range) return [range[2] === "세" ? +range[1] : Math.ceil(range[1] / 12), +range[3]];
  if (upto) return [0, +upto[1]];
  const m = /(\d+)\s*(개월|세)\s*이상/.exec(text || "");
  return m && [m[2] === "세" ? +m[1] : Math.ceil(m[1] / 12), 99];
}
function instead({ src, date: d }) {
  if (!src || !data.days.includes(d)) return [];
  const kids = who(src), fits = (x) => kids.every((k) => who(x).includes(k)), whom = names(kids);
  const minutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const far = (s) => (src.venue && src.start ? Math.abs(minutes(s.start) - minutes(src.start)) : minutes(s.start));
  const unsure = (x) => checks(x).filter((c) => c.state === "ask").length;
  const aged = (x) => (x.ages ? `대상(${x.target})에 ${whom} 포함` : "");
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
      ...data.shows.filter((s) => s.days.includes(d) && s.times.split(",").some((t) => timeFits({ start: t.trim() }, family.time)))
        .map((s) => other("공연", { ages: ageLimit(s.target) }, s.title, s.url, [`같은 날 ${s.times}`, s.place, s.target])),
      ...data.exhibitions.filter((e) => showing(e, d)).sort((a, b) => /어린이/.test(b.title) - /어린이/.test(a.title))
        .map((e) => other("전시", { ages: null }, e.title, e.url, ["같은 날 여는 전시", e.place, e.fee])),
      ...data.cafes.filter((c) => !c.closed[d]).map((c) => other("키즈카페", { ages: ageLimit(c.limit) }, c.name, c.url, ["확인된 휴무 없음", c.gu, cafeLimit(c)])),
    ].filter((o) => fits(o.x)).sort((a, b) => !a.x.ages - !b.x.ages);
  }
  const [first] = list, second = first && (list.find((o) => o.group !== first.group && !o.x.ages === !first.x.ages) || list[1]);  // 두 번째는 되도록 다른 곳에서
  return [first, second].filter(Boolean);
}
const NO_AGE = '<span class="fit"><b class="ask">나이 확인 필요</b></span>';
function insteadRows(i) {
  const list = instead(i);
  const same = samePlaceHtml(i.src, i.date);
  const seats = list.length && (list[0].x.status || list[0].x.venue);
  // 신청할 수 있는 다른 곳이 없으면 아이들을 나눠서 갈 자리가 있는지 먼저 본다.
  const split = seats ? null : splitPlan(i.date);
  const apart = split ? `<p>모두 함께 신청할 다른 체험은 없지만, 나눠서 가면 자리가 있어요. ${esc(splitNote(split))}</p><ul>${splitRows(split)}</ul>` : "";
  if (!list.length) return `<div class="alts">${apart || "<p>이날 우리 아이에게 맞는 다른 곳을 찾지 못했어요.</p>"}${same}</div>`;
  const fit = ({ x }) => (x.ages ? "" : NO_AGE) + (seats ? x.ages ? verdict(x) : checks(x).filter((c) => c.state === "ask" && c.text !== "대상 나이").map((c) => chip("ask", c.text)).join("") : "") + (x.poster ? POSTER : "");
  return `<div class="alts">${apart}<p>${seats ? "같은 날 신청할 수 있는 곳이에요." : apart ? "함께 가려면 이런 선택도 있어요. 남은 자리는 알 수 없어요." : "이날 신청할 수 있는 체험이 없어 다른 선택을 보여 드려요. 남은 자리는 알 수 없어요."}</p>
    <ul>${list.map((o) => row(o.big, o.unit, o.title, o.why.filter(Boolean).join(" · "), o.url, o.action, fit(o))).join("")}</ul>${same}</div>`;
}
let looking = "";  // 대안을 펼쳐 둔 마감 자리

function showWatch() {
  const items = fullItems(), listed = new Set(items.map((i) => i.key));
  // 조건을 바꿨거나 그 사이트를 못 읽은 동안에도 지켜보던 것은 목록에 남긴다.
  for (const [key, w] of Object.entries(watching)) if (!listed.has(key) && !hit(key)) items.push({ key, date: w.date, left: data.full.some((s) => key.startsWith(`${s.venue}|${s.date}|`)) ? 0 : null, name: w.name, when: w.when, only: "" });
  // 지켜보는 것, 고른 날짜, 나머지 날짜 순서로 보여 준다.
  items.sort((a, b) => !!watching[b.key] - !!watching[a.key] || (b.date === day) - (a.date === day));
  const html = items.map((i) => { const on = !!watching[i.key]; return `<li class="item"><span class="left">${i.left === null ? "확인 중" : i.left ? `<b>${i.left}</b>자리뿐` : "마감"}</span>
    ${i.src && data.days.includes(i.date) ? `<button type="button" class="what" data-alt="${esc(i.key)}" aria-expanded="${looking === i.key}">` : '<span class="what">'}<strong>${esc(i.name)}</strong><span>${esc([i.when, i.only].filter(Boolean).join(" · "))}</span>${i.src && data.days.includes(i.date) ? `<u>${looking === i.key ? "닫기" : "이날 다른 곳 보기"}</u></button>` : "</span>"}
    <button type="button" data-watch="${esc(i.key)}" aria-pressed="${on}" aria-label="${esc(`${i.name} ${i.when} ${on ? "지켜보기 끄기" : "자리 나면 알림"}`)}">${on ? "지켜보는 중" : "자리 나면 알림"}</button>${looking === i.key ? insteadRows(i) : ""}</li>`; });
  const count = Object.keys(watching).length;
  $("watch-note").textContent = !items.length ? "이 조건에서는 마감된 자리가 없어요." : count ? `${count}개를 지켜보고 있어요. 이 화면을 켜 두면 자리가 났을 때 알려드려요.` : `가고 싶은 자리를 골라 두세요. 약 ${data.live ? 10 : 30}분마다 취소 자리를 확인해요. ${KEEP_OPEN}`;
  $("to-watch").textContent = count ? `마감된 자리 ${count}개 지켜보는 중` : items.length ? `마감된 자리 ${items.length}개, 나면 알림 받기` : "마감된 자리 없음";
  $("full").innerHTML = html.slice(0, SHOWN).join("");
  const rest = $("full-rest");
  rest.hidden = html.length <= SHOWN;
  rest.querySelector("summary").textContent = `${html.length - SHOWN}개 더 보기`;
  rest.querySelector("ul").innerHTML = html.slice(SHOWN).join("");
}
$("watch").onclick = (e) => {
  const alt = e.target.closest("[data-alt]")?.dataset.alt;
  if (alt) {
    looking = looking === alt ? "" : alt;
    showWatch();
    [...$("watch").querySelectorAll("[data-alt]")].find((b) => b.dataset.alt === alt)?.focus({ preventScroll: true });
    return;
  }
  const key = e.target.dataset.watch;
  if (!key) return;
  if (watching[key]) delete watching[key];
  else {
    const i = fullItems().find((x) => x.key === key);
    watching[key] = { name: i.name, when: i.when, date: i.date, people: i.need ?? 1, told: false };
    askNotice();
  }
  saveWatch(); showWatch(); showFresh();
  [...$("watch").querySelectorAll("[data-watch]")].find((b) => b.dataset.watch === key)?.focus({ preventScroll: true });
};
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
const KEEP_OPEN = "이 화면을 켜 둬야 알려드릴 수 있어요. 휴대폰에서는 알림 창 없이 화면 맨 위에만 나올 수 있어요.";
const askNotice = () => { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); };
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
$("early").onclick = (e) => {
  const key = e.target.dataset.open;
  if (!key) return;
  if (opening[key]) delete opening[key];
  else {
    const list = data.programs.filter((p) => who(p).length && openKey(p) === key), [p] = list;
    opening[key] = { ids: list.map((x) => x.id), apply: p.apply, library: p.library, url: p.url, name: list.length > 1 ? `${p.title} 외 ${list.length - 1}개` : p.title };
    opening[key].stage = stage(opening[key]);
    askNotice();
  }
  saveOpening(); showFresh(); showPrograms();
  [...$("early").querySelectorAll("[data-open]")].find((b) => b.dataset.open === key)?.focus({ preventScroll: true });
};

// 꽉 찼다가 다시 열린 자리. 날짜와 상관없이 우리 가족 조건에 맞으면 맨 위에 알린다.
function showFresh() {
  const hits = Object.keys(watching).map((key) => ({ key, ...hit(key) })).filter((h) => h.url);
  const list = data.days.flatMap(matches).filter((s) => s.reopened && !hits.some((h) => h.name === s.name && h.when === `${short(s.date)} ${s.start}`)).slice(0, 3);
  const opens = Object.values(opening).map((w) => ({ w, n: stage(w) })).filter((x) => x.n).sort((a, b) => (a.n === 4) - (b.n === 4) || b.n - a.n);
  const seats = hits.length || list.length, live = opens.filter((x) => x.n === 3).length;
  $("fresh").hidden = !seats && !opens.length;
  document.title = hits.length ? `자리 났어요 (${hits.length}) · 광주 아이 나들이` : live ? `신청 열렸어요 (${live}) · 광주 아이 나들이` : "광주 아이 나들이";
  const openHtml = opens.length ? `<h2${seats ? "" : ' id="fresh-title"'}>${say(opens[0].w, opens[0].n)}</h2><ul class="open">${opens.map(({ w, n }) => row(label(w, n), "", w.name, `${w.library} · ${openWhen(w)}`, w.url, n === 3 ? "신청" : "보기")).join("")}</ul>` : "";
  $("fresh").innerHTML = (seats ? `<h2 id="fresh-title">${hits.length ? "지켜보던 자리가 났어요" : "새로 빈자리가 생겼어요"}</h2><ul class="open">${hits.map((h) => row(h.left, "자리", h.name, h.when, h.url)).join("")}${list.map((s) => row(s.remaining, "자리", s.name, `${short(s.date)} ${s.start} · ${short(s.reopened.slice(0, 10))} ${s.reopened.slice(11)} 발견`, s.url)).join("")}</ul>` : "") + openHtml;
}

// 신청할 수 있는 곳 한 줄: 남은 자리, 이름, 시간, 신청 단추
const row = (big, unit, title, sub, url, action = "신청", fit = "") => `<li><a href="${link(url)}" target="_blank" rel="noopener"><span class="left"><b>${esc(big)}</b>${esc(unit)}</span>
  <span class="what"><strong>${esc(title)}</strong><span>${esc(sub)}</span>${fit}</span><span class="apply">${esc(action)}</span></a></li>`;

// 그날 신청할 수 있는 것. 체험은 장소마다 한 줄로 묶고, 가장 빠른 시간의 자리를 크게 보여 준다.
function openOn(d) {
  const groups = new Map();
  for (const s of [...matches(d), ...partly(d)]) groups.set(s.venue, [...(groups.get(s.venue) || []), s]);
  const plays = [...groups.values()].map((list) => {
    const [s] = list, [title, site] = course(s.name);
    return { slot: s, all: who(s).length === family.kids.length, html: row(s.remaining, "자리", title, [list.map((x) => x.start).join(", "), site].filter(Boolean).join(" · "), s.url, "신청", verdict(s)) };
  });
  const books = data.programs.filter((p) => runs(p, d) && p.status === "접수중" && p.remaining !== 0 && who(p).length)
    .map((p) => ({ bad: clash(p), all: who(p).length === family.kids.length && (p.remaining === null || p.remaining >= family.kids.length), html: row(p.remaining ?? "?", p.remaining === null ? "자리 미확인" : "자리", p.title, [p.library, p.target, p.open_end && "이날 개강", p.ai && "AI가 찾음"].filter(Boolean).join(" · "), p.url, p.poster ? "원문" : "신청", verdict(p) + (p.poster ? POSTER : "")) }));
  const no = blocked(d).map((s) => ({ slot: s, bad: true, html: row(s.remaining, "자리", course(s.name)[0], s.start, s.url, "보기", verdict(s)) }));
  return [...plays, ...books, ...no];
}

// 모두 함께 갈 수 있는 것과 아이 일부만 갈 수 있는 것을 나눠 센다.
function canGo(d) {
  const list = openOn(d).filter((o) => !o.bad), all = list.filter((o) => o.all).length;
  return { n: list.length, all, some: list.length - all };
}

function showPick(best) {
  $("hero-face").innerHTML = best ? face("cloud", "#FFC933", "open") : face("cloud", "#FFC933", "oh", -3);
  if (best) {
    $("pick").innerHTML = `<span class="tag now">지금 신청 가능</span><h2>${esc(best.name)}</h2>
      <p>${esc(best.start)}~${esc(best.end)} · ${esc(best.fee)} · ${esc(best.place)}</p>
      <p class="seats"><b>${best.remaining}</b>자리 남음</p>
      <a class="go" href="${link(best.url)}" target="_blank" rel="noopener">신청하러 가기</a>
      <p class="sub">대상(${esc(best.target)})과 시간이 맞는 가장 빠른 자리예요.</p>
      <h3>우리 집 조건과 맞춰 보기</h3><ul class="fits">${checks(best).map((c) => `<li>${chip(c.state, c.text)}</li>`).join("")}</ul>
      <details><summary>가기 전에 볼 것</summary><ul>${best.notes.map((n) => `<li>${esc(n)}</li>`).join("")}<li>문의 ${esc(best.phone)}</li></ul></details>`;
    return;
  }
  // 단추는 바로 위에서 제안한 날짜로 간다.
  const next = relaxPlans(day).find((o) => o.date !== day)?.date;
  const some = partly(day).length > 0;
  $("pick").innerHTML = `<span class="tag">${some ? "함께는 어려워요" : "빈자리 없음"}</span>
    <h2>${some ? "이날은 아이 모두 함께 들어갈 체험이 없어요" : "이날은 조건에 맞는 체험 자리가 없어요"}</h2>
    <p class="sub">${some ? "나이마다 대상이 달라요. 아래에서 누가 갈 수 있는지 보세요. 나눠서 들어가면 보호자가 더 필요할 수 있어요." : "날짜나 시간을 바꾸거나 아래 다른 선택을 보세요."}</p>
    ${plansHtml(day)}
    ${next ? `<button class="go" type="button" id="jump">${esc(short(next))} 빈자리 보기</button>` : ""}`;
  if (next) $("jump").onclick = () => { day = next; render(); $("ask").scrollIntoView({ block: "center" }); };
}

const SHOWN = 4;
function showOpen(best) {
  const left = openOn(day).filter((o) => !best || o.slot?.venue !== best.venue), list = left.map((o) => o.html), n = left.filter((o) => !o.bad).length;
  $("more").hidden = !list.length;
  $("more-title").textContent = best ? n ? `이날 신청할 수 있는 것 ${n}개 더` : "규정에 안 맞는 곳" : n ? `이날 신청할 수 있는 것 ${n}개` : "자리는 있지만 규정에 안 맞아요";
  $("open").innerHTML = list.slice(0, SHOWN).join("");
  $("rest").hidden = list.length <= SHOWN;
  $("rest").open = false;
  $("rest").querySelector("summary").textContent = `${list.length - SHOWN}개 더 보기`;
  $("rest").querySelector("ul").innerHTML = list.slice(SHOWN).join("");
}

// 키는 받지 않으므로 키 제한은 부모가 보고 판단하게 한다.
const cafeLimit = (c) => (/키 \d/.test(c.limit || "") ? `확인 필요: ${c.limit}` : c.limit);
function showOthers() {
  const cards = data.shows.filter((s) => s.days.includes(day))
    .map((s) => card("show", "공연", s.title, [s.times, s.place, s.fee, s.target], go(s.url, "예매 안내"), "open"));
  for (const e of data.exhibitions)
    if (showing(e, day))
      cards.push(card("event", "전시", e.title, [e.place, `${e.fee} · ${short(e.end)}까지`, /어린이/.test(e.title) ? "" : "아이가 볼 만한지는 확인 못 함"], go(e.url, "전시 안내")));
  for (const e of data.events)
    if (e.start <= day && day <= e.end)
      cards.push(card("event", "행사", e.title, [e.place.replace("전남광주통합특별시 ", ""), `${short(e.end)}까지`, "아이가 볼 만한지는 확인 못 함"], call(e.phone), "open"));
  const open = data.cafes.filter((c) => !c.closed[day]), closed = data.cafes.filter((c) => c.closed[day]);
  for (const c of open)
    cards.push(card("cafe", "키즈카페", c.name, weekend(day) ? [`${c.gu} · ${c.weekend_hours || "시간은 전화 확인"}`, c.weekend_2h_fee ? `주말 2시간 ${won(c.weekend_2h_fee)}` : c.fee_note, cafeLimit(c)]
      : [c.gu, c.fee_note?.startsWith("평일") ? c.fee_note : "평일 시간과 요금은 확인 못 함", cafeLimit(c)], c.phone ? call(c.phone) : go(c.url, "업체 안내")));
  for (const c of closed) cards.push(card("closed", "쉬는 날", c.name, [c.gu, c.closed[day]], go(c.url, "안내 보기"), "flat"));
  $("slider").innerHTML = cards.join("");
  $("slider").scrollLeft = 0;
  arrows();
}

// 같은 곳에서 같은 날 접수하는 반이 여러 개면 한 줄로 묶는다.
function bundle(list) {
  const groups = new Map();
  for (const p of list) { const k = `${p.library}|${p.apply}|${p.status}|${!!p.poster}`; groups.set(k, [...(groups.get(k) || []), p]); }
  return [...groups.values()].flatMap((g) => g.length < 3 ? g.map((p) => [p]) : [g]);
}
function programRows(list, empty) {
  const colors = ["#F59AC6", "#3DB872", "#FFC933", "#FF7A45"], bodies = Object.keys(BODY);
  const state = (p) => p.status === "접수중" ? (p.remaining === null ? "신청 중 · 남은 자리 미확인" : `신청 중 · ${p.remaining}자리`)
    : p.status === "대기자접수" ? `대기 신청만 가능${p.waiting ? ` · 대기 ${p.waiting}자리` : ""}`
    : p.status === "접수예정" && p.apply ? `${short(p.apply.slice(0, 10).replaceAll(".", "-"))} ${/^.{10} (\d\d:\d\d)/.exec(p.apply)?.[1] || ""} 접수 시작`.replace("  ", " ") : p.status;
  return bundle(list).map((g, i) => {
    const [p] = g, many = g.length > 1, from = g.map((x) => x.start).filter(Boolean).sort()[0];
    const key = p.status === "접수예정" ? openKey(p) : "", on = !!opening[key];
    return `<li${key ? ' class="bell"' : ""}><a href="${link(p.url)}" target="_blank" rel="noopener">${face(bodies[i % 4], colors[i % 4])}
    <div><span class="state">${esc(state(p))}</span><strong>${esc(p.title)}${many ? ` 외 ${g.length - 1}개` : ""}</strong><span>${esc(p.library)} · ${esc(from ? `${short(from)}${many || p.open_end ? "부터" : p.days?.length > 1 ? ` 외 ${p.days.length - 1}일` : ""}` : p.ai ? `개강일 확인 필요${p.when && !many ? ` · ${p.when}` : ""}` : "날짜 미확인")}${many ? "" : ` · ${esc(p.target)}`}${p.ai ? " · AI가 찾음" : ""}</span>${!many && p.guardian ? `<span>${esc(p.guardian)}</span>` : ""}${many ? "" : verdict(p)}${p.poster ? POSTER : ""}</div></a>${key ? `<button type="button" data-open="${esc(key)}" aria-pressed="${on}" aria-label="${esc(`${p.library} ${p.title} ${on ? "접수 시작 알림 끄기" : "접수 시작 알림 켜기"}`)}">${on ? "알림 켜짐" : "시작하면 알림"}</button>` : ""}</li>`;
  }).join("") || `<li class="empty">${empty}</li>`;
}
function showPrograms() {
  const fit = data.programs.filter((p) => who(p).length);
  const now = fit.filter((p) => p.status === "접수중" && p.remaining !== 0);
  $("now").innerHTML = programRows(now.filter((p) => !runs(p, day)), "이 나이에 맞는 다른 날 프로그램은 지금 없어요.");
  $("early").innerHTML = programRows(fit.filter((p) => p.status !== "접수중").sort((a, b) => (a.status !== "접수예정") - (b.status !== "접수예정") || a.apply.localeCompare(b.apply)), "이 나이에 맞는 예정 프로그램이 아직 없어요.");
  const soon = new Set(fit.filter((p) => p.status === "접수예정" && openKey(p)).map(openKey)), on = Object.keys(opening).length;
  $("to-early").textContent = on ? `접수 시작 알림 ${on}개 켜짐` : soon.size ? `곧 열리는 신청 ${fit.filter((p) => p.status === "접수예정").length}개 알림 받기` : "";
  $("early-note").textContent = on ? `${on}곳의 접수 시작을 기다리고 있어요. 이 화면을 켜 두면 전날과 시작할 때 알려드려요.` : "가고 싶은 곳을 골라 두면 접수 전날과 시작할 때 알려드려요. " + KEEP_OPEN;
}

function render() {
  const p = parts(day), best = matches(day)[0], count = canGo(day), several = family.kids.length > 1;
  $("ask").innerHTML = `${p.m}월 ${p.d}일 ${p.w}요일<br>${!count.n ? "빈자리가 없어요" : several ? `함께 <b>${count.all}개</b>, 따로 <b>${count.some}개</b>` : `<b>${count.n}개</b> 신청 가능`}`;
  $("days").innerHTML = data.days.map((d) => { const n = canGo(d); return `<button type="button" data-day="${d}" aria-pressed="${d === day}">${short(d)}<small>${!n.n ? "없음" : several ? `함께 ${n.all}<br>따로 ${n.some}` : `${n.n}개`}</small></button>`; }).join("");
  const time = { any: "언제든", am: "오전", pm: "오후" }[family.time];
  const kids = family.kids.map((k) => (k.name ? `${k.name}(${grade(k)})` : grade(k))).join(", "), ask = example || family.kids.some((k) => !k.year);
  $("family").innerHTML = `${esc(`${example ? "예시 " : ""}${kids} · ${family.people}명 · ${time}`)}<u>${example ? "우리 아이 넣기" : ask ? "태어난 해 넣기" : "바꾸기"}</u>`;
  showFresh();
  showWatch();
  showPick(best);
  showOpen(best);
  showOthers();
  showPrograms();
}

function arrows() {
  const s = $("slider");
  $("prev").setAttribute("aria-disabled", s.scrollLeft < 8);
  $("next").setAttribute("aria-disabled", s.scrollLeft + s.clientWidth > s.scrollWidth - 8);
}
const slide = (dir) => {
  const s = $("slider"), smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  s.scrollBy({ left: dir * ((s.firstElementChild?.offsetWidth || 0) + 12), behavior: smooth ? "smooth" : "auto" });
};
$("prev").onclick = () => slide(-1);
$("next").onclick = () => slide(1);
$("slider").addEventListener("scroll", arrows, { passive: true });
$("days").onclick = (e) => {
  const d = e.target.closest("[data-day]")?.dataset.day;
  if (!d) return;
  const left = $("days").scrollLeft;
  day = d; render();
  $("days").scrollLeft = left;
  $("days").querySelector("[aria-pressed=true]").focus({ preventScroll: true });
};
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
$("family").onclick = () => {
  drawKids(example ? [{}] : family.kids, family.people);
  $("form").elements.time.value = family.time;
  $("form").elements.home.value = family.home || "";
  $("sheet").showModal();
};
$("sheet").onclick = (e) => { if (e.target === $("sheet")) $("sheet").close(); };
$("form").onsubmit = () => {
  const f = $("form").elements;
  family = { kids: chosen().sort((a, b) => ageOf(a) - ageOf(b)), people: +f.people.value, time: f.time.value, home: f.home.value };
  example = false;
  try { localStorage.setItem(SAVED, JSON.stringify(family)); } catch { /* 저장 없이 계속 */ }
  render();
};

// 빈자리는 10분마다 확인하는 Supabase에서 받고, 못 받거나 data.json이 더 새것이면 그 장소는 data.json을 그대로 쓴다. 누구나 읽는 주소라 키가 없다.
const LIVE = "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-watch";
const getJson = (url, wait) => fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(wait) }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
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
  if (live?.rows) d = withLive(d, live);
  if (data && (d.made === data.made && d.live === data.live || $("sheet").open)) return;
  data = d;
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  data.days = data.days.filter((x) => x > today);
  if (!data.days.length) throw new Error("old");
  if (!data.days.includes(day)) day = data.days.find((x) => matches(x).length) || data.days[0];
  const checks = [...data.slots, ...data.full, ...data.programs.filter((p) => p.checked.length > 10 && p.remaining !== null)].map((x) => x.checked).sort(), oldest = checks[0] || data.made, newest = checks.at(-1) || data.made;
  $("checked").textContent = `${short(newest.slice(0, 10))} ${newest.slice(11)} 확인`;
  $("foot").textContent = `자리는 ${oldest}부터 ${newest.slice(11)} 사이에 확인한 값이라 그사이 찰 수 있어요. 신청은 각 누리집에서 직접 해 주세요. 공연, 국립아시아문화전당, 키즈카페 정보는 2026-12-25에 손으로 모았어요.`;
  tell();
  tellOpening();
  render();
});
load().then(() => {
  // 새 자료가 왔는지 5분마다, 그리고 화면으로 돌아올 때 본다. 못 받으면 보던 화면을 그대로 둔다.
  setInterval(() => load().catch(() => {}), REFRESH);
  // 접수 시작은 시각만으로 알 수 있어 새 자료를 기다리지 않는다.
  setInterval(() => { if (tellOpening()) showFresh(); }, 20 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load().catch(() => {}); });
}).catch(() => {
  $("ask").textContent = "빈자리를 불러오지 못했어요";
  $("hero-face").innerHTML = face("cloud", "#FFC933", "oh", -3);
  $("pick").innerHTML = '<h2>자료가 없거나 오래됐어요</h2><p class="sub">잠시 뒤에 다시 열어 주세요.</p>';
});
