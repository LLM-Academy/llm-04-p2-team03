// 말로 물어보기. AI는 말을 이해하고 다음에 어떻게 찾을지 고른다. 자리, 나이, 규정은 이 파일의 코드가 확인하고, 확인한 것만 화면에 낸다.
// 저장해 둔 아이 정보는 보내지 않는다. AI에는 저장한 정보가 있는지만 알린다.
const ASK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:8790" : "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-ask";
const MAX_FIND = 3, MAX_CALLS = 8, MAX_PICKS = 3;  // 처음 한 번과 다시 찾기 두 번
const PLACES = { city_hall: ["시청 어린이 안전체험관", (v) => v === "city_hall"], bitgoeul: ["빛고을국민안전체험관", (v) => v.startsWith("bitgoeul")], kiumtteul: ["키움뜰 실내놀이터", (v) => v === "kiumtteul"] };
const venuesOf = (place) => (PLACES[place] ? Object.keys(data.venues).filter(PLACES[place][1]) : []);
let talk = null;

// "5살"은 만 나이인지 세는 나이인지 알 수 없다. 태어난 해나 학년을 말했으면 괜찮다.
const vagueAge = (text) => /(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*살/.test(text) && !/만\s*(\d|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)/.test(text);
// 태어난 달을 모르면 6월로 본다.
const kidOf = (k) => (k.birth_year ? { year: k.birth_year, ...(!inSchool(k.birth_year) && { month: 6 }) } : k.grade ? { age: k.grade + 6 } : k.age ? { age: k.age } : null);

function understand(a) {
  const now = new Date().getFullYear(), told = (a.kids || []).map(kidOf);
  if (!told.length && !(a.use_saved && !example)) return { error: talk.asked ? "나이를 끝내 알 수 없음. answer를 빈 목록으로 부를 것" : "아이 나이를 모름. ask_parent로 물을 것" };
  if (told.some((k) => !k || k.year && (k.year > now || k.year < now - 14) || k.age > 13)) return { error: "아이 나이가 이상함. 초등학생까지만 찾을 수 있음" };
  if (told.length > MAX_KIDS) return { error: `아이는 ${MAX_KIDS}명까지` };
  if (!talk.asked && vagueAge(talk.text) && a.kids.some((k) => !k.birth_year && !k.grade)) return { error: "'살'은 만 나이인지 알 수 없음. ask_parent로 태어난 해를 물을 것" };
  const kids = told.length ? told.sort((x, y) => ageOf(x) - ageOf(y)) : family.kids;
  const adults = Math.min(a.adults || (told.length ? 0 : family.people - family.kids.length), MAX_PEOPLE - kids.length);
  if (a.how === "split" && !adults && !talk.asked) return { error: "나눠 가려면 어른 수를 알아야 함. ask_parent로 물을 것" };
  const dates = [...new Set(a.dates || [])].filter((d) => data.days.includes(d)).slice(0, 5);
  if (!dates.length) return { error: `찾을 수 있는 날은 ${data.days[0]}부터 ${data.days.at(-1)}까지. 날짜를 모르면 ask_parent로 물을 것` };
  return { dates, guessed: !adults, family: { ...family, kids, people: kids.length + (adults || 1), time: ["am", "pm"].includes(a.time) ? a.time : "any" }, venues: venuesOf(a.place), place: PLACES[a.place] ? a.place : "" };
}

// 왜 못 가는지. AI가 다음 방법을 고를 때 본다.
function blockedBy(venue, d) {
  const mine = (s) => s.venue === venue && s.date === d, open = data.slots.filter(mine), v = data.venues[venue];
  if (!who(v).length) return "나이가 맞지 않음";
  if (who(v).length < family.kids.length) return "아이 일부만 나이가 맞음";
  if (!open.length) return data.full.some(mine) ? "마감" : "쉬는 날이거나 예약을 받지 않음";
  if (!open.some((s) => s.remaining >= need(s))) return "남은 자리가 인원보다 적음";
  if (!open.some((s) => timeFits(s, family.time))) return "그 시간에는 자리가 없음";
  return open.every(clash) ? "이용 규정에 맞지 않음" : "";
}

// 찾은 것에 번호를 붙여 두고, AI는 번호로만 고르게 한다.
function keep(found) {
  const id = `c${talk.seen.size + 1}`;
  talk.seen.set(id, { ...found, family });
  return id;
}
// AI에 돌려주는 것. 저장한 이름, 나이, 사는 곳, 인원이 섞이지 않게 장소와 때만 보낸다.
const brief = (s) => ({ date: s.date, weekday: parts(s.date).w, name: s.name, start: s.start });

function findSeats(a) {
  if (talk.finds >= MAX_FIND) return { error: "더 찾을 수 없음. 지금까지 찾은 것으로 suggest_change나 answer를 부를 것" };
  const u = understand(a);
  if (u.error) return u;
  // 날짜를 바꾸는 것은 부모가 동의해야 한다. 처음 찾은 날이 아니면 제안으로만 내게 한다.
  if (talk.days && u.dates.some((d) => !talk.days.includes(d))) return { error: `부모가 말한 날(${talk.days.join(", ")})이 아님. 그 날짜로 how=change를 불러 다른 날을 찾고 suggest_change로 제안할 것` };
  talk.days ||= u.dates;
  talk.finds++;
  talk.cond = u;
  const what = `${u.dates.map(short).join(", ")} ${u.place ? PLACES[u.place][0] : "갈 만한 곳"}`;
  step(a.how === "split" ? `${what}, 나눠서 갈 수 있는지 보는 중` : a.how === "change" ? `${what}, 조건을 하나만 바꿔 찾는 중` : `${what} 자리 확인 중`);
  return withFamily(u.family, () => {
    if (a.how === "split") {
      const found = u.dates.map(splitPlan).filter(Boolean).slice(0, 2);
      return { found: found.map((p) => ({ id: keep({ split: p, date: p.date }), date: p.date, weekday: parts(p.date).w, parts: p.parts.map((x) => ({ kids: x.family.kids.length, name: x.slot.name, start: x.slot.start })) })) };
    }
    if (a.how === "change") {
      const found = relaxPlans(u.dates[0], u.venues);
      return { found: found.map((o) => ({ id: keep({ slot: o.slot, date: o.date, change: o.say }), change: o.say, ...brief(o.slot) })) };
    }
    const found = u.dates.flatMap((d) => {
      const slots = seatsOn(d, u.venues).filter(once).map((s) => ({ id: keep({ slot: s, date: d }), ...brief(s) }));
      const programs = u.place ? [] : data.programs.filter((p) => (p.days || p.start === p.end) && !p.open_end && p.status === "접수중" && p.remaining && runs(p, d) && who(p).length === family.kids.length && p.remaining >= need({ ...p, guardian: false }) && !clash(p))
        .map((p) => ({ id: keep({ program: p, date: d }), date: d, weekday: parts(d).w, name: p.title, place: p.library }));
      return [...slots, ...programs];
    }).slice(0, 12);
    const blocked = u.dates.flatMap((d) => (u.place ? u.venues : Object.keys(data.venues)).map((v) => ({ date: d, name: data.venues[v].name, why: blockedBy(v, d) })).filter((b) => b.why));
    if (u.place) talk.wanted = { ...u, why: found.length ? "" : [...new Set(blocked.map((b) => b.why))][0] || "" };
    if (!found.length) step(`${[...new Set(blocked.map((b) => b.why))].slice(0, 2).join(", ") || "자리가 없음"}. 다른 방법을 찾는 중`);
    return { found, blocked: blocked.slice(0, 10), finds_left: MAX_FIND - talk.finds };
  });
}

// 답하기 직전에 새 자료를 받아 아직 자리가 있는지 다시 본다. 찬 것은 빼고, 남은 것은 새로 읽은 값으로 바꾼다.
function still(c) {
  const again = (s, f) => seatsOn(c.date, [s.venue], { ...f, time: "any" }).find((x) => x.start === s.start);
  if (c.program) { const p = data.programs.find((x) => x.id === c.program.id && x.status === "접수중" && x.remaining); return p && { ...c, program: p }; }
  if (!c.split) { const slot = again(c.slot, c.family); return slot && { ...c, slot }; }
  const list = c.split.parts.map((p) => ({ ...p, slot: again(p.slot, p.family) }));
  return list.every((p) => p.slot) && { ...c, split: { ...c.split, parts: list } };
}
async function recheck(ids) {
  step("보여 드리기 전에 자리를 한 번 더 확인하는 중");
  await load().catch(() => {});
  return [...new Set(ids)].map((id) => talk.seen.get(id)).filter(Boolean).map(still).filter(Boolean);
}

// 화면에 그리기. 단계는 새 줄만 덧붙여 앞줄이 다시 움직이지 않게 하고, 결과는 위에서부터 차례로 나타낸다.
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/></svg>';
const aiHead = (text) => `<h3 class="ai-head">${SPARK}${text}</h3>`;
const paint = (html) => { $("talk-out").innerHTML = html; };
let slowT = 0;
const past = (s) => s.replace(/이해하는 중$/, "이해했어요").replace(/찾는 중$/, "찾았어요").replace(/ 중$/, "");
const step = (text) => {
  talk.steps.push(text);
  let list = $("talk-out").querySelector(".steps");
  if (!list) {
    // 되물은 뒤 다시 찾을 때는 앞 단계를 끝난 줄로 둔다. 기다리는 동안 결과가 올 자리를 표 모양으로 잡아 둔다.
    paint(`${aiHead("AI가 찾고 있어요")}<ol class="steps">${talk.steps.slice(0, -1).map((s) => `<li class="done old"><i></i><span>${esc(past(s))}</span></li>`).join("")}</ol>
      <div class="tk skel" aria-hidden="true"><p class="stub"></p><div class="tb"><i></i><i></i><i></i></div></div>
      <p class="sub" id="talk-slow" hidden>조금 더 걸리고 있어요.</p>
      <p class="sub">나이, 인원, 이용 규정은 AI가 아니라 코드가 검사해요. 틀린 추천을 막기 위해서예요.</p>`);
    list = $("talk-out").querySelector(".steps");
    clearTimeout(slowT);
    slowT = setTimeout(() => { if ($("talk-slow")) $("talk-slow").hidden = false; }, 8000);
  }
  // 끝난 줄은 "~하는 중"을 지운다. 체크 표시와 말이 어긋나지 않게.
  if (list.lastElementChild) { list.lastElementChild.className = "done"; const s = list.lastElementChild.querySelector("span"); s.textContent = past(s.textContent); }
  list.insertAdjacentHTML("beforeend", `<li class="now new"><i></i><span>${esc(text)}</span></li>`);
};
const drawTalk = (html) => {
  const out = $("talk-out");
  clearTimeout(slowT);
  // 뼈대가 있던 높이를 잠깐 지켜 아래가 튀지 않게 한다.
  out.style.minHeight = html ? `${out.offsetHeight}px` : "";
  setTimeout(() => { out.style.minHeight = ""; }, 400);
  paint(html);
  [...out.querySelectorAll(":scope > :not(.plans), :scope > .plans > li")].slice(0, 5).forEach((el, i) => { el.classList.add("in"); el.style.setProperty("--i", i); });
  countUp(out);
  if (html) ($("talk-said").hidden ? out : $("talk-said")).scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
};
// AI가 쓴 이유에 숫자나 자리 이야기가 있으면 코드가 확인한 값이 아니므로 빼고 보여 준다.
const safeWhy = (why) => (why && why.length <= 80 && !/\d|자리|마감|무료|예약/.test(why) ? why : "");
function understood() {
  const c = talk.cond;
  if (!c) return "";
  const time = { any: "언제든", am: "오전", pm: "오후" }[c.family.time];
  return `<p class="sub">이렇게 이해했어요: ${esc([c.dates.map(short).join(", "), names(c.family.kids), `어른 ${c.family.people - c.family.kids.length}명${c.guessed ? "(말하지 않아 한 명으로 봤어요)" : ""}`, time].join(" · "))}. 다르면 다시 적어 주세요.</p>`;
}
const seenAt = (list) => { const t = list.flatMap((c) => (c.split ? c.split.parts.map((p) => p.slot) : [c.slot || c.program])).map((x) => x.checked).sort()[0]; return t ? `<p class="sub">${esc(`${short(t.slice(0, 10))} ${t.slice(11)}`)} 이후에 확인한 자리예요. 그사이 찰 수 있고 예약이 보장되지는 않아요.</p>` : ""; };
// 가장 먼저 확인할 것 하나를 배지로
const care = (x) => { const list = checks(x).filter((c) => c.state !== "ok"); return list.length ? `<b class="tag wait">${esc(`${FIT[list[0].state]} · ${list[0].text}${list.length > 1 ? ` 외 ${list.length - 1}개` : ""}`)}</b>` : ""; };
// 첫 추천은 표로 크게, 나머지는 한 줄로 보여 준다.
const found = (c, why = "", first = false) => withFamily(c.family, () => {
  const reason = safeWhy(why) ? esc(why) : "";
  if (c.split) return `<li class="split"><p><b>${esc(short(c.date))}</b> 나눠서 가기. ${esc(splitNote(c.split))}</p>${reason && `<span class="why ai">${reason}</span>`}<ul>${splitRows(c.split)}</ul></li>`;
  const x = c.program || c.slot, [title, site] = c.program ? [x.title, x.library] : course(x.name);
  if (first) return `<li class="ans"><div class="tk"><p class="stub">${seats(x.remaining)}</p><div class="tb"><span class="tag now">지금 신청 가능</span><h3>${esc(title)}</h3><p class="meta">${esc([site, x.fee].filter(Boolean).join(" · "))}</p><p class="meta">${esc(c.program ? short(c.date) : `${short(c.date)} ${x.start}~${x.end}`)}</p></div></div>
    ${reason || care(x) ? `<p class="why ${reason ? "ai" : "bare"}">${reason} ${care(x)}</p>` : ""}
    <div class="acts"><a class="go" href="${link(x.url)}" target="_blank" rel="noopener">${c.slot ? `${esc(x.start)} ` : ""}신청하러 가기</a>${c.slot ? '<button type="button" class="share" data-share>공유</button>' : ""}</div>
    <p class="sub note">${c.slot ? "공식 누리집에서 날짜와 시간을 다시 골라 주세요." : "신청은 공식 누리집에서 해 주세요."} <span role="status"></span></p></li>`;
  return row(x.remaining, "자리", c.program ? x.title : x.name, c.program ? `${short(c.date)} · ${x.library}` : `${short(c.date)} ${x.start}~${x.end} · ${x.fee}`, x.url, "신청", (reason && `<span class="why ai">${reason}</span>`) + verdict(x));
});
// 가고 싶다고 한 곳이 막혔으면 그곳을 먼저 보여 준다. 같은 날 그 시설의 마감 자리가 목록에 있으면 바로 알림을 켤 수 있다.
function wantedCard() {
  const w = talk.wanted;
  if (!w?.why) return "";
  const i = fullItems().find((x) => x.src?.venue && w.venues.includes(x.src.venue) && w.dates.includes(x.date));
  return `<div class="want" id="talk-want"><div class="head"><div><b class="tag">${esc(w.why)}</b><h3>${esc(PLACES[w.place][0])}</h3><p class="meta">${esc(`${w.dates.map(short).join(", ")} · 가고 싶던 곳`)}</p></div>${i ? bell(i) : ""}</div></div>`;
}
// 가고 싶다고 한 곳이 막혀 다른 곳을 보여 줄 때, 그곳의 다른 날도 함께 보여 고르게 한다.
function wantedToo() {
  const w = talk.wanted;
  if (!w?.why) return "";
  return withFamily(w.family, () => {
    const list = relaxPlans(w.dates[0], w.venues).slice(0, 2);
    return `<p class="sub">${esc(`${w.dates.map(short).join(", ")} ${PLACES[w.place][0]}: ${w.why}`)}${list.length ? ". 꼭 이곳이면 다른 날에 자리가 있어요." : ""}</p>${list.length ? `<ul class="plans">${list.map(relaxRow).join("")}</ul>` : ""}`;
  });
}
function showNone() {
  const v = data.venues[venuesOf(talk.wanted?.place)[0]];
  drawTalk(`${aiHead("조건에 맞는 곳을 찾지 못했어요")}${understood()}${wantedCard()}${talk.cond ? "" : '<p class="sub">가고 싶은 날과 아이 나이를 함께 적어 주세요.</p>'}${v ? `<a class="go ghost" href="${link(v.url)}" target="_blank" rel="noopener">공식 예약 페이지 보기</a>` : ""}<button type="button" class="go ghost" data-direct>지금 갈 수 있는 곳에서 직접 고르기</button>`);
}

// 끝내는 도구. 화면에 냈으면 null, 다시 해야 하면 AI에 돌려줄 말.
async function finish(name, a) {
  if (name === "ask_parent") {
    if (talk.asked) return { error: "이미 한 번 물었음. 아는 것만으로 찾거나 answer로 끝낼 것" };
    talk.asked = true;
    talk.waiting = true;
    drawTalk(`${aiHead("AI가 하나만 여쭤볼게요")}<p class="ask-q">${esc(a.question)}</p><div class="picks">${(a.choices || []).slice(0, 5).map((c) => `<button type="button" data-say="${esc(c)}">${esc(c)}</button>`).join("")}</div><p class="sub">누르거나 위 입력칸에 직접 적어 주세요.</p>`);
    $("talk-text").value = "";
    return null;
  }
  const picks = name === "suggest_change" ? [{ id: a.id }] : (a.picks || []).slice(0, MAX_PICKS);
  if (picks.some((p) => !talk.seen.has(p.id))) return { error: "find_seats가 준 번호만 쓸 수 있음" };
  if (name === "answer" && picks.some((p) => talk.seen.get(p.id).change)) return { error: "조건을 바꾼 것은 answer가 아니라 suggest_change로 부모에게 먼저 물을 것" };
  if (name === "suggest_change" && !talk.seen.get(a.id).change) return { error: "how가 change인 결과의 번호만 쓸 수 있음" };
  const why = new Map(picks.map((p) => [talk.seen.get(p.id), p.why])), list = picks.length ? await recheck(picks.map((p) => p.id)) : [];
  if (picks.length && !list.length && talk.finds < MAX_FIND) return { error: "그사이 자리가 참. 다른 것을 찾을 것" };
  if (!list.length) showNone();
  else if (name === "suggest_change") {
    const [c] = list;
    talk.offer = c;
    drawTalk(`${aiHead(`${esc(c.change)} 자리가 있어요`)}${understood()}<p class="ask-q">${esc(`${short(c.date)} ${c.slot.start} ${c.slot.name}`)}</p><div class="picks"><button type="button" data-offer="yes">좋아요</button><button type="button" data-offer="no">다른 건 싫어요</button></div>`);
  } else {
    const whyOf = (c) => [...why].find(([k]) => k.date === c.date && (k.slot?.venue === c.slot?.venue) && k.program?.id === c.program?.id)?.[1];
    talk.first = list[0];
    drawTalk(`${understood()}${wantedCard()}${aiHead(talk.wanted?.why ? "AI가 대신 찾은 곳" : `AI가 찾은 곳 ${list.length}곳`)}<ul class="plans">${list.map((c, i) => found(c, whyOf(c), !i)).join("")}</ul>${wantedToo()}${seenAt(list)}`);
  }
  return null;
}

async function callAI() {
  const res = await fetch(ASK, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ contents: talk.contents }), signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(res.status);
  return (await res.json()).content;
}
async function run() {
  const mine = talk;
  $("talk-go").disabled = true;
  try {
    for (; mine.calls < MAX_CALLS; mine.calls++) {
      const content = await callAI();
      if (talk !== mine) return;
      const calls = (content.parts || []).filter((p) => p.functionCall).map((p) => p.functionCall);
      if (!calls.length) break;
      mine.contents.push(content);
      const looked = calls.some((c) => c.name === "find_seats"), answers = [];
      let done = false;
      for (const c of calls) {
        const out = done ? { error: "이미 끝남" } : c.name === "find_seats" ? findSeats(c.args || {}) : looked ? { error: "찾은 결과를 보고 다시 부를 것" } : await finish(c.name, c.args || {});
        if (talk !== mine) return;
        if (out === null) done = true;
        answers.push({ functionResponse: { ...(c.id && { id: c.id }), name: c.name, response: out || { shown: true } } });
      }
      mine.contents.push({ role: "user", parts: answers });
      if (done) return;
    }
    showNone();
  } catch {
    if (talk === mine) drawTalk(`${aiHead("지금은 AI 찾기를 쓸 수 없어요")}<p class="sub">아래 '지금 갈 수 있는 곳'에서 바로 고를 수 있어요.</p><button type="button" class="go ghost" data-direct>지금 갈 수 있는 곳 보기</button>`);
  } finally {
    if (talk === mine) $("talk-go").disabled = false;
  }
}
// 전화번호와 이메일은 보내기 전에 지운다.
const clean = (text) => text.replace(/[\w.+-]+@[\w.-]+/g, "").replace(/\d{2,3}[-\s.]?\d{3,4}[-\s.]?\d{4}/g, "").trim().slice(0, 200);
function askFor(raw) {
  const text = clean(raw);
  if (!text || !data || $("talk-go").disabled) return;
  if (talk?.waiting) {
    talk.waiting = false;
    talk.days = null;
    talk.contents.at(-1).parts.push({ text: `부모의 답: ${text}` });
  } else {
    talk = { text, contents: [{ role: "user", parts: [{ text: `부모의 말: ${text}\n(저장해 둔 아이 정보: ${example ? "없음" : "있음"})` }] }], seen: new Map(), steps: [], finds: 0, calls: 0, asked: false };
  }
  step("말을 이해하는 중");
  run();
}
// 보낸 말은 말풍선으로 올리고 카드를 접는다. 입력칸은 다시 말하기로 남긴다.
const grow = () => { const b = $("talk-text"); b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 92)}px`; };
function sayIt(raw) {
  const text = clean(raw), said = $("talk-said");
  if (!text || !data || $("talk-go").disabled) return;
  said.hidden = true;
  said.textContent = text;
  void said.offsetWidth;
  said.hidden = false;
  sawNote();
  $("hero").classList.add("mini");
  $("talk-home").hidden = false;
  $("talk-text").value = "";
  $("talk-text").placeholder = "다시 말하기";
  grow();
  setTalking(true);
  askFor(raw);
}
$("talk-form").onsubmit = (e) => { e.preventDefault(); sayIt($("talk-text").value); };
$("talk-text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("talk-form").requestSubmit(); } };
$("talk-text").addEventListener("input", grow);
// 예문 칩은 완성된 문장이라 누르면 바로 찾는다.
$("talk-quick").onclick = (e) => { const text = e.target.closest("[data-ask]")?.dataset.ask; if (text) sayIt(text); };
// 처음으로. 찾던 것을 그만두고 원래 홈으로 돌아간다.
$("talk-home").onclick = () => {
  talk = null;
  clearTimeout(slowT);
  paint("");
  $("talk-out").style.minHeight = "";
  $("talk-said").hidden = true;
  $("hero").classList.remove("mini");
  $("talk-home").hidden = true;
  $("talk-go").disabled = false;
  $("talk-text").placeholder = "토요일에 갈 곳 있어?";
  setTalking(false);
  scrollTo(0, 0);
  $("talk-text").focus({ preventScroll: true });
};
$("talk-out").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { say: text, offer } = b.dataset;
  if (text) sayIt(text);
  if (offer === "yes") { const c = still(talk.offer); if (c) { talk.first = c; drawTalk(`${aiHead(`${esc(c.change)} 갈 수 있어요`)}<ul class="plans">${found(c, "", true)}</ul>${seenAt([c])}`); } else showNone(); }
  if (offer === "no") showNone();
  if (b.dataset.share !== undefined && talk?.first?.slot) share(talk.first.slot, b);
  if (b.dataset.direct !== undefined) openDirect();
  if (b.dataset.watch) {
    watchClick(e);
    // 알림 버튼을 켠 모습으로 다시 그리고 초점을 돌려준다.
    $("talk-want").outerHTML = wantedCard();
    const again = $("talk-want").querySelector("[data-watch]");
    again?.focus({ preventScroll: true });
    if (again?.getAttribute("aria-pressed") === "true") again.classList.add("rang");
  }
};
