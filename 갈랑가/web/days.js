// 부모의 말에 찾을 수 없는 먼 날만 있는지 본다. AI가 "내후년"을 내년으로 잘못 읽는 일이 있어, 보내기 전에 코드가 확인한다.
// first, last는 찾을 수 있는 첫날과 마지막 날(YYYY-MM-DD). 찾을 수 있는 날이 하나라도 있거나 애매하면 false를 돌려주고 AI에 맡긴다.
const SEASON = { 봄: [3, 5], 여름: [6, 8], 가을: [9, 11] };  // 겨울은 지금과 다음 겨울을 가르기 어려워 AI에 맡긴다
const YEAR = "(내후년|후년|내년|올해|20\\d\\d\\s*년)";
// 날이 아니라 아이의 나이나 지난 일을 말한 것
const NOT_DAY = /^\s*(에|부터)?\s*(생|태어|출생|입학|갔|간\s|다녀|가\s*봤|(초\s*\d|초등\S*|학교|유치원|어린이집|\d\s*학년)\S*\s*(에\s*)?(되|가는|들어|입학|올라))/;
function tooFar(text, first, last, now = new Date()) {
  const y0 = now.getFullYear(), iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, today = iso(y0, now.getMonth() + 1, now.getDate());
  const yearOf = (w) => (!w ? 0 : /후년/.test(w) ? y0 + 2 : w === "내년" ? y0 + 1 : w === "올해" ? y0 : parseInt(w, 10));
  // 해를 말하지 않았으면 앞으로 처음 오는 때로 본다.
  const spans = [], add = (w, m1, d1, m2, d2) => { const y = yearOf(w) || (iso(y0, m2, d2) >= today ? y0 : y0 + 1); spans.push([iso(y, m1, d1), iso(y, m2, d2)]); };
  const each = (re, f) => { for (const m of text.matchAll(re)) if (!NOT_DAY.test(text.slice(m.index + m[0].length))) f(m); };
  each(/(20\d\d)-(\d\d)-(\d\d)/g, (m) => spans.push([m[0], m[0]]));
  each(new RegExp(`(?:${YEAR}\\s*에?\\s*)?(?<!\\d)(1[0-2]|[1-9])\\s*(?:월(?:\\s*(\\d{1,2})\\s*일)?|\\/\\s*(\\d{1,2})(?!\\d))`, "g"), ([, w, m, a, b]) => { const d = +(a || b || 0); add(w, +m, d || 1, +m, d || 31); });
  each(new RegExp(`(?:${YEAR}\\s*)?(봄|여름|가을)(?=\\s*방학|\\s*휴가|에|\\s*때|\\s*쯤)`, "g"), ([, w, s]) => add(w, SEASON[s][0], 1, SEASON[s][1], 31));
  if (spans.length) return spans.every(([a, b]) => b < first || a > last);
  if (/내일|모레|이번|다음|돌아오는|새해|주말|요일|\d\s*일/.test(text)) return false;
  let far = false;
  each(new RegExp(YEAR, "g"), ([, w]) => { const y = yearOf(w); if (y > y0 && iso(y, 1, 1) > last) far = true; });
  return far;
}
