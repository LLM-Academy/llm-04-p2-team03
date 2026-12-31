// 추천 순서. 나이, 휴관, 마감, 인원은 점수로 다루지 않고 app.js와 talk.js가 먼저 뺀다. 여기서는 갈 수 있는 곳의 순서만 정한다.
// 점수만 쓰면 1위 종류인 놀이만 세 곳 나온다. 그래서 점수(rankScore)와 자리 규칙(pickThree)을 함께 쓴다.
// 참고한 공개 코드(식과 규칙만 보고 새로 썼다)
// - 한 종류 1곳까지: https://github.com/alibaba/pairec sort/diversity_rule.go (Apache-2.0)
// - 상한을 둔 로그 점수와 항목마다 이유를 적는 방식: https://github.com/ossf/criticality_score (Apache-2.0)

// 종류별 점수. 광주_나들이_DB/프로그램_종류_순위_국내근거.md의 값이다. 순위를 고치면 여기도 고친다.
// 안전체험은 직접 물은 조사가 없어 간접 비교로 계산한 값이다(0.15). 근거가 가장 약하므로 아이들이 싫어한다는 뜻으로 쓰지 않는다.
const KIND_LIKE = { 놀이: 28.4, 운동: 27.5, 동물: 18.8, "공연·영화": 14.3, 자연: 5.0, 만들기: 2.7, 교육: 1.3, 과학: 1.0, 역사문화: 0.6, 전시: 0.5, 안전체험: 0.2 };
const KIND_ORDER = Object.keys(KIND_LIKE);

// 100점을 나눈 값. 종류의 순위만 근거가 있고, 나머지 숫자는 팀이 바꿀 수 있는 가정이다.
const RANK = {
  like: 40,   // 아이들이 좋아하는 종류. 부모가 종류를 말하지 않았을 때 쓸 수 있는 가장 직접적인 단서
  ready: 30,  // 바로 갈 수 있는지. 자리를 확인했거나 예약 없이 가면 전부, 예매처에서 자리를 봐야 하면 절반, 물어볼 것이 남았으면 0
  rare: 15,   // 그날 놓치면 다시 가기 어려운지. 가장 크게 결과를 바꾸는 값이라 올릴 때는 다시 시험한다
  known: 15,  // 이용 나이가 안내에 적혀 있는지
  worth: 20,  // 다른 동네에서도 일부러 갈 만한 곳(worth.js). 아래 SPREAD보다 커야 동네 놀이터가 같은 차례에 끼지 않는다
  tilt: 20,   // 부모의 말로 올리거나 내리는 크기. 올린 종류는 종류 점수(like)도 만점, 내린 종류는 0점이 된다. 보조 종류로만 맞는 곳은 절반만 더한다. AI는 방향만 정하고 숫자는 바꾸지 못한다. 말 18개로 시험하니 20부터는 더 키워도 말이 반영되는 횟수가 거의 같고, 조건을 물어봐야 하는 곳만 더 앞에 나왔다
};
const RARE_DAYS = 9;  // 볼 수 있는 35일 가운데 이만큼만 열면 "그날만 하는 것"으로 본다

const kindOf = (x) => (x.kinds || []).find((k) => k in KIND_LIKE) || "";
const isRare = (x) => (x.days ? x.days.length <= RARE_DAYS : x.closed ? data.days.filter((d) => !x.closed[d]).length <= RARE_DAYS : !!x.start && x.start === x.end);
// 부모의 말로 순서를 바꾸는 값. AI가 올릴 종류(more), 내릴 종류(less), 실내나 야외(where), 피할 낱말(avoid)과 근거가 된 부모의 말(heard)을 준다.
const NO_TILT = { more: [], less: [], where: "", avoid: "" };
// "잠깐", "집 근처"처럼 가까운 데를 바라면 일부러 갈 만한 곳 대신 동네 놀이터와 공원에 점수를 준다. "돈 안 드는"이면 무료라고 적힌 곳만 남긴다. 둘 다 AI가 아니라 부모의 말에서 코드가 읽는다.
const NEAR = /잠깐|잠시|동네|집\s*(앞|근처|가까)|가까운/, FREE = /무료(?!\s*(가|는)?\s*(아니|말고))|공짜|돈\s*(이|은|도)?\s*(안\s*(드|들|내|쓰)|없이)|입장료\s*(가|는)?\s*없/;
const askOf = (said) => ({ near: NEAR.test(said), free: FREE.exec(said)?.[0] || "" });
const isNearby = (x) => !worthOf(x) && /놀이터|놀이시설|공원/.test(`${x.name} ${x.what || ""}`);
const feeOf = (x) => x.fee || (x.kind === "exhibit" && data.exhibitions.find((e) => e.title === x.name)?.fee) || "";
const isFree = (x) => /^(무료|입장료 없음)/.test(feeOf(x)) && !/\d\s*원/.test(feeOf(x));
const flat = (t) => String(t || "").replace(/[\s.,!?~"'“”]/g, "");
const isOutdoor = (x) => (x.name ? outside(x) : !!x.outdoor) || !!x.kinds?.includes("동물");  // 동물원은 야외로 본다. 비 올 때(app.js의 dry)와 같다. 도서관 프로그램은 name이 없고 title만 있다
const isMore = (x, t) => !!x.kinds?.some((k) => t.more.includes(k)) && !t.less.includes(kindOf(x));
const isAgainst = (x, t) => t.less.includes(kindOf(x)) || t.where === "indoor" && isOutdoor(x) || !!t.avoid && flat([x.name, x.title, x.what].join(" ")).includes(t.avoid);
// AI가 준 값을 그대로 믿지 않는다. 부모가 정말 한 말을 근거로 댔을 때만 쓰고, 종류는 정해 둔 11가지에서 세 개까지만 받는다.
function tiltOf(a, said) {
  const heard = String(a.heard || "").trim(), kinds = (v) => [...new Set(Array.isArray(v) ? v : [])].filter((k) => k in KIND_LIKE).slice(0, 3);
  const less = kinds(a.less), more = kinds(a.more).filter((k) => !less.includes(k)), where = ["indoor", "outdoor"].includes(a.where) ? a.where : "", avoid = flat(a.avoid).slice(0, 12);
  const told = heard.split(/[,/…·]/).map(flat).filter(Boolean);
  if (!more.length && !less.length && !where && !avoid || flat(heard).length < 2 || !told.every((t) => flat(said).includes(t))) return NO_TILT;
  return { more, less, where, avoid: avoid.length > 1 && flat(said).includes(avoid) ? avoid : "", heard };
}
// 부모에게 어떻게 알아들었는지 보여 주는 말
const tiltText = (t) => [t.more.length && `${t.more.join("·")} 먼저`, (t.less.length || t.avoid) && `${[...t.less, t.avoid].filter(Boolean).join("·")} 빼고`, t.where && `${t.where === "indoor" ? "실내" : "야외"} 먼저`, t.near && "가까이서 놀 곳 먼저", t.free && "무료인 곳만"].filter(Boolean).join(" · ");
// named: 부모가 종류나 체험을 말했으면 종류 점수는 모두 같게 둔다. 두 종류에 걸친 곳이 대표 종류 때문에 밀리지 않게 한다.
function rankScore(x, named = false, tilt = NO_TILT) {
  const main = tilt.more.includes(kindOf(x)) && !tilt.less.includes(kindOf(x)), more = main ? 1 : isMore(x, tilt) ? 0.5 : 0, like = named || main ? 1 : tilt.less.includes(kindOf(x)) ? 0 : Math.log1p(KIND_LIKE[kindOf(x)] || 0) / Math.log1p(Math.max(...Object.values(KIND_LIKE)));
  const ready = { ready: 1, visit: 1, seat: 0.5, ask: 0 }[stateOf(x)];
  return RANK.like * like + RANK.ready * ready + RANK.rare * isRare(x) + RANK.known * !!x.ages + RANK.worth * !!(tilt.near ? isNearby(x) : worthOf(x)) + RANK.tilt * (more + (tilt.where === "outdoor" && isOutdoor(x)) - isAgainst(x, tilt));
}

// 점수가 같은 곳은 날마다 순서를 바꾼다. 추첨이 아니라 날짜와 이름으로 정하므로 같은 날에는 늘 같다.
const mix = (text) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
// 종류가 돌아가는 차례. 한 주가 지나면 한 칸, 하루가 지나면 두 칸 간다. 날짜만 세면 종류가 7가지일 때 토요일마다 같은 종류가 나온다.
const turnOf = (day) => { const n = Math.round(Date.parse(day) / 86400000) + 3; return Math.floor(n / 7) + n % 7 * 2; };
const itemOf = ({ c }) => c.slot || c.program || c.visit;
// 점수가 높은 순서. 같은 점수이면 겨울에 덜 맞는 곳(later)을 뒤에 둔다.
// day를 주면 "아무 데나"라서 그날의 순서로 섞고, 없으면 부모가 말한 것 안에서 고르는 것이라 원래 순서를 지킨다.
function byRank(list, day = "", tilt = NO_TILT) {
  return list.map((f, i) => { const x = itemOf(f); return { f, i: day ? mix(`${day}|${f.name}`) : i, later: !!x.later, score: rankScore(x, !day, tilt) }; })
    .sort((a, b) => b.score - a.score || a.later - b.later || a.i - b.i).map((x) => x.f);
}

// 같은 장소가 날마다 나오지 않게 하는 규칙. 둘 다 근거 자료가 아니라 팀이 정한 값이다.
const SPREAD = 15;  // 한 종류 안에서 가장 높은 점수와 이만큼까지 차이 나는 곳은 날마다 돌아가며 보여 준다. 자리를 확인한 곳과 신청처에서 봐야 하는 곳의 차이가 15점이다

// "아무 데나"일 때 보여 줄 세 곳. 1번째는 점수가 가장 높은 종류, 2번째는 다른 종류에서 가장 높은 종류,
// 3번째는 아직 안 나온 종류를 날마다 돌아가며 한 곳. 물어볼 것이 남은 곳뿐인 종류(만들기, 교육에 많다)도 3번째 차례에는 넣는다. 그래서 물어볼 곳은 많아야 한 곳이다. 이것도 팀이 정한 규칙이다.
// 그날 갈 곳이 하나뿐인 종류(동물은 우치동물원)는 1, 2번째에 넣으면 늘 같은 곳이 나오므로 3번째 차례에만 넣는다. 종류 점수는 조사 결과라 낮추지 않는다. 부모가 그 종류나 야외를 바라면 이 규칙을 쓰지 않는다.
// 부모의 말로 올린 종류가 있으면 돌아가며 고르지 않고 바뀐 점수를 따른다. 한 종류만 올렸으면 그 종류를 두 곳까지, 올린 종류는 갈 곳이 있는 한 적어도 한 곳을 넣는다.
function pickThree(list, day, tilt = NO_TILT) {
  const all = byRank(list, day, tilt), kind = (f) => kindOf(itemOf(f)), sure = (f) => stateOf(itemOf(f)) !== "ask", wanted = (f) => isMore(itemOf(f), tilt), fine = all.filter((f) => !isAgainst(itemOf(f), tilt));
  const picked = [], other = (f) => !picked.some((p) => p.name === f.name), fresh = (f) => !!kind(f) && other(f) && !picked.some((p) => kind(p) === kind(f)), add = (f) => { if (f) picked.push(f); return !!f; };
  const some = (from, test) => { const left = from.filter(test); return left.length ? left : from; };  // 맞는 곳이 있으면 그것만, 없으면 그대로
  const single = (f) => new Set(fine.filter((o) => sure(o) && kind(o) === kind(f)).map((o) => o.name)).size < 2;
  const roomy = (from) => (tilt.where === "outdoor" ? from : some(from, (f) => wanted(f) || sure(f) && !single(f)));
  // 맨 앞에 있는 곳과 같은 종류에서 점수가 비슷한 곳을 모아, 그날 차례인 곳을 고른다. 하루에 한 칸씩 간다. turnOf처럼 두 칸씩 가면 두 곳뿐일 때 한 주 내내 같은 곳이 나온다.
  const spin = (from, n = Math.round(Date.parse(day) / 86400000)) => {
    if (!from.length) return null;
    const score = (f) => rankScore(itemOf(f), false, tilt), near = from.filter((f) => kind(f) === kind(from[0]) && score(f) >= score(from[0]) - SPREAD);
    const names = [...new Set(near.map((f) => f.name))].sort((a, b) => mix(a) - mix(b));
    return near.find((f) => f.name === names[n % names.length]);
  };
  // 남은 자리에 넣을 곳. 야외를 바라면 야외부터, 그다음은 물어볼 것이 남지 않은 곳부터 본다.
  const rest = () => { const left = fine.filter(fresh); return some(tilt.where === "outdoor" ? some(left, (f) => isOutdoor(itemOf(f))) : left, sure); };
  add(spin(roomy(fine)));
  if (tilt.more.length !== 1 || !add(spin(fine.filter((f) => wanted(f) && other(f))))) add(spin(roomy(fine.filter(fresh))));
  if (tilt.more.length) add((!picked.some(wanted) && spin(fine.filter((f) => wanted(f) && other(f)))) || spin(roomy(rest())));
  else {
    const from = tilt.where === "outdoor" ? rest() : fine.filter(fresh), turn = KIND_ORDER.filter((k) => from.some((f) => kind(f) === k));
    add(spin(some(from.filter((f) => kind(f) === turn[turnOf(day) % turn.length]), sure), mix(day)));  // 종류와 장소를 같은 차례로 돌리면 서로 맞물려 한 곳만 나오므로 장소는 날짜를 섞은 값으로 고른다
  }
  // 종류가 모자라면 점수 순서로 채운다. 부모가 싫다고 한 것은 다른 곳이 없을 때만 들어간다.
  for (const f of [...fine, ...all]) if (picked.length < 3 && other(f)) add(f);
  return picked;
}
