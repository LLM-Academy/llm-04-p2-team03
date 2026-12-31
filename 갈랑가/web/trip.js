// 내 나들이. "여기로 정하기"를 누르면 나들이 카드가 생기고, 다녀올 때까지 챙길 것과 달라진 것을 먼저 알린다.
// 부모가 자유롭게 적으면 카드가 바로 바뀐다. 버튼은 부모가 정해야 할 때만 나온다.
// 자리, 휴관, 날씨, 규정은 코드가 확인한다. AI는 부모가 적은 말에 어떤 상황이 들어 있는지만 읽는다. 바꾸는 것은 부모가 정하고, 찾기는 talk.js가 다시 한다.
// 정한 나들이와 적은 말은 이 기기에만 둔다. AI에는 장소, 날짜, 시각과 부모가 적은 말만 보낸다.
const TRIP = "gwangju-kids-trip", PAST = "gwangju-kids-past", KEEP_MSGS = 60;
let trip = null, tripBusy = false, trial = null;  // trial: 바뀐 조건으로 다시 찾을 때 잠깐 쓰는 가족
try { const t = JSON.parse(localStorage.getItem(TRIP)); if (t?.key && t.date && Array.isArray(t.msgs) && t.family?.kids) trip = t; } catch { /* 저장소를 못 쓰면 이번 화면에서만 */ }
const saveTrip = () => { if (trip) trip.msgs = trip.msgs.slice(-KEEP_MSGS); try { if (trip) localStorage.setItem(TRIP, JSON.stringify(trip)); else localStorage.removeItem(TRIP); } catch { /* 저장 없이 계속 */ } };
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayAfter = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoOf(d); };
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const roomOpen = () => !stack.length && document.body.dataset.tab === "trip";

// 첫째, 둘째는 정할 때의 태어난 해로 붙여 둔다. 나중에 한 명이 빠져도 부르는 말이 바뀌지 않는다. 같은 해에 태어난 아이가 있으면 순서를 모르는 것으로 둔다.
const ORDER = ["첫째", "둘째", "셋째", "넷째", "다섯째"];
const ranked = (kids) => kids.map((k) => (k.call ? k : { ...k, call: kids.length === 1 ? "아이" : kids.filter((o) => o.year === k.year).length > 1 ? "" : ORDER[kids.filter((o) => o.year < k.year).length] || "" }));
// 자세히 보는 화면에 있는 것을 나들이로 바꾼다. 날짜를 모르거나 규정에 안 맞는 것, 나눠 가는 것은 정할 수 없다.
function tripOf(it) {
  const p = it.program, date = it.slot?.date || it.split?.date || it.date || p?.start, { after, not, dry, on, at, ...mine } = it.family || family;
  if (it.bad || !date || date < dayAfter(0)) return null;
  const f = { ...mine, kids: ranked(mine.kids) }, base = { date, family: f, full: f, booked: false, sent: {}, msgs: [], site: "", start: "", end: "", hours: "", phone: "", notes: [], booking: true };
  if (it.slot) { const s = it.slot, [name, site] = course(s.name);
    return { ...base, kind: "slot", key: slotKey(s), venue: s.venue, name, site, start: s.start, end: s.end, place: s.place, url: s.url, phone: s.phone, notes: s.notes || [] }; }
  // 나눠 가기는 두 자리를 함께 챙긴다.
  if (it.split) { const list = it.split.parts.map(({ slot: s, family: own }) => { const [name, site] = course(s.name); return { venue: s.venue, name, site, start: s.start, end: s.end, url: s.url, place: s.place, family: own, who: own.kids.map((k) => { const i = mine.kids.indexOf(k); return kidLabel(f.kids[i] || k, Math.max(i, 0)); }), notes: s.notes || [] }; });
    return { ...base, kind: "split", key: `split|${date}|${list.map((x) => `${x.venue}${x.start}`).join("|")}`, name: "나눠 가기", parts: list, start: list[0].start, end: list.map((x) => x.end).sort().at(-1), place: [...new Set(list.map((x) => x.place))].join(", "), url: list[0].url, notes: [...new Set(list.flatMap((x) => x.notes))] }; }
  if (p) return { ...base, kind: "program", key: `program|${p.id}`, name: p.title, site: p.library, hours: p.when || "", place: p.library, url: p.url, first: p.start, ai: !!p.ai, notes: [p.guardian, p.end > p.start && `${short(p.end)}까지 이어지는 프로그램`].filter(Boolean) };
  if (it.visit) { const v = it.visit, kind = v.kind || "spot", one = kind === "show" && /^\d\d:\d\d$/.test(v.hours || "");
    return { ...base, kind, key: `visit|${v.name}|${date}`, name: v.name, start: one ? v.hours : "", hours: one ? "" : v.hours || "", place: v.gu || "", url: v.url || it.other?.url || "", phone: kind === "cafe" ? "" : v.phone || "", notes: [v.tip, v.target && `대상 ${v.target}`].filter(Boolean), booking: v.how === "예매" }; }
  return null;
}
const going = () => !!trip && !trip.over && trip.date >= dayAfter(0);  // 다녀온 나들이는 바꾸는 것이 아니다
const decideButton = (it) => { const t = tripOf(it); return !t ? "" : going() && trip.key === t.key ? '<button type="button" class="go ghost" data-decide>내 나들이 열기</button>' : `<button type="button" class="go ghost" data-decide>${going() ? "내 나들이를 여기로 바꾸기" : "여기로 정하기"}</button>`; };

// 준비물, 주차, 실내인지는 손으로 모은 자료(prepare.json)에서만 말한다. 없으면 모른다고 한다.
const prepOf = (t) => (t.parts ? joinPrep(t.parts) : prepOne(t));
// 나눠 가는 두 곳이 다르면 어느 곳의 안내인지 함께 적는다.
function joinPrep(parts) {
  const list = parts.map((x) => ({ ...prepOne(x), at: shortSite(x.site) || x.name })), many = new Set(list.map((p) => p.at)).size > 1, say = (p, text) => (many ? `${p.at} ${text || "안내에서 찾지 못함"}` : text);
  return { ...list[0], bring: many ? list.map((p) => say(p, p.bring?.join(", "))) : [...new Set(list.flatMap((p) => p.bring || []))], parking: many ? list.map((p) => say(p, p.parking)).join(" / ") : list[0].parking, where: list.every((p) => p.where === list[0].where) ? list[0].where : "둘 다" };
}
const prepOne = (t) => { const all = data.prepare?.places || {}, k = Object.keys(all).find((x) => (t.venue ? t.venue === x || t.venue.startsWith(`${x}_`) : t.name.startsWith(x))); return { ...all[k], ...(t.venue && all[t.venue]) }; };
// 받침에 따라 달라지는 말끝. 한글로 끝나지 않으면 받침이 없는 것으로 본다.
const josa = (word, yes, no) => { const c = word.replace(/[^가-힣]+$/, "").charCodeAt(word.replace(/[^가-힣]+$/, "").length - 1); return word + (c >= 0xac00 && (c - 0xac00) % 28 ? yes : no); };
const toward = (word) => { const c = word.replace(/[^가-힣]+$/, "").slice(-1).charCodeAt(0); return word + ([0, 8].includes((c - 0xac00) % 28) || !(c >= 0xac00) ? "로" : "으로"); };  // 받침이 없거나 ㄹ이면 "로"
const whenOf = (t) => [short(t.date), t.start].filter(Boolean).join(" ");
function skyOf(t) {
  const w = data.weather?.days?.[t.date];
  return w ? { wet: w.pop >= 60 || !!w.sky, text: `${w.sky ? `${w.sky} 소식이 있어요. ` : ""}비 올 확률은 ${w.pop}%${w.low !== null && w.high !== null ? `, 기온은 ${w.low}도에서 ${w.high}도` : ""}예요. (기상청)` } : null;
}
const bringOf = (t) => prepOf(t).bring?.join(t.parts ? " / " : ", ") || "";
const bringLine = (t) => (bringOf(t) ? `준비물은 ${josa(bringOf(t), "이에요", "예요")}.` : "");
// 챙길 것 한 줄. "나머진 다 됐어요"는 신청, 준비물, 주차, 날씨, 규정을 모두 확인했고 챙길 것이 두 가지까지일 때만 말한다. 하나라도 못 봤으면 그것을 말한다.
function packLine(t) {
  if (t.parts) return bringLine(t);
  const p = prepOf(t), sky = skyOf(t), x = t.venue && data.venues[t.venue], bring = (p.bring || []).map((b) => b.replace(/\(.*?\)/g, "")), list = [...(sky?.wet ? ["우산"] : []), ...bring];
  if (!list.length) return "";
  if (list.length > 2) return `챙길 건 ${josa(list.join(", "), "이에요", "예요")}.`;
  const say = list.length > 1 ? `${josa(list[0], "이랑", "랑")} ${list[1]}` : list[0], doubt = x ? withFamily(t.family, () => checks(x).filter((c) => c.state !== "ok").map((c) => c.brief || c.text)) : null, sure = doubt?.length === 0;
  if (bring.length && p.parking && sky && sure && (t.booked || !t.booking)) return `${say}만 챙겨요, 나머진 다 됐어요.`;
  return `${say} 챙겨요.${!bring.length ? " 준비물은 저도 확인 못 했어요." : !p.parking ? " 주차만 확인해요." : !sky ? " 날씨는 아직 못 봤어요." : doubt?.length ? ` ${doubt[0].replace(/[.?]$/, "")}만 확인해요.` : ""}`;
}
const prepLinks = (t) => { const p = prepOf(t); return [[p.bring_url && p.bring?.length && "준비물 안내", p.bring_url], [p.parking && "주차 안내", p.parking_url], [t.url && "공식 안내", t.url]].filter(([a, b], i, all) => a && b && all.findIndex((x) => x[1] === b) === i); };

// 말을 하나 더한다. acts는 화면에 내지 않는다. 물어본 말에 부모가 "응", "아니"처럼 짧게 답했을 때 무엇을 할지 적어 둔 것이다.
function tell2(lines, { who = "us", acts = [], links = [], kind = "", spots = [] } = {}) {
  if (acts.length) for (const m of trip.msgs) if (m.kind === kind) m.acts = [];
  trip.msgs.push({ who, lines: [lines].flat().filter(Boolean), acts, links, kind, spots, at: Date.now(), turn: trip.turn || 0 });
  if (who === "us" && !roomOpen()) trip.unread = (trip.unread || 0) + 1;
}
const newTurn = () => { trip.turn = (trip.turn || 0) + 1; trip.fresh = []; };  // 부모가 새로 말하거나 고르면 앞의 답은 지난 기록으로 간다
const mine = (text) => { newTurn(); tell2(text, { who: "me" }); };
const settle = (kind) => { for (const m of trip.msgs) if (m.kind === kind) m.acts = []; };
const CHANGE = [["다른 곳 찾아 주세요", "change"], ["그대로 갈게요", "keep"]];

const applyLinks = (t) => (t.parts || [t]).filter((x) => x.url).map((x) => [t.parts ? `${x.start} 신청하러 가기` : t.kind === "show" ? "예매하러 가기" : "신청하러 가기", x.url]);

function decide(it) {
  const t = tripOf(it), old = going() ? trip : null;
  if (!t) return;
  if (trip?.key !== t.key || !old) {
    trip = old ? { ...t, turn: old.turn, msgs: old.msgs.map((m) => ({ ...m, acts: [] })) } : t;
    // 말로 찾아 정했으면 처음에 물어본 말을 함께 둔다. 둘러보기에서 정했으면 없다.
    trip.ask = talk ? firstOf(talk) : "";
    if (applied[t.key]?.state === "done") trip.booked = true;
    newTurn();
    tell2([`${toward(t.name)} ${old ? "바꿨어요" : "정했어요"}! 전날 저녁이랑 당일 아침에 또 챙길게요.`, trip.booking && !trip.booked && "이제 신청부터 챙겨요. 마치면 \"예약했어\"라고 적어 줘요.", (!trip.booking || trip.booked || t.date <= dayAfter(1)) && packLine(trip), "앱을 닫으면 알림을 못 보내요. 다시 열면 여기에 있어요."], { links: trip.booking && !trip.booked ? applyLinks(trip) : [] });
    if (old?.booked) tell2(`먼저 예약한 ${whenOf(old)} ${josa(old.name, "은", "는")} 공식 누리집에서 직접 취소해야 해요.`, { links: old.url ? [["먼저 예약한 곳", old.url]] : [] });
    mark("정함", `${whenOf(trip)} ${trip.name}`);
    trip.peers = peersOf(trip).length;
    // 이미 전날 저녁이나 당일이면 방금 챙겨 드린 것을 또 보내지 않는다.
    if (t.date <= dayAfter(1) && new Date().getHours() >= 18) trip.sent.eve = true;
    if (t.date === dayAfter(0)) trip.sent.eve = trip.sent.morning = true;
    saveTrip();
    askNotice();
  }
  leave(() => { care(true); showHome(); goTab("trip"); });
}

// 지켜보기. 새 자료를 받을 때와 1분마다 본다. 같은 일은 한 번만 말한다.
// 정한 일정이 자료에서 달라졌는지 본다. 종류마다 볼 수 있는 것이 다르다. 남은 자리를 모르는 것(공연, 전시, 키즈카페)은 사라짐, 시간, 휴무만 본다.
const listOfKind = { program: () => data.programs, show: () => data.shows, exhibit: () => data.exhibitions, spot: () => data.spots || [], cafe: () => data.cafes, event: () => data.events };
const sameOne = (t, x) => (t.kind === "program" ? `program|${x.id}` === t.key : (x.title || x.name) === t.name);
// 같은 곳에서 온 다른 자료. 이것까지 크게 줄었으면 취소가 아니라 읽지 못한 것이므로 사라졌다고 말하지 않는다.
const peersOf = (t) => { const all = data && listOfKind[t.kind]?.() || []; return t.kind === "program" ? all.filter((x) => x.library === t.site && !sameOne(t, x)) : all.filter((x) => !sameOne(t, x)); };
function changed(t, once) {
  const official = t.url ? [["공식 안내", t.url]] : [], apply2 = t.url ? [["신청하러 가기", t.url]] : [], ask = (links = official) => ({ kind: "ask", acts: CHANGE, links });
  const FULL = { kind: "ask", acts: CHANGE };
  // 자리. 예약했다고 한 뒤에는 마감돼도 괜찮으므로 말하지 않는다.
  const seatsLeft = (id, label, left, enough) => {
    if (t.booked) return;
    if (!enough) once(`full${id}`, () => tell2(`${label} 자리가 ${left ? `${left}개만 남았어요. 우리 가족에겐 모자라요.` : "벌써 다 찼네요."} 이미 예약했으면 알려 줘요. 아니면 우리 다른 곳도 볼까요?`, FULL));
    else if (t.sent[`full${id}`]) { t.sent[`full${id}`] = false; settle("ask"); tell2(`${label}에 다시 ${left}자리가 났어요!`, { links: apply2 }); }
  };
  if (data.days.includes(t.date)) for (const [i, s] of (t.parts || (t.venue ? [t] : [])).entries()) {
    const rows = [...data.slots, ...data.full].filter((x) => x.venue === s.venue), cur = rows.find((x) => x.date === t.date && x.start === s.start), id = i || "", label = `${short(t.date)} ${s.start}${t.parts ? ` ${s.name}` : ""}`;
    if (cur) { t.seen = true; seatsLeft(id, label, cur.remaining, withFamily(s.family, () => cur.remaining >= need(cur))); }
    else if (t.seen && rows.length && !rows.some((x) => x.date === t.date && !x.start)) once(`gone${id}`, () => tell2(`${label} 회차가 예약 화면에 안 보여요. 쉬는 날로 바뀌었는지 같이 확인해요. 우리 다른 곳도 볼까요?`, ask(s.url ? [["공식 예약 화면", s.url]] : [])));
  }
  const list = listOfKind[t.kind]?.();
  if (!list) return;
  const x = list.find((o) => sameOne(t, o)), named = josa(t.name, "이", "가");
  if (!x) {
    // AI가 찾은 프로그램은 찾을 때마다 목록이 달라져, 사라져도 취소로 보지 않는다.
    if (t.peers && !t.ai && peersOf(t).length >= t.peers / 2 && data.days.includes(t.date)) once("gone", () => tell2(`${named} 목록에 안 보여요. 끝났거나 취소됐는지 같이 확인해요. 우리 다른 곳도 볼까요?`, ask()));
    return;
  }
  const shut = x.closed?.[t.date];
  if (shut) once("shut", () => tell2(`${dayTitle(t.date)}은 ${named} 쉬는 날이에요. (${shut}) 우리 다른 곳도 볼까요?`, ask()));
  if (t.kind === "program") {
    if (t.first && x.start && x.start !== t.first) { const was = t.first; t.first = x.start; tell2(`${t.name}의 날짜가 ${short(was)}에서 ${short(x.start)}로 바뀌었어요. 공식 안내를 같이 확인해요. 우리 다른 곳도 볼까요?`, ask()); }
    const n = withFamily(t.family, () => who(x).length) || 1;
    if (x.status === "접수예정") t.waiting = true;
    else if (t.waiting && x.status === "접수중") { t.waiting = false; tell2(`${t.name} 신청이 시작됐어요!`, { links: apply2 }); }
    if (x.status === "대기자접수" || /마감/.test(x.status)) seatsLeft("", t.name, 0, false);
    else if (x.status === "접수중" && typeof x.remaining === "number") seatsLeft("", t.name, x.remaining, x.remaining >= n);
  }
  if (t.kind === "show" && data.days.includes(t.date)) {
    if (!x.days.includes(t.date)) once("gone", () => tell2(`${dayTitle(t.date)}에는 ${t.name} 공연이 안 보여요. 날짜가 바뀌었는지 같이 확인해요. 우리 다른 곳도 볼까요?`, ask()));
    else if ((t.start || t.hours) !== x.times) { const one = /^\d\d:\d\d$/.test(x.times); t.start = one ? x.times : ""; t.hours = one ? "" : x.times; tell2(`${t.name} 공연 시각이 ${x.times}으로 바뀌었어요. 예매한 회차를 같이 확인해요.`, { links: official }); }
  }
  if (["exhibit", "event"].includes(t.kind) && (t.date < x.start || t.date > x.end)) once("gone", () => tell2(`${t.name} 기간이 ${short(x.start)}부터 ${short(x.end)}까지로 바뀌었어요. 이날은 안 해요. 우리 다른 곳도 볼까요?`, ask()));
  if (t.kind === "spot" && x.hours && t.hours && x.hours !== t.hours) { t.hours = x.hours; tell2(`${t.name} 여는 시간이 ${x.hours}로 바뀌었어요.`, { links: official }); }
}

function care(joined = false) {
  if (!trip || !data) return;
  const t = trip, count = t.msgs.length, turn = t.turn || 0, now = new Date(), today = dayAfter(0), minutes = now.getHours() * 60 + now.getMinutes();
  const once = (id, run) => { if (!t.sent[id]) { t.sent[id] = true; run(); } };
  if (t.date < dayAfter(-7)) { trip = null; saveTrip(); return; }
  const over = t.date < today || t.date === today && minutes >= (t.end ? toMinutes(t.end) + 120 : Math.max(19 * 60, t.start ? toMinutes(t.start) + 180 : 0));
  if (over) once("after", () => { for (const m of t.msgs) m.acts = []; tell2("잘 다녀왔어요? 어땠는지 한 줄로 적어 줘요. 이 말은 AI로 안 보내고 이 기기에만 남겨요.", { kind: "review", acts: [["", "review"]] }); });
  else {
    if (t.date === dayAfter(1) && now.getHours() >= 18) once("eve", () => tell2([`내일 ${t.start || t.hours || ""} ${josa(t.name, "이에요", "예요")}.`.replace("  ", " "), t.booking && !t.booked && "아직 신청 전이면 신청부터 챙겨요.", packLine(t), !(skyOf(t)?.wet && !t.sent.rain) && skyOf(t)?.text]));
    if (t.date === today && now.getHours() >= 6 && (!t.start || minutes < toMinutes(t.start))) once("morning", () => tell2([`오늘 ${t.start} ${t.name} 가는 날이에요!`.replace("  ", " "), packLine(t).replace(", 나머진 다 됐어요", ""), !(skyOf(t)?.wet && !t.sent.rain) && skyOf(t)?.text, "갑자기 쉴 수도 있어요. 출발 전에 공식 안내만 한 번 봐요."], { links: t.url ? [["공식 안내", t.url]] : [] }));
    changed(t, once);
    // 비나 눈. 실내면 알리기만 하고, 실외거나 모르면 묻는다.
    const sky = skyOf(t);
    if (sky?.wet) once("rain", () => { const a = REPLY.rain(); tell2([...a.lines, a.ask], a.ask ? { kind: "ask", acts: CHANGE } : {}); });
  }
  if (t.msgs.length > count) {
    if (!joined) { t.turn = turn + 1; t.fresh = []; for (const m of t.msgs.slice(count)) m.turn = t.turn; }
    const m = t.msgs.at(-1);
    notice("내 나들이", m.lines[0], "trip");
    if (roomOpen()) drawTrip();
  }
  saveTrip();
}
// 달라진 상황 하나하나의 답. 무엇을 말할지(lines), 부모가 정해야 하는지(ask), 카드의 어느 줄이 바뀌었는지(fresh)를 돌려준다. 사실은 모두 코드가 확인한 것만 말한다.
function late(minutes) {
  const t = trip;
  if (!t.start && ["show", "program", "event"].includes(t.kind)) return { lines: [t.hours ? `안내된 시각은 ${t.hours}예요. 늦게 들어가도 되는지는 저도 확인 못 했어요.` : "시작 시각은 저도 확인 못 했어요. 공식 안내에서 같이 봐요."], links: t.url ? [["공식 안내", t.url]] : [] };
  if (!t.start) return { lines: [`정해진 시작 시각이 없어 늦게 가도 돼요.${t.hours ? ` 여는 시간은 ${t.hours}예요.` : ""}`] };
  if (minutes <= 0) return { lines: [`${t.start} 시작이니까 안 늦어요.`] };
  const at = Math.min(toMinutes(t.start) + minutes, 23 * 60 + 59), rule = t.notes.find((n) => /시작.*(불가|안 오면)/.test(n)), limit = +(rule?.match(/(\d+)\s*분/)?.[1] || 0);
  t.arrive = clock(at);
  if (rule && minutes < limit) return { lines: [`${clock(at)}쯤 도착으로 바꿨어요. 안내에는 "${rule}"라고 되어 있어요. 그 전에는 도착해야 해요.`], fresh: ["when"] };
  t.want = { ...t.want, after: clock(at), same: true };
  return { lines: [`${clock(at)}쯤 도착으로 바꿨어요. ${rule ? `그런데 안내에는 "${rule}"라고 되어 있어요.` : "늦게 들어가도 되는지는 저도 확인 못 했어요."}`], ask: "우리 그 뒤 시간이나 다른 곳도 볼까요?", fresh: ["when"], links: t.phone ? [[`${t.phone} 전화`, `tel:${t.phone.replace(/~.*/, "")}`]] : [] };
}
// out: 못 가는 사람. 아이는 순서(숫자), 어른은 "adult"
const peopleOf = (f) => [...f.kids.map((k) => kidLabel(k, f.kids.indexOf(k))), f.people > f.kids.length && `어른 ${f.people - f.kids.length}명`].filter(Boolean).join(", ");
// plus: 새로 가는 사람. 어른은 부르는 말, 아이는 처음 정할 때 있던 아이만 다시 넣을 수 있다.
function fewer(out, plus = { adults: [], kids: [] }) {
  const t = trip, f = t.family, kids = [...f.kids.filter((_, n) => !out.includes(n)), ...plus.kids].sort((a, b) => a.year - b.year), after = { ...f, kids, people: f.people - out.length + plus.adults.length + plus.kids.length };
  const gone = out.map((n) => (n === "adult" ? "어른 한 명" : kidLabel(f.kids[n], n))).join(", "), came = [...plus.kids.map(kidLabel), ...plus.adults].join(", ");
  if (!kids.length) return { lines: ["같이 갈 아이가 없네요."], ask: "이번 나들이는 접을까요?", acts: DROP };
  if (after.people <= kids.length) return { lines: ["그러면 아이만 가게 돼요."], ask: "이번 나들이는 접을까요?", acts: DROP };
  t.family = after;
  const x = t.venue && data.venues[t.venue], bad = x ? withFamily(after, () => checks(x).filter((c) => c.state === "no").map((c) => c.text)) : [];
  const line = `${[gone && `${josa(gone, "은", "는")} 빼고`, came && `${josa(came, "을", "를")} 더해서`].filter(Boolean).join(" ")} ${after.people}명으로 바꿨어요.`;
  if (bad.length) return { lines: [line, `그런데 이렇게 가면 규정에 안 맞아요. (${bad.join(", ")})`], ask: "우리 다른 곳도 볼까요?", fresh: ["who"] };
  if (t.parts && came) return { lines: [line], ask: "나눠 가는 자리도 달라져요. 우리 다시 찾아볼까요?", fresh: ["who"] };
  if (t.parts) {
    const off = out.filter((n) => n !== "adult").map((n) => kidLabel(f.kids[n], n));
    t.parts = t.parts.map((s) => { const stay = s.who.map((w) => !off.includes(w)); return { ...s, who: s.who.filter((_, i) => stay[i]), family: { ...s.family, kids: s.family.kids.filter((_, i) => stay[i]), people: s.family.people - stay.filter((x) => !x).length } }; }).filter((s) => s.who.length);
    t.start = t.parts[0].start;
    return { lines: [line], ask: off.length ? "이제 안 나눠 가도 될 수 있어요. 우리 다시 찾아볼까요?" : "어른이 줄어서 두 곳은 어려울 수 있어요. 우리 다시 찾아볼까요?", fresh: ["who"] };
  }
  const seats = x ? withFamily(after, () => need(x)) : after.people, book = `${seats}명${x && seats < after.people ? "(아이만)" : ""}`;  // 아이만 예약하는 곳이 있다
  if (after.people === f.people && kids.length === f.kids.length) return { lines: [line, "인원은 그대로예요."], fresh: ["who"] };
  if (t.kind === "program") return { lines: [line, t.booked ? "예약은 아직 그대로예요. 공식 누리집에서 직접 고쳐야 해요." : "보호자도 인원에 넣는지는 저도 확인 못 했어요."], fresh: ["who"], links: t.url ? [["공식 안내", t.url]] : [] };
  return { lines: [line, t.booking && (t.booked ? `예약은 아직 그대로예요. 공식 누리집에서 ${book}으로 직접 고쳐야 해요.` : `신청할 땐 ${book}으로 넣어요.`)], fresh: ["who"], links: t.booked && t.url ? [["예약 고치러 가기", t.url]] : [] };
}
const kidLabel = (k, i) => k.name || `${k.call || `${i + 1}번째 아이`}(${grade(k)})`;
const DROP = [["접을게요", "drop"], ["그대로 갈게요", "keep"]];
// 묻는 것만 골라 답한다. 자료에 없으면 빈 글을 돌려주고, 화면은 모른다고 말한다. 비슷한 다른 것을 대신 답하지 않는다.
const infoOf = (t) => (t.venue ? data.venues[t.venue] : listOfKind[t.kind]?.().find((x) => sameOne(t, x))) || {};
const rowOf = (t) => (t.venue ? [...data.slots, ...data.full].find((x) => x.venue === t.venue && x.date === t.date && x.start === t.start) : t.kind === "program" ? infoOf(t) : null);
const forWhom = (x) => (noLimit(x) ? "안내에 나이 제한은 없어요." : x.target ? `대상은 ${be(x.target)}.` : "");
const krw = (n) => `${n.toLocaleString("ko-KR")}원`, be = (word) => josa(word, "이에요", "예요");
const ABOUT = {
  bring: ["준비물", (t) => bringLine(t)],
  parking: ["주차", (t) => (prepOf(t).parking ? `주차 알아 뒀어요. ${prepOf(t).parking}` : "")],
  time: ["시각", (t) => (t.start ? `${short(t.date)} ${t.start}에 시작${t.end ? `해서 ${t.end}에 끝나요` : "해요"}.` : t.hours ? `${short(t.date)}, 안내된 시간은 ${t.hours}예요.` : "")],
  place: ["주소", (t) => { const at = [t.place, infoOf(t).address].filter(Boolean).join(" "); return at ? `장소는 ${be(at)}.` : ""; }],
  route: ["가는 길이랑 걸리는 시간", () => ""],
  weather: ["이날 날씨", (t) => skyOf(t)?.text || ""],
  fee: ["요금", (t) => { const x = infoOf(t); return /확인 필요/.test(x.fee) ? "" : /안내 없음/.test(x.fee) ? "입장료 안내는 따로 없었어요." : x.fee ? `요금은 ${be(x.fee)}.` : x.weekend_2h_fee ? `요금은 주말 2시간에 ${krw(x.weekend_2h_fee)}이에요.${x.guardian_fee ? ` 보호자는 ${krw(x.guardian_fee)}이에요.` : ""}` : ""; }],
  age: ["대상 나이", (t) => { const x = infoOf(t); return x.target ? forWhom(x) : x.limit ? `안내에는 "${x.limit}"라고 되어 있어요.` : ""; }],
  rule: ["이용 규정", (t, text = "") => { const x = infoOf(t), every = (x.notes || t.notes || []).filter((n) => !/준비$/.test(n)), key = [[/키|몸무게/, /키|몸무게/], [/늦|지각/, /시작/], [/보호자|부모|어른/, /보호자/], [/취소/, /취소/]].find(([r]) => r.test(text))?.[1], near = key ? every.filter((n) => key.test(n)) : [], all = near.length ? near : every;  // 콕 집어 물었으면 그 규정만 말한다
    return all.length || x.limit ? `안내에는 이렇게 되어 있어요. ${[...all, x.limit].filter(Boolean).join(" / ")}` : ""; }],
  indoor: ["실내인지", (t) => ({ 실내: "실내예요.", 실외: "실외예요.", "둘 다": "실내랑 실외가 다 있어요." }[prepOf(t).where] || "")],
  seats: ["남은 자리", (t) => { const x = rowOf(t); return typeof x?.remaining === "number" ? `${x.remaining ? `${x.remaining}자리 남았어요` : "벌써 다 찼네요"}. ${x.checked?.length > 10 ? `${x.checked.slice(11)}에 본 거라 그새 바뀔 수 있어요.` : ""}`.trim() : ""; }],
  book: ["예약 방법", (t) => (t.booked ? "예약했다고 적어 뒀어요." : t.booking ? `공식 누리집에서 직접 신청하면 돼요.${(infoOf(t).notes || []).filter((n) => /^예약하려면/.test(n)).map((n) => ` ${n.replace(/ 필요$/, "이 필요")}해요.`).join("")}` : infoOf(t).how === "현장" || t.kind === "exhibit" ? "예약 없이 바로 가면 돼요." : "")],
  count: ["예약 인원", (t) => { const x = t.venue && data.venues[t.venue]; if (t.kind === "program") return `아이는 ${t.family.kids.length}명이에요. 보호자도 넣는지는 저도 확인 못 했어요.`; return x && x.guardian === null ? `우리는 모두 ${t.family.people}명이에요. 보호자도 넣는지는 저도 확인 못 했어요.` : t.booking ? `${x ? withFamily(t.family, () => need(x)) : t.family.people}명으로 신청하면 돼요.` : `우리는 모두 ${t.family.people}명이에요.`; }],
  who: ["가는 사람", (t) => `${josa(peopleOf(t.family), "이", "가")} 가요.`],
  phone: ["전화번호", (t) => { const n = t.phone || infoOf(t).phone; return n ? `전화번호는 ${be(n)}.` : ""; }],
  plan: ["일정", (t) => `${[short(t.date), t.start || t.hours, be(t.name)].filter(Boolean).join(" ")}. ${josa(peopleOf(t.family), "이", "가")} 가요.${t.booking ? t.booked ? " 예약은 했어요." : " 예약은 아직이에요." : ""}`],
  intro: ["어떤 곳인지", (t) => { const x = infoOf(t), k = (x.kinds || []).map((n) => (n === "안전체험" ? "안전체험 하는 곳" : typeName(n)))[0]; return [k && `여기는 ${be(k)}.`, forWhom(x)].filter(Boolean).join(" "); }],
  other: ["그건", () => ""],
};
// 나눠 가는 두 곳은 장소마다 따로 답한다.
const OF_ALL = ["bring", "parking", "indoor", "weather", "who", "plan", "count", "book", "other", "route"];
function tellAbout(list, asked = "") {
  const t = trip, lines = [], links = [], miss = [], p = prepOf(t), official = t.url ? [["공식 안내", t.url]] : [];
  for (const id of list) {
    const [name, say] = ABOUT[id], text = t.parts && !OF_ALL.includes(id) ? t.parts.map((x) => [x, say({ ...x, kind: "slot", date: t.date }, asked)]).filter(([, s]) => s).map(([x, s]) => `${x.name}: ${s}`).join(" ") : say(t, asked);
    if (text) lines.push(text); else miss.push(id);
    if (text && id === "bring" && p.bring_url) links.push(["준비물 안내", p.bring_url]);
    else if (text && id === "parking" && p.parking_url) links.push(["주차 안내", p.parking_url]);
    else if (text && id === "phone") links.push(["전화 걸기", `tel:${(t.phone || infoOf(t).phone).replace(/~.*/, "")}`]);
    else if (text && id === "book" && !t.booked) links.push(...(t.booking ? applyLinks(t) : official));
    else if (!["weather", "who", "plan", "bring", "parking"].includes(id) && text) links.push(...official);
  }
  if (miss.length) {
    const ask = miss.some((id) => id !== "weather" && id !== "route");
    if (miss.includes("route")) lines.push(ABOUT.place[1](t), t.start && `${t.start}에 시작해요.`);
    lines.push(`${miss.includes("other") ? "그건" : josa(miss.map((id) => ABOUT[id][0]).join(", "), "은", "는").replace("인지은", "인지는")} 저도 ${miss.includes("weather") && miss.length === 1 ? "아직 못 봤어요" : "확인 못 했어요"}.${ask && (official.length || t.phone) ? " 여기로 물어봐요." : ""}`);
    if (ask) links.push(...official, ...(t.phone ? [[`${t.phone} 전화`, `tel:${t.phone.replace(/~.*/, "")}`]] : []));
  }
  return { lines, links: links.filter((l, i, all) => all.findIndex((x) => x[1] === l[1]) === i) };
}
const REPLY = {
  rain: () => { const where = prepOf(trip).where, sky = skyOf(trip)?.text; if (where === "실내") return { lines: [sky, "실내라서 그대로 가도 괜찮아요. 우산만 챙겨요."] };
    trip.want = { ...trip.want, dry: true };
    return { lines: [sky, where === "실외" ? "실외라서 비나 눈을 맞을 수 있어요." : where === "둘 다" ? "바깥 체험은 못 할 수도 있어요." : "실내인지는 저도 확인 못 했어요."], ask: "우리 다른 곳도 볼까요?" }; },
  cancel: () => ({ lines: [trip.booked && "예약은 공식 누리집에서 직접 취소해야 해요."], ask: "이번 나들이는 접을까요?", acts: DROP, links: trip.booked && trip.url ? [["예약 취소하러 가기", trip.url]] : [] }),
  move: () => ({ lines: [], ask: "우리 다른 곳도 볼까요?" }),
  full: () => { trip.sent.full = true; return { lines: ["벌써 다 찼네요."], ask: "우리 다른 곳도 볼까요?" }; },
  keep: () => { trip.want = null; return { lines: ["알겠어요. 그대로 챙길게요."] }; },
  notbooked: () => { trip.booked = false; return trip.booking ? { lines: ["괜찮아요. 신청부터 챙겨요. 마치면 \"예약했어\"라고 적어 줘요."], fresh: ["todo"], links: applyLinks(trip) } : { lines: ["예약을 따로 챙길 곳은 아니에요."] }; },
  hello: () => ({ lines: ["반가워요! 준비물, 주차, 요금, 날씨를 물어봐도 돼요.", "늦거나 못 가는 사람이 생기면 그것도 적어 줘요."] }),
  booked: () => { trip.booked = true; if (watching[trip.key]) { delete watching[trip.key]; saveWatch(); showWatch(); } return { lines: ["예약한 걸로 적어 뒀어요!", packLine(trip)], fresh: ["todo"] }; },
};
// 여러 답을 한 번에 말한다. 일정이 바뀌었으면 되돌릴 수 있게 한다.
function answer(parts, before) {
  const t = trip, ask = parts.filter((p) => p.ask).at(-1), changed = parts.flatMap((p) => p.fresh || []);
  t.fresh = changed;
  if (before && changed.some((c) => c !== "todo")) t.undo = before; else before = null;
  tell2([...parts.flatMap((p) => p.lines), before && "잘못 바꿨으면 \"되돌려 줘\"라고 적어 줘요.", ask?.ask], { kind: "ask", acts: ask ? ask.acts || CHANGE : [], links: parts.flatMap((p) => p.links || []) });
}
const seeNews = () => { if (roomOpen()) scrollTo({ top: document.documentElement.scrollHeight, behavior: calm() ? "auto" : "smooth" }); };  // 방금 온 답이 적는 칸 바로 위에 보이게
const redrawTrip = () => { saveTrip(); showHome(); drawTrip(); seeNews(); };

// 말로 정한 것을 한다.
function act(what, text = "") {
  const t = trip;
  if (what === "drop") { trip = null; return redrawTrip(); }
  settle("ask");
  if (what === "change") return search();
  newTurn();
  if (what === "undo") { const old = t.undo; if (old) Object.assign(t, old); t.undo = t.want = null; tell2(old ? "바꾸기 전으로 되돌렸어요." : "되돌릴 게 없어요."); }
  else if (what === "review") {
    settle("review");
    try { const list = JSON.parse(localStorage.getItem(PAST)) || []; localStorage.setItem(PAST, JSON.stringify([...list, { name: t.name, date: t.date, say: text }].slice(-30))); } catch { /* 저장 없이 계속 */ }
    t.over = true;
    tell2("알려 줘서 고마워요! 이 나들이는 여기까지 챙길게요. 다음 나들이도 정하면 또 챙길게요.");
  } else if (what === "thanks") tell2("네, 달라지는 게 있으면 여기에 적어 둘게요.");
  else if (REPLY[what]) answer([REPLY[what]()]);
  redrawTrip();
}
// 짧은 대답은 AI에 묻지 않고 바로 알아듣는다. 앞에서 물어본 것(acts)에 이어서 읽는다. 모르면 빈 글을 돌려주고 AI가 읽는다.
const YES = /^(응|웅|어|네|넵|넹|예|ㅇㅇ|ㅇㅋ|오케이|그래|그러자|맞아)[요용]?([\s,]|$)|^(좋아|부탁|찾아)/, NO = /^(아니|ㄴㄴ|괜찮|됐|그냥|그대로|놔둬|싫)/;
function shortSay(text, asked) {
  const say = text.replace(/[.!~?\s]+$/, ""), other = WORDS.some(([, r]) => r.test(say)), is = (a) => asked.some(([, x]) => x === a);
  if (is("review")) return "review";
  if (/되돌|원래대로/.test(say)) return "undo";
  if (is("drop") && !/안\s*접/.test(say) && (/접어|접을|접자|취소|못\s*가|안\s*가/.test(say) || YES.test(say) && !other)) return "drop";
  if (other || say.length > 14) return "";
  if (/그대로/.test(say) || asked.length && NO.test(say)) return "keep";
  if (YES.test(say) && is("change")) return "change";
  return !asked.length && (/고마|감사|알겠|괜찮/.test(say) || /^(응|네|넵|ㅇㅇ|ㅇㅋ|오케이|좋아)[요]?$/.test(say)) ? "thanks" : "";
}

// 바뀐 조건으로 처음의 찾기(말로 찾기)로 돌아간다. 오늘은 새로 예약할 곳을 확인하지 못하므로 예약 없이 가는 곳만 보여 준다.
function search(wish = "") {
  const t = trip, want = t.want || {}, day = want.date || t.date, f = { ...t.family, time: want.time || "any", not: t.key, on: day, ...(want.at && { at: want.at }), ...(want.after && { after: want.after }), ...(want.dry && { dry: true }) };
  if (!data.days.includes(day)) {
    const list = day === t.date && day === dayAfter(0) && data.prepare ? withFamily(f, () => spotsOn(day).filter((s) => s.how === "현장" && s.name !== t.name && who(s).length === f.kids.length && !(f.dry && outside(s)))) : [];
    newTurn();
    tell2(list.length ? ["오늘 예약 없이 갈 수 있는 곳이에요. 어디가 끌려요?"] : day !== t.date ? `그날은 제가 아직 못 찾아요. ${short(data.days[0])}부터 ${short(data.days.at(-1))}까지 찾을 수 있어요.` : "이날은 다른 곳을 못 찾았어요. 우리 둘러보기에서 다른 날도 봐요.", { spots: list.slice(0, 3).map((s) => s.name) });
    return redrawTrip();
  }
  if (down) { newTurn(); tell2("인터넷이 끊겨서 지금은 못 찾아요. 연결되면 \"다시 찾아줘\"라고 적어 줘요.", { kind: "ask", acts: CHANGE }); return redrawTrip(); }
  const p = parts(day), place = want.same && t.venue && Object.values(PLACES).find(([, is]) => is(t.venue))?.[0];
  newTurn();
  tell2([(want.date || want.time) && `${short(day)}${{ am: " 오전", pm: " 오후" }[want.time] || ""}에 갈 곳을 찾아볼게요.`, "끌리는 곳에서 \"내 나들이를 여기로 바꾸기\"를 눌러 줘요. 없으면 \"다시 찾아줘\"라고 적어 줘요."], { kind: "ask" });
  redrawTrip();
  trial = f;
  sayIt(`${p.m}월 ${p.d}일 ${{ am: "오전에 ", pm: "오후에 " }[want.time] || ""}${place ? `${place} 가고 싶어` : `우리 아이랑 ${wish ? `${wish} ` : ""}갈 곳 찾아줘`}`);
  trial = null;
}

// 부모가 적은 말에 어떤 상황이 들어 있는지 AI가 모두 읽는다. AI가 안 되면 낱말로 짐작하고, 그래도 모르면 무엇을 적으면 되는지 알려 준다.
const KINDS_OF_SAY = ["late", "fewer", "rain", "cancel", "move", "booked", "full", "info", "keep", "add", "notbooked", "hello", "thanks"];
const NOT_BOOKED = /(예약|신청)\s*(은|을|도)?\s*(아직|못|안)|(아직|못|안)\s*(예약|신청)/;
const WORDS = [["late", /늦|지각|막혀|막히|도착/], ["fewer", /(한|두)\s*명.*(못|안)|빠져|빠질/], ["cancel", /취소|못\s*가|못\s*갈|안\s*갈/], ["rain", /비\s*(가|와|온|오)|눈\s*(이|와|온|오)/], ["notbooked", NOT_BOOKED], ["booked", /예약\s*했|신청\s*했/], ["add", /(도|이|가)\s*(같이|함께)\s*(가|갈)|대신\s*(가|갈)|더\s*(가|갈)|다시\s*(간|갈)/], ["hello", /^안녕|도와줄|뭐\s*할\s*수/], ["full", /마감|자리가?\s*없/], ["info", /준비물|주차|몇\s*(시|명|살)|챙|어디|날씨|얼마|요금|전화|실내|일정|제한|규정/], ["move", /다른\s*(데|곳)|바꾸|바꿔|바꿀|옮기|미루|피곤|힘들/]];
const ADULT = /아빠|엄마|남편|아내|와이프|신랑|할머니|할아버지|이모|고모|삼촌|어른/;
// 누구를 말하는지는 AI가 아니라 이 기기에 저장한 가족과 맞춰 본다. 첫째와 막내는 태어난 해로 정하고, 같으면 다시 묻는다.
function personOf(word, kids = trip.family.kids) {
  const named = kids.findIndex((k) => k.name && word.includes(k.name));
  if (named >= 0) return named;
  if (ADULT.test(word)) return "adult";
  const call = /큰\s*(애|아이|딸|아들)/.test(word) ? "첫째" : /막내/.test(word) ? kids.map((k) => k.call).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).at(-1) : /작은\s*(애|아이|딸|아들)/.test(word) ? "둘째" : ORDER.find((o) => word.includes(o));
  const i = kids.findIndex((k) => k.call && k.call === call);
  return i < 0 || kids.some((k) => !k.call) ? null : i;
}
// AI가 안 될 때 무엇을 묻는지 낱말로 짐작한다.
const aboutOf = (text) => { const list = [["parking", /주차/], ["bring", /준비물|챙겨|가져가|신발|옷/], ["weather", /날씨/], ["time", /몇\s*시(?!간)|언제/], ["fee", /얼마|요금|무료/], ["age", /몇\s*살|나이/], ["phone", /전화/], ["indoor", /실내|실외/], ["seats", /자리/], ["count", /몇\s*명/], ["rule", /제한|규정/], ["plan", /일정/]].filter(([, r]) => r.test(text)).map(([k]) => k); return list.length ? list : /어디|주소/.test(text) ? ["place"] : ["other"]; };
// 부모가 말한 날과 시간대. 요일만 말했으면 정한 날 다음에 오는 그 요일로 본다.
const DAY_WORD = /요일|[토일]욜|오늘|내일|모레|주말|다음|이번|전날|\d\s*일|\d+\/\d+/;
function dayIn(text, told) {
  if (!DAY_WORD.test(text)) return "";
  if (/^\d{4}-\d\d-\d\d$/.test(told || "")) return told;
  const w = text.match(/([월화수목금토일])(요일|욜)/)?.[1], md = text.match(/(?:(\d+)\s*(?:월|\/)\s*)?(\d+)\s*일?/);
  if (/내일/.test(text)) return dayAfter(1);
  if (w) return Array.from({ length: 7 }, (_, i) => { const d = new Date(`${trip.date}T12:00`); d.setDate(d.getDate() + i + 1); return isoOf(d); }).find((d) => parts(d).w === w);
  return md ? data.days.find((d) => parts(d).d === +md[2] && (!md[1] || parts(d).m === +md[1])) || "" : "";
}
const timeIn = (text) => (/오후|저녁|낮/.test(text) ? "pm" : /오전|아침/.test(text) ? "am" : "");
function guess(text) {
  const who = (text.match(new RegExp(`첫째|둘째|셋째|막내|큰\\s*애|작은\\s*애|${ADULT.source}`, "g")) || []).slice(0, 1), hour = text.match(/(\d+|한|두|세)\s*시간/)?.[1], minutes = (hour ? ({ 한: 1, 두: 2, 세: 3 }[hour] || +hour) * 60 : 0) + +(text.match(/(\d+)\s*분/)?.[1] || 0);
  let what = WORDS.filter(([, r]) => r.test(text)).map(([k]) => k);
  if (what.includes("notbooked")) what = what.filter((k) => k !== "booked");
  const join = what.includes("add") ? (text.match(new RegExp(`첫째|둘째|셋째|막내|${ADULT.source}`, "g")) || []).slice(-1) : [];
  if (who.length && what.includes("cancel")) what = [...what.filter((k) => k !== "cancel"), "fewer"];
  if (what.includes("fewer")) what = what.filter((k) => k !== "cancel");
  if (join.length && what.includes("fewer") && who[0] === join[0]) what = what.filter((k) => k !== "fewer");
  return { what, who: what.includes("fewer") ? who : [], join, minutes, about: aboutOf(text) };
}
async function readSay(text) {
  try {
    const res = await fetch(ASK, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ trip: { name: trip.name, date: trip.date, start: trip.start }, text }), signal: until(20000) });
    if (!res.ok) throw new Error(res.status);
    const { change: c } = await res.json();
    if (!Array.isArray(c?.what)) throw new Error("답 모양이 다름");
    // 부모가 적지 않은 사람은 받지 않는다.
    const said = (list) => (Array.isArray(list) ? list : []).filter((w) => typeof w === "string" && w && text.includes(w));
    // 예약 전이라는 말을 예약했다고 읽으면 마감 알림이 꺼지므로 낱말로 한 번 더 본다.
    const what = [...new Set(c.what.map((k) => (k === "booked" && NOT_BOOKED.test(text) ? "notbooked" : k)))].filter((k) => KINDS_OF_SAY.includes(k));
    // "다른 데 추천해줘"는 묻는 말이 아니라 찾아 달라는 말이다.
    if (/다른\s*(데|곳).*(추천|찾|알려|없)/.test(text) && what.length === 1 && what[0] === "info") what[0] = "move";
    // 아픈 아이를 콕 집어 말했으면 그 아이가 빠지는 것으로 본다. 되돌릴 수 있다.
    if (what.length === 1 && what[0] === "move" && said(c.who).length && /아프|아파|열이|열나|감기|다쳤|토했/.test(text)) what[0] = "fewer";
    return { ...c, what, who: said(c.who), join: said(c.join).filter((w) => !/^(한|두|세|\d+)?\s*(명|사람)/.test(w)) };
  } catch { return guess(text); }
}
function apply(c, text = "") {
  const t = trip, before = { family: t.family, arrive: t.arrive, parts: t.parts, start: t.start }, has = (k) => c.what.includes(k), parts = [];
  // "다른 데 찾아줘"처럼 바로 부탁했으면 되묻지 않고, 앞에서 말한 조건 그대로 찾는다.
  const day = has("move") ? dayIn(text, c.date) : "", time = has("move") ? timeIn(text) : "";
  if (day && day !== t.date || time) { t.want = { ...t.want, date: day || t.date, time, same: !/다른\s*(데|곳)/.test(text), after: "" }; if (c.what.length === 1) return search(); }
  else if (c.what.length === 1 && has("move") && /찾|추천|바꿔/.test(text)) return search();
  else t.want = null;
  if (has("cancel")) { if (/취소\s*했/.test(text)) t.booked = false; return answer([REPLY.cancel()]); }
  if (has("info")) {
    const list = [...new Set([c.about].flat())].filter((k) => ABOUT[k]);
    parts.push(tellAbout(list.length ? list : ["other"], text));
  }
  if (has("notbooked")) parts.push(REPLY.notbooked());
  else if (has("booked")) parts.push(REPLY.booked());
  // 새로 가는 사람. 처음 정할 때 없던 아이는 나이를 몰라 넣지 못한다.
  const plus = { adults: [], kids: [] };
  if (has("add")) {
    const names = c.join || [], full = (t.full || t.family).kids, there = (k) => t.family.kids.some((x) => x.year === k.year && x.call === k.call && x.name === k.name);
    for (const w of names) { const n = personOf(w, full); if (n === "adult") plus.adults.push(w); else if (n !== null && !there(full[n]) && !plus.kids.includes(full[n])) plus.kids.push(full[n]); }
    if (!names.length) parts.push({ lines: [], ask: "누가 더 가요? 할머니처럼 적어 줘요.", who: true, acts: [["", "join"]] });
    else if (!plus.adults.length && !plus.kids.length) parts.push({ lines: [names.every((w) => { const n = personOf(w, full); return n !== null && n !== "adult"; }) ? `${josa(names.join(", "), "은", "는")} 이미 같이 가는 걸로 되어 있어요.` : "새로 가는 아이는 나이를 몰라서 못 넣었어요. 홈에서 아이를 넣고 다시 정해 줘요."] });
    else if (!has("fewer")) parts.push(fewer([], plus));
  }
  if (has("fewer")) {
    const out = c.who.map((w) => personOf(w)).filter((n) => n !== null), one = [...new Set(out.filter((n) => n !== "adult")), ...out.filter((n) => n === "adult")];
    parts.push(one.length && one.length === c.who.length ? fewer(one, plus) : { lines: [], ask: `누가 못 가요? ${[...t.family.kids.map(kidLabel), "어른"].join(", ")} 중에 적어 줘요.`, who: true, acts: [["", "who"]] });
  }
  if (parts.at(-1)?.acts === DROP) return answer(parts.slice(-1));  // 갈 수 없게 됐으면 나머지는 볼 것이 없다
  if (has("late")) {
    // 몇 시에 도착하는지 말했으면 늦는 만큼을 코드가 센다.
    const at = /^\d\d:\d\d$/.test(c.arrive || "") ? toMinutes(c.arrive) : null, delay = at !== null && t.start ? at + (at < 8 * 60 ? 720 : 0) - toMinutes(t.start) : c.minutes > 0 && c.minutes <= 600 ? c.minutes : null;
    parts.push(delay !== null || !t.start ? late(delay ?? 0) : { lines: ["몇 시쯤 도착해요? 적어 주면 맞춰 볼게요."] });
  }
  for (const k of ["hello", "rain", "full", "move"]) if (has(k)) parts.push(REPLY[k]());
  if (!parts.length && has("keep")) parts.push(REPLY.keep());
  if (!parts.length && has("thanks")) parts.push({ lines: ["네, 달라지는 게 있으면 여기에 적어 둘게요."] });
  // 누가 못 가는지 물어야 하면 그것부터 묻는다.
  const who = parts.find((p) => p.who);
  if (who) parts.push(...parts.splice(parts.indexOf(who), 1));
  if (!parts.length) parts.push({ lines: ["그 말은 제가 못 알아들었어요. \"30분 늦어요\"나 \"주차 돼요?\"처럼 적어 줘요."] });
  answer(parts, before);
}
// "누가 못 가요?"에 이름만 답한 것
const namesIn = (text) => [...(text.match(new RegExp(`첫째|둘째|셋째|넷째|막내|큰\\s*(애|아이|딸|아들)|작은\\s*(애|아이|딸|아들)|${ADULT.source}`, "g")) || []), ...trip.family.kids.map((k) => k.name).filter((n) => n && text.includes(n))];
async function sayTrip(raw) {
  const text = clean(raw), mineTrip = trip;
  if (!text || tripBusy || !trip || !data) return;
  const asked = trip.msgs.filter((m) => m.acts.length).at(-1)?.acts || [], short1 = shortSay(text, asked), who = asked.find(([, a]) => ["who", "join"].includes(a))?.[1], named = who && text.length <= 14 ? namesIn(text) : [];
  settle("ask");
  mine(text);
  $("trip-text").value = "";
  if (short1) return act(short1, text);
  if (named.length) { apply(who === "join" ? { what: ["add"], who: [], join: named } : { what: ["fewer"], who: named }); return redrawTrip(); }
  tripBusy = true;
  saveTrip(); drawTrip(); seeNews();
  const c = await readSay(text);
  tripBusy = false;
  if (trip !== mineTrip) return trip && drawTrip();
  apply(c, text);
  if (trip && asked.length && c.what.length === 1 && c.what[0] === "info") trip.msgs.at(-1).acts = asked;  // 묻는 말에 답한 뒤에도 앞에서 물어본 것을 이어서 기다린다
  if (trip) redrawTrip();
}

const leftDays = (t) => { const n = Math.round((Date.parse(t.date) - Date.parse(dayAfter(0))) / 86400000); return n > 0 ? `${n}일 남음` : n ? "다녀온 뒤" : "오늘"; };
// 홈에는 가장 최근 메시지 하나만 보이고, 누르면 내 나들이로 간다.
function tripHome() {
  const t = trip, m = t.msgs.filter((x) => x.who === "us").at(-1);
  if (t.over) return "";
  return `<li><button type="button" class="mine" data-i="${ref({ trip: true })}"><span class="t"><small class="tg">내 나들이 · ${leftDays(t)}${t.unread ? '<b class="tag now">새 소식</b>' : ""}</small><strong>${esc(t.name)}</strong>${m ? `<span class="last">${esc(m.lines.join(" "))}</span>` : ""}</span>${CHEV}</button></li>`;
}
const safeLink = ([text, url]) => (/^tel:[\d~-]+$/.test(url) ? `<a href="${esc(url)}">${esc(text)}</a>` : go(url, text));
const linkRow = (links) => (links.length ? `<p class="ln">${links.map(safeLink).filter(Boolean).join("")}</p>` : "");
// 확정한 일정. 접어 두면 한 줄이고, 펼치면 준비물, 주차, 장소, 규정까지 보인다. 날씨는 여기에 두지 않고 메시지로만 알린다.
function cardOf(t) {
  const p = prepOf(t), rules = t.notes.filter((n) => !/문의|준비$/.test(n)), fresh = t.fresh || [], known = Object.keys(p).length;  // 준비물과 주차를 조사한 곳만 그 줄을 둔다
  const row = (id, name, text, off = false) => `<div class="${fresh.includes(id) ? "new" : ""}"><dt>${name}${fresh.includes(id) ? '<span class="sr"> 바뀜</span>' : ""}</dt><dd class="${off ? "off" : ""}">${esc(text)}</dd></div>`;
  const state = t.over ? "" : t.booked ? '<b class="tag now">예약함</b>' : t.booking ? '<b class="tag wait">예약 전</b>' : "";
  return `<summary><span class="t"><strong>${esc(t.name)}</strong><small>${esc([[short(t.date), t.start].filter(Boolean).join(" "), leftDays(t)].join(" · "))}</small></span>${state}</summary>
    <div class="in"><dl>${row("when", "언제", [dayTitle(t.date), t.parts ? "" : t.start || t.hours].filter(Boolean).join(" ") + (t.arrive ? ` · ${t.arrive}쯤 도착` : ""))}${(t.parts || []).map((s) => row("part", s.start, `${s.who.join(", ")} · ${s.name}`)).join("")}${row("who", "누가", peopleOf(t.family))}${known ? row("bring", "준비물", bringOf(t) || "저도 확인 못 했어요", !bringOf(t)) + row("park", "주차", p.parking || "저도 확인 못 했어요", !p.parking) : ""}${t.place || t.site ? row("place", "장소", [t.site, t.place].filter((x, i, all) => x && all.indexOf(x) === i).join(" · ")) : ""}${rules.length ? row("rule", "규정", rules.join(" / ")) : ""}</dl>${linkRow([...(t.booking && !t.booked && !t.over ? applyLinks(t) : []), ...prepLinks(t)].filter((l, i, all) => all.findIndex((x) => x[1] === l[1]) === i))}</div>`;
}
const newsOf = (t, m) => (m.who === "me" ? `<li class="me"><p>${esc(m.lines[0])}</p></li>`
  : `<li>${m.lines.map((l) => `<p>${esc(l)}</p>`).join("")}${linkRow(m.links)}${m.spots?.length ? `<ul class="rows">${m.spots.map((n) => spotsOn(t.date).find((s) => s.name === n)).filter(Boolean).map((s) => line({ ...spotView(s), visit: s, date: t.date, family: t.family }, { big: s.how, name: s.name, info: [s.gu, s.fee.length < 9 ? s.fee : ""] })).join("")}</ul>` : ""}</li>`);
function drawTrip() {
  const t = trip, badge = $("trip-count");
  $("trip-none").hidden = !!t;
  $("trip-room").hidden = !t;
  if (t && data && roomOpen() && t.unread) { t.unread = 0; saveTrip(); showHome(); }
  badge.hidden = !t?.unread;
  badge.textContent = t?.unread || "";
  if (!t || !data) return;
  $("trip-say").hidden = !!t.over;
  $("trip-ai").hidden = t.msgs.some((m) => m.kind === "review" && m.acts.length);  // 후기는 AI로 보내지 않는다
  $("trip-ask").hidden = !t.ask;
  $("trip-ask").innerHTML = t.ask ? `<summary><small>처음에 물어본 말</small><b>${esc(titleOf(t.ask))}</b></summary><p>${esc(t.ask)}</p>` : "";
  $("trip-card").innerHTML = cardOf(t);
  $("trip-now").innerHTML = t.msgs.map((m) => newsOf(t, m)).join("") + (tripBusy ? '<li class="wait"><p>읽고 있어요</p></li>' : "");
}
document.getElementById("tab-trip").addEventListener("click", (e) => { if (e.target.closest("[data-home]")) goTab("pick"); });
document.getElementById("trip-form").onsubmit = (e) => { e.preventDefault(); sayTrip($("trip-text").value); };
document.getElementById("trip-text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("trip-form").requestSubmit(); } };
