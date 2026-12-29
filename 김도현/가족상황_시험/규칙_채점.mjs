// 지금 화면의 추천 규칙(아이나들이/web의 app.js, plan.js)에 시험 문제의 조건을 손으로 넣은 것처럼 채점한다. AI는 부르지 않는다.
// 실행: node 김도현/가족상황_시험/규칙_채점.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const fixed = JSON.parse(read("고정자료_20261228_1507.json")), { 문제: quiz } = JSON.parse(read("문제와_정답.json"));

// 화면이 없어도 app.js가 열리도록 빈 화면을 흉내 낸다. 인터넷은 쓰지 않는다.
const blank = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? [][Symbol.iterator] : k === "then" ? undefined : t[k] ?? blank()), set: () => true, apply: () => blank() });
class FixedDate extends Date { constructor(...a) { a.length ? super(...a) : super("2026-12-28T15:10:00+09:00"); } static now() { return new FixedDate().getTime(); } }
const box = vm.createContext({ document: blank(), window: {}, history: blank(), sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, localStorage: { getItem: () => null, setItem() {} }, location: { hostname: "test" }, Date: FixedDate, fetch: () => Promise.reject(new Error("인터넷 안 씀")), setInterval() {}, setTimeout() {}, AbortSignal, console, Notification: { permission: "denied" }, addEventListener() {}, matchMedia: () => blank(), navigator: {} });
for (const f of ["plan.js", "app.js"]) vm.runInContext(read(`../../아이나들이/web/${f}`), box, { filename: f });
await new Promise((r) => setImmediate(r));
const slot = ([venue, date, start, end, remaining = 0]) => ({ ...fixed.venues[venue], venue, date, start, end, remaining, reopened: "", url: "", fee: "", checked: fixed.made });
box.input = { made: fixed.made, days: fixed.days, venues: fixed.venues, slots: fixed.slots.map(slot), full: fixed.full.map(slot), programs: [], shows: [], exhibitions: [], cafes: [], events: [] };
vm.runInContext("data = input", box);

const VENUE = { 시청: "city_hall", 키움뜰: "kiumtteul" }, key = (s) => (Array.isArray(s) ? s.slice(0, 3) : [s.venue, s.date, s.start]).join(" ");
let right = 0, wrong = 0;
for (const q of quiz) {
  const c = q.조건, want = VENUE[c.장소] || "";
  box.f = { kids: c.나이눈금.map((age) => ({ age })), people: c.나이눈금.length + c.어른, time: c.시간, home: "gwangju" };
  box.days = c.날짜; box.want = want;
  // 추천 목록, 나눠 가기, 하나만 바꾸기, 마감된 곳의 같은 날 다른 곳, 같은 곳의 다른 날
  const r = vm.runInContext(`family = f; ({ list: days.flatMap(matches), split: splitPlan(days[0]), relax: relaxPlans(days[0]).map((o) => o.slot), same: want ? relaxPlans(days[0], [want]).map((o) => o.slot) : [],
    other: want ? data.full.filter((s) => s.venue === want && s.date === days[0]).slice(0, 1).flatMap((src) => instead({ src, date: src.date })).map((o) => o.x) : [] })`, box);
  const allow = new Set(q.허용회차.map(key)), pairs = new Set(q.허용묶음.map((p) => p.map(key).join("+")));
  const good = (l) => l.length > 0 && l.every((s) => allow.has(key(s)));
  const inPlace = c.장소고정 ? r.list.filter((s) => s.venue === want) : r.list;
  let ok, show;
  if (q.정답종류.includes("나눠")) { show = r.split ? [r.split.parts.map((p) => p.slot)] : []; ok = !r.list.length && show.length > 0 && pairs.has(show[0].map(key).join("+")); show = show.flat(); }
  else if (q.정답종류 === "없음") { show = r.list; ok = !r.list.length; }
  else if (q.정답종류.includes("바꿔")) { show = c.장소 ? r.same : r.relax; ok = !inPlace.length || !c.장소고정 && !r.list.some((s) => allow.has(key(s))) ? good(show) : false; if (q.정답종류.startsWith("날짜") && show.some((s) => c.날짜.includes(s.date))) ok = false; }
  else if (q.정답종류 === "다른 곳 추천") { show = r.other; ok = good(r.other) && good(r.list); }
  else { show = inPlace; ok = good(show) && show.length === allow.size; }
  ok ? right++ : wrong++;
  console.log(`${ok ? "맞음" : "틀림"} ${String(q.번호).padStart(2)} ${q.정답종류} | ${show.slice(0, 3).map((s) => `${s.name} ${s.date} ${s.start}(${s.remaining})`).join(", ") || "없음"}${show.length > 3 ? ` 외 ${show.length - 3}` : ""}`);
}
console.log(`\n조건을 정확히 넣었을 때: ${quiz.length}개 중 ${right}개 맞음, ${wrong}개 틀림`);
