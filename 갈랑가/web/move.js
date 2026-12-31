// 정해 둔 나들이를 두고 홈에서 "예약한 거 못 갈 것 같아"처럼 말했을 때. 새로 찾는 말로 보지 않고, 적어 둔 날짜와 가족에서 이어 간다.
// 원래 언제 어디로 가기로 했는지는 다시 묻지 않는다. 무엇을 할지 부모가 고를 때까지 다른 곳을 추천하지 않는다. AI도 부르지 않는다.
const HELD = /(예약|신청|정|잡)\s*(해|했|한|하|아)?\s*(둔|뒀|두었|놨|놓|던)|가기로\s*(한|했)|가려(고\s*했)?던|원래\s*(가|예약|정|일정|계획)|(예약|신청|일정|나들이|약속)\s*(한|했던)?\s*(거|것|곳|데|날)?\s*(을|를|은|는|도)?\s*(좀\s*)?(바꾸|바꿔|바꿀|변경|취소|옮기|옮겨|미루|미뤄|못\s*(가|갈)|안\s*(가|갈))|(예약|일정|나들이|약속).*로\s*(좀\s*)?(바꾸|바꿔|옮기|옮겨|미루|미뤄)/;
const CANT = /못\s*(가|갈|간)|안\s*(가|갈)|바꾸|바꿔|바꿀|변경|취소|옮기|옮겨|미루|미뤄|늦|힘들|어려|안\s*(돼|될|되)/;
const PERSON = /(첫째|둘째|셋째|막내|아빠|엄마|남편|아내|할머니|할아버지|이모|고모|삼촌)\S{0,2}\s*(는|은|가|이|도)?\s*(갑자기\s*)?(못|안)\s*(가|갈)/;
// 정해 둔 것을 말하는지. 새로 찾아 달라는 말이 함께 있으면 "거기", "예약한"처럼 가리키는 말이 있을 때만 그렇게 본다.
function aboutHeld(text) {
  if (!CANT.test(text)) return false;
  if (HELD.test(text)) return true;
  if (!going()) return false;
  const named = trip.name.length > 1 && text.replace(/\s/g, "").includes(trip.name.replace(/\s/g, ""));
  return named || !/추천|찾아|있어|있을까|갈\s*만한|갈\s*곳/.test(text) && (PERSON.test(text) || /못\s*갈\s*(것|거|듯)|못\s*가(요|게|겠|$)|늦(을|어요|겠)/.test(text)) || /(거기|그날|그곳)\S*\s*(못|안|취소|바꾸|바꿔)/.test(text);
}
// "토요일로 바꿔 줘"처럼 새로 갈 날로 말한 날만 읽는다. loose는 "언제로 바꿀까요?"에 답한 말이다. 이때는 말한 날이 모두 새로 갈 날이다.
function newDay(text, loose = false) {
  const part = loose ? text : text.match(/([^,.]*?)(?:으로|로)\s*(?:좀\s*)?(?:바꾸|바꿔|바꿀|변경|옮기|옮겨|미루|미뤄)/)?.[1]?.split(/거|것|곳|은|는|을|를/).at(-1) || "";
  const w = part.match(/([월화수목금토일])(?:요일|욜)/)?.[1] || (/주말/.test(part) ? "토" : ""), ahead = Array.from({ length: 21 }, (_, i) => dayAfter(i + 1));
  if (/모레/.test(part)) return dayAfter(2);
  if (/내일/.test(part)) return dayAfter(1);
  if (w && /다음\s*주|다음주|이번/.test(part)) {
    const n = (new Date().getDay() + 6) % 7, monday = 7 - n, next = ahead.slice(monday - 1, monday + 6);  // 다음 주는 다가오는 월요일부터다
    return (/이번/.test(part) ? ahead.slice(0, 7) : next).find((d) => parts(d).w === w) || "";
  }
  if (w) return ahead.concat(data.days).find((d) => d > trip.date && parts(d).w === w) || "";
  const md = part.match(/(?:(\d+)\s*(?:월|\/)\s*)?(\d+)\s*일?/);
  return md ? data.days.find((d) => parts(d).d === +md[2] && (!md[1] || parts(d).m === +md[1])) || (md[1] ? "far" : "") : "";
}
const heldLine = (t) => [dayTitle(t.date), t.start, t.name].filter(Boolean).join(" ");
// 예약을 했는지 모르면 두 경우를 모두 알려 준다. 취소 규정은 안내에 적힌 것만 그대로 보여 준다.
function cancelHow(t) {
  if (!t.booking) return '<p class="sub">예약 없이 가는 곳이라 취소할 것은 없어요.</p>';
  const rule = [...new Set([...(infoOf(t).notes || []), ...t.notes])].filter((n) => /취소/.test(n)), links = [...(t.parts || [t]).filter((x) => x.url).map((x) => [t.parts ? `${x.name} 예약 화면` : "예약 취소하러 가기", x.url]), t.phone && [`${t.phone} 전화`, `tel:${t.phone.replace(/~.*/, "")}`]].filter(Boolean);
  return `<div class="warn"><b>${t.booked ? "예약은 직접 취소해야 해요" : "이미 예약했으면 직접 취소해야 해요"}</b><p>${esc(rule.length ? `안내: ${rule.join(" / ")}` : "언제까지 취소할 수 있는지는 공식 누리집에서 확인해요.")}</p>${linkRow(links)}</div>`;
}
const picksOf = (list) => `<div class="picks big">${list.map(([text, id]) => `<button type="button" data-move="${id}">${esc(text)}</button>`).join("")}</div>`;
function showHeld() {
  const t = trip;
  talk.moving = "what";
  talk.show = showHeld;
  drawTalk(`<h2 class="big">${esc(heldLine(t))},<br>못 가게 됐군요</h2><p class="sub">${esc(`${names(t.family.kids)}, 어른 ${t.family.people - t.family.kids.length}명이 가기로 했어요. 어떻게 할까요?`)}</p>${cancelHow(t)}`,
    picksOf([["다른 날로 바꾸기", "day"], ["같은 날 다른 곳 찾기", "place"], ["이번엔 안 가기", "drop"], ["그대로 가기", "keep"]]));
  boxDock("직접 말하기");
}
function showHeldDay(note = "") {
  talk.moving = "day";
  talk.show = () => showHeldDay();
  const days = data.days.filter((d) => weekend(d) && d !== trip.date).slice(0, 4);
  drawTalk(`<h2 class="big">언제로 바꿀까요?</h2><p class="sub">${esc(note || `원래 가기로 한 날은 ${josa(dayTitle(trip.date), "이에요", "예요")}.`)}</p>`, picksOf(days.map((d) => [dayTitle(d), d])));
  boxDock("다른 날 말하기");
}
// 처음 찾을 때 원하던 것(농가체험, 실내)은 그대로 이어서 찾는다. 새로 말한 것이 있으면 그것을 따른다.
const wishIn = (text, bare = trip ? text.split(trip.name).join("") : text) => [bare.match(/실내|야외/)?.[0], wantOf(bare)?.name || topicIn(bare)].filter(Boolean).join(" ");
function moveTo(day) {
  if (day === "far" || !data.days.includes(day)) return showHeldDay(`그날은 아직 못 찾아요. ${short(data.days[0])}부터 ${short(data.days.at(-1))}까지 찾을 수 있어요.`);
  const said = talk.text;
  const wish = wishIn(said), spot = day !== trip.date && !wish && ["spot", "cafe", "exhibit", "show"].includes(trip.kind);
  // 날만 바꾸면 가려던 곳을 그날에도 갈 수 있는지부터 본다.
  trip.want = day === trip.date ? null : { date: day, same: !wish, ...(spot && { at: trip.name }) };
  talk.moving = "";
  search(spot ? trip.name : wish || wishIn(trip.ask || ""));
}
function moveBy(id) {
  if (id === "day") return showHeldDay();
  if (id === "place") return data.days.includes(trip.date) ? moveTo(trip.date) : leave(() => { goTab("trip"); search(); });  // 오늘은 예약 없이 가는 곳만 내 나들이에서 보여 준다
  if (id === "drop") {
    talk.moving = "drop";
    return drawTalk(`<h2 class="big">${esc(heldLine(trip))},<br>접을까요?</h2><p class="sub">접으면 내 나들이에서 지워지고 더는 챙기지 않아요.</p>${cancelHow(trip)}`, picksOf([["접기", "gone"], ["그대로 가기", "keep"]]));
  }
  if (id === "gone") return leave(() => { act("drop"); goTab("pick"); });
  if (id === "keep") return leave(() => { act("keep"); goTab("trip"); });
  moveTo(id);
}
const toRoom = (text) => { const f = () => { goTab("trip"); sayTrip(text); }; stack.length ? leave(f) : f(); };
// 고르는 화면에서 말로 답한 것
function moveSay(text) {
  const day = newDay(text, true);
  if (talk.moving === "drop") return /그대로|아니|갈게|갈래/.test(text) ? moveBy("keep") : /접|응|네|취소|안\s*가/.test(text) ? moveBy("gone") : toRoom(text);
  talk.text = `${talk.text} ${text}`;
  if (day) return moveTo(day);
  if (/그대로|갈게/.test(text)) return moveBy("keep");
  if (/다른\s*날|날짜|요일|미루|미뤄/.test(text)) return showHeldDay();
  if (/다른\s*(곳|데)|같은\s*날/.test(text)) return moveBy("place");
  if (/안\s*(가|갈)|접|취소/.test(text)) return moveBy("drop");
  toRoom(text);
}
// 홈에서 한 말이 정해 둔 나들이 이야기면 여기서 받고 true를 돌려준다.
function heldSay(text) {
  if (!going() || !aboutHeld(text)) return false;
  // 늦거나 일부만 못 가는 것은 내 나들이가 이미 처리한다.
  if (PERSON.test(text) || /늦/.test(text)) { toRoom(text); return true; }
  if (stack.at(-1)?.name !== "talk") open({ name: "talk" });
  talk = { text, said: [`부모의 말: ${text}`], steps: [], seen: new Map(), list: [] };
  titleTalk("내 나들이 바꾸기");
  const day = newDay(text);
  if (day && day !== trip.date) moveTo(day); else showHeld();
  return true;
}
// 찾는 화면 위의 짧은 제목. 한 말을 그대로 띄우지 않고 무엇을 찾는지만 적는다.
const TOPICS = ["눈썰매", "스케이트", "수영", "방탈출", "키즈카페", "도자기", "요리", "코딩", "영화", "공연", "뮤지컬", "전시", "미술관", "박물관", "도서관", "과학관", "과학", "동물원", "동물", "안전체험", "만들기", "놀이터", "산책", "공원", "축제"];
const topicIn = (text) => TOPICS.find((w) => text.includes(w)) || Object.values(NICK).find((w) => text.includes(w)) || "";
const titleOf = (text) => `${wantOf(text)?.name || topicIn(text) || (/실내/.test(text) ? "실내 나들이" : /야외|밖에서/.test(text) ? "야외 나들이" : "갈 곳")} 찾기`;
const titleTalk = (text) => { $("talk-said").textContent = text; };
