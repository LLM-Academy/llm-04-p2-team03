// 자세히 보는 화면의 이용 정보. 자료에 적힌 말을 "항목 이름: 내용"으로 나란히 보여 준다. 그림은 꾸밈이라 화면을 읽어 주는 기능에서는 뺀다.
// 모르는 것은 줄마다 "확인 필요"라고 쓰지 않고, 맨 아래 한 줄에 모아 무엇을 더 확인하면 되는지 알린다.
const OPEN_ALL = /^(상시|항시)?\s*개방$|^상시$|^24\s*시간(\s*개방)?$|^00:00~24:00$|^이용시간 및 제약사항 없음/;
const UNKNOWN = /확인\s*필요$|^미확인$|상이함$/;
const NO_LIMIT = /^(나이\s*)?제한\s*(문구|안내)\s*없음/;
const hoursAs = (h) => (!h || UNKNOWN.test(h) ? "" : OPEN_ALL.test(h) ? "언제든 열려 있어요" : h);
const feeAs = (f) => (!f || UNKNOWN.test(f) ? "" : f);
// 안내에서 옮기다 끊긴 말("36개월 미만 …")은 숫자로 바꾸고, 자료 담당자가 적어 둔 말은 뺀다.
const brokenAge = (s) => (/…|"/.test(s.target || "") && s.ages ? `만 ${s.ages[0]}세부터${s.ages[1] < 20 ? ` 만 ${s.ages[1]}세까지` : ""}` : s.target);
const whatAs = (s) => (s.what || "").replace(/\(?"[^"]*"\)?/g, "").trim().replace(/^(?:시설|공원)?\s*자유 (?:이용|관람)\((.+)\)$/, "$1");
const ageAs = (t) => (!t || /안내에 나이가 없음/.test(t) ? "" : NO_LIMIT.test(t) ? "나이 제한 안내가 없어요" : t);
// 안내의 짧은 말들. 같은 말이 두 번 나오거나 이미 다른 줄에 있는 것은 뺀다.
const tipsOf = (s) => [...new Set((s.tip || "").split(" · ").map((x) => x.trim()).filter((x) => x && !(s.what || "").includes(x) && !/표기 따름/.test(x)))];
// 이름표 앞 그림. 흑백 화면에 맞춘 선 그림이다.
const LINES = { "📍": "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", "🎈": "M12 3l2.600 5.600 6.100.700-4.500 4.200 1.200 6L12 16.500 6.600 19.500l1.200-6L3.300 9.300l6.100-.700z", "🕘": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", "💳": "M3 6h18v12H3zM3 10h18M7 15h3", "👧": "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 21a7.500 7.500 0 0 1 15 0", "👪": "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20a6.500 6.500 0 0 1 13 0M17 12a2.500 2.500 0 1 0 0-5M18 15a5 5 0 0 1 3.500 5", "🅿️": "M5 3h14v18H5zM10 17V7h3a3 3 0 0 1 0 6h-3", "🎒": "M6 21V11a6 6 0 0 1 12 0v10zM9.500 5.500V3h5v2.500M9 14h6v3H9z", "💡": "M9 18h6M10 21h4M8.500 15a6 6 0 1 1 7 0v0h-7z", "📅": "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4", "📝": "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4", "❓": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 .900-1 1.700M12 16.500v.1" };
const ico = (e) => (LINES[e] ? `<svg class="ic" viewBox="0 0 24 24"><path d="${LINES[e]}"/></svg>` : e);
// rows는 [그림, 이름, 내용]. 내용이 비면 모르는 것으로 센다. 넷째 칸이 true면 비어도 말하지 않는다.
function factsHtml(rows) {
  const known = rows.filter(([, , text]) => [text].flat().filter(Boolean).length), lost = rows.filter((r) => !known.includes(r) && !r[3]).map((r) => r[1]);
  const row = ([icon, name, text]) => `<div><dt><i aria-hidden="true">${ico(icon)}</i>${esc(name)}</dt><dd>${[text].flat().filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("")}</dd></div>`;
  return known.length || lost.length ? `<dl class="facts">${known.map(row).join("")}${lost.length ? `<div class="lost"><dt><i aria-hidden="true">${ico("❓")}</i>확인할 것</dt><dd><span>${esc(`${josa(lost.join(", "), "은", "는")} 안내에서 찾지 못했어요.`)}</span></dd></div>` : ""}</dl>` : "";
}
const placeAs = (s) => [s.gu, isOutdoor(s) ? "야외" : s.outdoor === false || prepOf(s).where === "실내" ? "실내" : ""].filter(Boolean).join(" · ");
const spotFacts = (s) => { const p = prepOf(s); return [["📍", "위치", placeAs(s)], ["🎈", "할 거리", whatAs(s), true], ["🕘", "시간", hoursAs(s.hours)], ["💳", "요금", feeAs(s.fee)], ["👧", "나이", [ageAs(brokenAge(s)), only(s)]], ["🅿️", "주차", p.parking || "", true], ["🎒", "준비물", (p.bring || []).join(", "), true], ["💡", "알아 두기", tipsOf(s), true]]; };
// 결과 카드의 마지막 줄. 짧고 분명한 것만 두고 모르는 것은 뺀다.
function briefFacts(s) {
  const h = hoursAs(s.hours).replace(/^(\d\d:\d\d~\d\d:\d\d) \(.*\)$/, "$1"), f = feeAs(s.fee);
  return [h && (h.length <= 11 ? h : h.startsWith("언제든") ? "언제든" : ""), f && (/^무료$/.test(f) || /^[\d,]+원$/.test(f) ? f : "")].map((t, i) => t && `<span><i aria-hidden="true">${ico(["🕘", "💳"][i])}</i> ${esc(t)}</span>`).filter(Boolean).join("");
}

// 부모가 콕 집어 말한 체험. AI가 "농가체험"을 "자연"으로 넓혀 찾으면 못 찾은 것을 알 수 없어 코드가 부모의 말에서 직접 본다.
const WANTS = [["농가체험", /농가|농장|농촌|수확|딸기\s*(따|체험)|목장/], ["해돋이", /(해돋이|일출|(?<!새)해맞이)(?!\s*(말고|빼고|는 싫))/]];
// 종류나 때를 말한 것("실내 체험", "갈 만한 체험")은 콕 집은 것이 아니다.
const LOOSE = /(한|는|은|을|할|갈|볼|던|운|른|로|요일|학생|학년|초[1-6일이삼사오육]|중[1-3]|내일|오늘|모레|에서|이랑|하고)$|^(아이|아기|유아|초등|어린이|가족|주말|평일|겨울|방학|무료|실내|실외|야외|오전|오후|당일|이색|각종|여러|무슨|어떤|이런|그런|다른|좋은|안전|과학|자연|미술|전시|공연|역사|문화|역사문화|운동|놀이|동물|교육|만들기|광주)$/;
function wantOf(said) {
  const w = WANTS.find(([, re]) => re.test(said));
  if (w) return { name: /딸기/.test(said) ? "딸기 체험" : /목장/.test(said) ? "목장 체험" : w[0] };  // 부모가 한 말로 부른다
  const m = [...said.matchAll(/([가-힣]{2,6})\s*체험/g)].map((x) => x[1]).find((x) => !LOOSE.test(x) && !/체험관/.test(said.slice(said.indexOf(x), said.indexOf(x) + x.length + 4)));
  return m ? { name: `${m}체험` } : null;
}
// 못 찾았다는 말은 화면이 한 번만 한다. AI의 이유에서는 그 말을 빼고 무엇을 할 수 있는지만 남긴다.
// miss를 할 수 있다고 쓴 문장도 뺀다. 제목은 못 찾았다고 하는데 이유는 된다고 하면 어긋난다.
const goodWhy = (why, miss = "", bare = miss.replace(/\s|체험/g, "")) => (why || "").replace(/[^.!?]*?(?:못 찾|찾지 못)[^.!?]*?(?:지만|는데)\s*,?\s*|[^.!?]*?(?:아니지만|없지만|아니어도|없어도)\s*,?\s*/g, "").replace(/[^.!?]*? 대신\s*/g, "").split(/(?<=[.!?])\s+/).filter((s) => s && !(bare.length > 1 && s.replace(/\s/g, "").includes(bare)) && !/찾지 못|못 찾|아니에요|아니예요|달라요|다르|결이|대신/.test(s)).join(" ").trim();
