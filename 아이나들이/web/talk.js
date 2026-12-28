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

const step = (text) => { talk.steps.push(text); drawTalk(`<ol class="steps">${talk.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`); };
const drawTalk = (html) => { $("talk-out").innerHTML = html; };
// AI가 쓴 이유에 숫자나 자리 이야기가 있으면 코드가 확인한 값이 아니므로 빼고 보여 준다.
const safeWhy = (why) => (why && why.length <= 80 && !/\d|자리|마감|무료|예약/.test(why) ? why : "");
function understood() {
  const c = talk.cond;
  if (!c) return "";
  const time = { any: "언제든", am: "오전", pm: "오후" }[c.family.time];
  return `<p class="sub">이렇게 이해했어요: ${esc([c.dates.map(short).join(", "), names(c.family.kids), `어른 ${c.family.people - c.family.kids.length}명${c.guessed ? "(말하지 않아 한 명으로 봤어요)" : ""}`, time].join(" · "))}. 다르면 다시 적어 주세요.</p>`;
}
const seenAt = (list) => { const t = list.flatMap((c) => (c.split ? c.split.parts.map((p) => p.slot) : [c.slot || c.program])).map((x) => x.checked).sort()[0]; return t ? `<p class="sub">${esc(`${short(t.slice(0, 10))} ${t.slice(11)}`)} 이후에 확인한 자리예요. 그사이 찰 수 있고 예약이 보장되지는 않아요.</p>` : ""; };
const found = (c, why = "") => withFamily(c.family, () => {
  const reason = safeWhy(why) ? `<span class="why">${esc(why)}</span>` : "";
  if (c.split) return `<li class="split"><p><b>${esc(short(c.date))}</b> 나눠서 가기. ${esc(splitNote(c.split))}</p>${reason}<ul>${splitRows(c.split)}</ul></li>`;
  if (c.program) return row(c.program.remaining, "자리", c.program.title, `${short(c.date)} · ${c.program.library}`, c.program.url, "신청", reason + verdict(c.program));
  return row(c.slot.remaining, "자리", c.slot.name, `${short(c.date)} ${c.slot.start}~${c.slot.end} · ${c.slot.fee}`, c.slot.url, "신청", reason + verdict(c.slot));
});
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
  const w = talk.wanted;
  drawTalk(`<h3>조건에 맞는 곳을 찾지 못했어요</h3>${w?.why ? `<p>${esc(`${w.dates.map(short).join(", ")} ${PLACES[w.place][0]}: ${w.why}`)}</p>` : ""}${understood()}${talk.cond ? "" : '<p class="sub">가고 싶은 날과 아이 나이를 함께 적어 주세요.</p>'}${v ? `<a class="go" href="${link(v.url)}" target="_blank" rel="noopener">공식 예약 페이지 보기</a>` : ""}`);
}

// 끝내는 도구. 화면에 냈으면 null, 다시 해야 하면 AI에 돌려줄 말.
async function finish(name, a) {
  if (name === "ask_parent") {
    if (talk.asked) return { error: "이미 한 번 물었음. 아는 것만으로 찾거나 answer로 끝낼 것" };
    talk.asked = true;
    talk.waiting = true;
    drawTalk(`<h3>${esc(a.question)}</h3><div class="picks">${(a.choices || []).slice(0, 5).map((c) => `<button type="button" data-say="${esc(c)}">${esc(c)}</button>`).join("")}</div><p class="sub">누르거나 위에 직접 적어 주세요.</p>`);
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
    drawTalk(`<h3>${esc(c.change)} 자리가 있어요</h3>${understood()}<p>${esc(`${short(c.date)} ${c.slot.start} ${c.slot.name}`)}</p><div class="picks"><button type="button" data-offer="yes">좋아요</button><button type="button" data-offer="no">다른 건 싫어요</button></div>`);
  } else {
    const whyOf = (c) => [...why].find(([k]) => k.date === c.date && (k.slot?.venue === c.slot?.venue) && k.program?.id === c.program?.id)?.[1];
    drawTalk(`<h3>${list.length}곳을 찾았어요</h3>${understood()}<ul class="plans">${list.map((c) => found(c, whyOf(c))).join("")}</ul>${wantedToo()}${seenAt(list)}`);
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
    if (talk === mine) drawTalk('<h3>지금은 말로 찾기를 쓸 수 없어요</h3><p class="sub">잠시 뒤에 다시 해 보거나, 아래에서 날짜와 아이를 직접 골라 주세요.</p>');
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
$("talk-form").onsubmit = (e) => { e.preventDefault(); askFor($("talk-text").value); };
$("talk-text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("talk-form").requestSubmit(); } };
$("talk-quick").onclick = (e) => {
  if (!e.target.dataset.add) return;
  const box = $("talk-text");
  box.value = `${box.value.trim()} ${e.target.dataset.add}`.trim();
  box.focus();
};
$("talk-out").onclick = (e) => {
  const { say: text, offer } = e.target.dataset;
  if (text) askFor(text);
  if (offer === "yes") { const c = still(talk.offer); if (c) drawTalk(`<h3>${esc(c.change)} 갈 수 있어요</h3><ul class="plans">${found(c)}</ul>${seenAt([c])}`); else showNone(); }
  if (offer === "no") showNone();
};
