// 말로 물어보기. AI는 말을 이해하고 다음에 어떻게 찾을지 고른다. 자리, 나이, 규정은 이 파일의 코드가 확인하고, 확인한 것만 화면에 낸다.
// 저장해 둔 아이 정보는 보내지 않는다. AI에는 저장한 정보가 있는지만 알린다.
const ASK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:8790" : "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-ask";
const MAX_FIND = 3, MAX_CALLS = 8, MAX_PICKS = 3;  // 처음 한 번과 다시 찾기 두 번
const PLACES = { city_hall: ["시청 어린이 안전체험관", (v) => v === "city_hall"], bitgoeul: ["빛고을국민안전체험관", (v) => v.startsWith("bitgoeul")], kiumtteul: ["키움뜰 실내놀이터", (v) => v === "kiumtteul"] };
const LISTED = { wood_playground: ["상상목재놀이터", "놀이"], wood_kit: ["나무 키트", "만들기"] };  // AI가 고를 수 있지만 자리는 읽지 않는 곳. 나들이 DB의 시설에서 이름과 종류로 찾는다
// 체험 종류. agent/watcher/screen.py의 KINDS와 같은 말이다.
const TYPES = ["운동", "놀이", "동물", "공연·영화", "자연", "만들기", "과학", "역사문화", "전시", "안전체험", "교육"], typeName = (k) => ({ 만들기: "만들기 체험", 놀이: "놀이하는 곳", 과학: "과학 체험", 동물: "동물 보는 곳", 운동: "운동하는 곳", "공연·영화": "공연과 영화", 자연: "자연을 만나는 곳", 역사문화: "역사와 문화를 만나는 곳", 전시: "전시 보는 곳", 교육: "배우는 프로그램" })[k] || k;
const NICK = { city_hall: "시청", bitgoeul: "빛고을", kiumtteul: "키움뜰" };  // 말할 때 부르는 짧은 이름
const venuesOf = (place) => (PLACES[place] ? Object.keys(data.venues).filter(PLACES[place][1]) : []);
let talk = null;

// "5살"은 만 나이인지 세는 나이인지 알 수 없다. 태어난 해나 학년을 말했으면 괜찮다.
const vagueAge = (text) => /(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*살/.test(text) && !/만\s*(\d|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)/.test(text);
// 태어난 달을 모르면 6월로 본다. 학년은 태어난 해로 바꿔 둔다. 나이로만 두면 만 나이인지 모르는 것으로 보아 갈 수 있는 곳이 막힌다.
const kidOf = (k) => (k.birth_year ? { year: k.birth_year, ...(!inSchool(k.birth_year) && { month: 6 }) } : k.grade ? { year: schoolYear(new Date()) - k.grade - 6 } : k.age ? { age: k.age } : null);

// 말로 들은 아이 나이. 이 탭에만 기억해 두고, 다음에 말할 때 다시 묻지 않는다. "우리 아이 넣기"로 저장한 것이 있으면 그것을 먼저 쓴다.
const HEARD = "gwangju-kids-heard";
const heardKids = () => { try { const f = JSON.parse(sessionStorage.getItem(HEARD)); return f?.kids?.length && f.people > f.kids.length ? f : null; } catch { return null; } };
const keepKids = (f) => { try { sessionStorage.setItem(HEARD, JSON.stringify(f)); } catch { /* 기억 없이 계속 */ } };
const forgetKids = () => { try { sessionStorage.removeItem(HEARD); } catch { /* 없으면 그만 */ } };
// "5살"이라고 또 말했을 때 이미 아는 아이인지 본다. 세는 나이인지 만 나이인지 몰라 한 살 차이까지 같은 아이로 본다.
const COUNT = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const knownKid = (age) => talk.home?.kids.find((k) => Math.abs((k.year ? new Date().getFullYear() - k.year : k.age) - age) <= 1);
const saidAges = (text) => [...text.matchAll(/(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*살/g)].map((m) => COUNT[m[1]] || +m[1]);
// 나이를 이미 알면 AI가 나이를 묻지 못하게 한다. 처음 듣는 다른 아이의 나이를 말했을 때만 물을 수 있다.
const asksAge = (a) => /나이|태어난|몇\s*(년|살|세|학년)|년생/.test([a.question, ...(a.choices || [])].join(" "));
const knowsAge = () => !!talk.home && (!vagueAge(talk.text) || saidAges(talk.text).every(knownKid));

// 부모가 한 말만 모은다. 화면이 되물은 말은 넣지 않는다.
const CAFE = /키즈\s*카페|키카/;
const parentSaid = (t) => [t.text, ...t.contents.flatMap((c) => c.parts.map((p) => (p.text?.startsWith("부모의 답: ") ? p.text : "")))].join(" ");
// AI가 "중학교 2학년"을 초2로 읽을 때가 있다. 부모가 중학생이라고 했으면 그 아이를 중학생으로 바꾼다. 초2도 함께 말했으면 하나 더 넣는다.
function withTeens(told, said) {
  const base = schoolYear(new Date()), list = [...told];
  for (const [, n] of said.matchAll(/(?<![가-힣])중(?:학교)?\s*([1-3])(?!\s*(?:\d|곳|개|명|시|월|일|번))/g)) {
    const year = base - n - 12, wrong = base - n - 6, at = list.findLastIndex((k) => k?.year === wrong);
    if (list.some((k) => k?.year === year)) continue;
    if (at < 0 || new RegExp(`초(?:등학교|등)?\\s*${n}`).test(said) && list.filter((k) => k?.year === wrong).length < 2) list.push({ year });
    else list[at] = { year };
  }
  return list;
}
function understand(a) {
  // "수영장 가고 싶어"의 수영을 AI가 피할 것(avoid)에도 넣는 일이 있다. 찾는 것과 피할 것이 같으면 피하지 않는다.
  if (a.avoid && a.wish && (a.wish.includes(a.avoid) || a.avoid.includes(a.wish))) a = { ...a, avoid: "" };
  // 키즈카페나 집 근처를 찾는데 AI가 말하지 않은 시설(키움뜰, 상상목재놀이터)을 고르는 일이 있다. 그 시설 이름이 말에 없으면 쓰지 않는다.
  if ((CAFE.test(parentSaid(talk)) || NEAR.test(parentSaid(talk))) && !/시청|빛고을|키움|목재|나무|안전/.test(parentSaid(talk))) a = { ...a, place: "any" };
  const now = new Date().getFullYear(), home = talk.home;  // 이미 아는 가족. 정한 나들이를 바꿀 때는 그때의 가족이다
  let told = withTeens((a.kids || []).map(kidOf), parentSaid(talk));
  // "5살"처럼 흐릿하게 말했어도 이미 아는 아이면 알고 있는 나이로 찾는다.
  const known = home && vagueAge(talk.text) && a.kids?.length && a.kids.every((k) => k.age && knownKid(k.age));
  if (known) told = [...new Set(a.kids.map((k) => knownKid(k.age)))];
  if (!told.length && !home) return { error: talk.asked ? "나이를 끝내 알 수 없음. answer를 빈 목록으로 부를 것" : "아이 나이를 모름. ask_parent로 물을 것" };
  if (told.some((k) => !k || k.year && (k.year > now || k.year < schoolYear(new Date()) - 15) || k.age > 15)) return { error: "아이 나이가 이상함. 중학생 형제까지만 함께 찾을 수 있음" };
  if (told.length > MAX_KIDS) return { error: `아이는 ${MAX_KIDS}명까지` };
  if (!known && !talk.asked && vagueAge(talk.text) && a.kids.some((k) => !k.birth_year && !k.grade)) return { error: "'살'은 만 나이인지 알 수 없음. ask_parent로 태어난 해를 물을 것" };
  const kids = told.length ? told.sort((x, y) => ageOf(x) - ageOf(y)) : home.kids;
  const adults = Math.min(a.adults || (told.length || home.guessed ? 0 : home.people - home.kids.length), MAX_PEOPLE - kids.length);
  if (a.how === "split" && !adults && !talk.asked) return { error: "나눠 가려면 어른 수를 알아야 함. ask_parent로 물을 것" };
  // 정한 나들이를 바꿀 날을 부모가 골랐으면 AI가 다르게 읽어도 그날로 찾는다. 다시 추천받을 때는 새로 말한 날을 따른다.
  const dates = [...new Set(home?.on && !talk.prev ? [home.on] : a.dates || [])].filter((d) => data.days.includes(d)).slice(0, 5);
  if (!dates.length) return { error: `찾을 수 있는 날은 ${data.days[0]}부터 ${data.days.at(-1)}까지. 날짜를 모르면 ask_parent로 물을 것` };
  if (PLACES[a.place] && !venuesOf(a.place).length) return { error: "그곳은 지금 자료가 없음. place=any로 다른 곳을 찾을 것" };
  // 콕 집어 말한 것(도자기)은 부모의 말에 정말 있을 때만 쓴다.
  const [spot, type] = LISTED[a.place] || [], kind = type || (TYPES.includes(a.kind) ? a.kind : ""), wish = ((w) => (kind && w.replace(kind, "").trim()) || w)((a.wish || "").trim()), said = [talk.text, ...talk.contents.flatMap((c) => c.parts.map((p) => p.text || ""))].join(" ");
  const same = !talk.prev && home?.at || "";  // 날만 바꿀 때는 가려던 곳을 먼저 찾는다
  const venues = PLACES[a.place] ? venuesOf(a.place) : kind ? Object.keys(data.venues).filter((v) => data.venues[v].kinds?.includes(kind)) : [];
  const { guessed, on, at, ...base } = home || family;
  if (told.length && !talk.trial) keepKids({ ...base, kids, people: kids.length + (adults || 1), time: "any", guessed: !adults });
  return { kind, tilt: { ...tiltOf(kind ? { ...a, more: [] } : a, said), ...askOf(parentSaid(talk)) }, wish: spot || same || (wish && wish.length <= 12 && said.includes(wish) && !(kind && (kind.includes(wish) || wish.includes(kind))) ? wish : wantOf(parentSaid(talk))?.name || (CAFE.test(parentSaid(talk)) ? "키즈카페" : "")), dates, guessed: !adults, family: { ...base, kids, people: kids.length + (adults || 1), time: ["am", "pm"].includes(a.time) ? a.time : "any" }, venues: kind && !venues.length ? ["none"] : venues, place: PLACES[a.place] ? a.place : "" };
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
// 이유를 쓸 때 볼 종류와 실내, 야외. 모르면 넣지 않는다.
const factsOf = (x) => ({ kind: kindOf(x), ...(isOutdoor(x) ? { where: "야외" } : (x.outdoor === false || x.name && prepOf(x).where === "실내") && { where: "실내" }) });
// 다시 추천할 때 이미 보여 준 곳을 뺀다. 부모가 날이나 시간을 바꾸거나 그곳을 콕 집어 말했으면 똑같은 자리만 뺀다.
const nameOf = (c) => c.visit?.name || c.program?.title || c.slot?.name || "";
const shownOf = (t) => t.list.filter((c) => !c.gone).flatMap((c) => (c.split ? c.split.parts.map((p) => ({ slot: p.slot, date: c.date })) : [c])).map((c) => ({ name: nameOf(c), kind: kindOf(c.visit || c.program || c.slot), date: c.date, start: c.slot?.start || "", dates: t.cond?.dates || [c.date], time: t.cond?.family.time }));
const seenBefore = (c, u) => talk.shown.some((s) => s.name === nameOf(c) && (s.date === c.date && s.start === (c.slot?.start || "") || !u.place && s.time === u.family.time && s.dates.includes(c.date)));
// AI에 돌려주는 것. 저장한 이름, 나이, 사는 곳, 인원이 섞이지 않게 장소와 때만 보낸다.
const brief = (s) => ({ date: s.date, weekday: parts(s.date).w, name: s.name, ...factsOf(s), start: s.start, status: STATE[stateOf(s)][0] });

// 찾는 동안 보여 줄 줄. 숫자는 모두 지금 자료에서 센 것이다.
function didSteps(u, many, got) {
  const day = u.dates.map(short).join(", "), kids = names(family.kids), all = [...(data.spots || []), ...Object.values(data.venues)];
  const shut = (data.spots || []).filter((s) => u.dates.every((d) => s.closed[d])), left = all.filter((s) => !shut.includes(s)), apart = left.filter((s) => who(s).length < family.kids.length).length;
  const what = u.wish, kind = u.kind ? typeName(u.kind) : tiltText(u.tilt);
  return [
    [`${day}에 여는 곳 확인 중`, shut.length ? `${day}에 쉬는 ${shut.length}곳을 뺐어요` : `${day}에 여는 곳을 확인했어요`],
    [`${kids} 나이에 맞는 체험 검색 중`, apart ? `${kids} 나이에 안 맞는 ${apart}곳을 뺐어요` : `${kids} 나이에 맞는지 확인했어요`],
    ...(what ? [[`${josa(what, "이", "가")} 있는지 찾는 중`, talk.missed ? `${josa(what, "은", "는")} 아직 못 찾았어요` : `${josa(what, "이", "가")} 있는 곳을 찾았어요`]] : []),
    [`${kind ? `${kind} 중에서 ` : ""}남은 자리와 이용 규정 확인 중`, many ? `${kind ? `${kind} 중에서 ` : ""}갈 수 있는 ${many}곳을 찾았어요` : "이 조건으로 갈 수 있는 곳이 없어요"],
    ...(got > 1 ? [[`${many > 3 ? `${many}곳 중에서 ` : ""}아이와 갈 곳 고르는 중`, "아이와 갈 곳을 골랐어요"]] : []),
  ];
}

// 콕 집어 말한 것과 뜻이 같은 말. 자료의 이름이 부모의 말과 달라도 찾게 한다. "새해맞이 송편"은 해맞이가 아니다.
const SAME = [["해돋이", "일출", "(?<!새)해맞이"], ["도자기", "도예", "물레"], ["베이킹", "제빵", "빵"], ["목공", "목재"], ["롤러", "인라인"], ["(?<!롤러)스케이트", "스케이팅", "빙상"], ["키즈카페", "키카"]];
const wordsOf = (wish) => {
  const w = wish.replace(/\s/g, ""), core = w.replace(/(명소|장소|체험|구경|보기|만들기|따기|타기|하기|놀이|행사)$/, "");
  return new RegExp((SAME.find((g) => g.some((s) => w.includes(s.replace(/^\(\?<!.+?\)/, "")))) || [((s) => (s.length > 1 ? s : `(?<![가-힣])${s}`))((core.length > 1 ? core : w).replace(/[^가-힣a-zA-Z0-9]/g, ""))]).join("|"), "i");
};

function findSeats(a) {
  if (talk.finds >= MAX_FIND) return { error: "더 찾을 수 없음. 지금까지 찾은 것으로 suggest_change나 answer를 부를 것" };
  const u = understand(a);
  if (u.error) return u;
  // 날짜를 바꾸는 것은 부모가 동의해야 한다. 처음 찾은 날이 아니면 제안으로만 내게 한다.
  if (talk.days && u.dates.some((d) => !talk.days.includes(d))) return { error: `부모가 말한 날(${talk.days.join(", ")})이 아님. 그 날짜로 how=change를 불러 다른 날을 찾고 suggest_change로 제안할 것` };
  talk.days ||= u.dates;
  talk.finds++;
  talk.cond = u;
  const what = `${u.dates.map(short).join(", ")} ${u.place ? PLACES[u.place][0] : u.wish || (u.kind ? typeName(u.kind) : "갈 만한 곳")}`;
  const plain = a.how === "together" && !u.place;  // 하는 일을 한 줄씩 자세히 보여 줄 때
  if (!plain) step(a.how === "split" ? `${what}, 나눠서 갈 수 있는지 보는 중` : a.how === "change" ? `${what}, 조건을 하나만 바꿔 찾는 중` : `${what} 자리 확인 중`);
  if (!plain && tiltText(u.tilt)) step(`"${u.tilt.heard || u.tilt.free || talk.text}"라고 해서 ${tiltText(u.tilt)} 보는 중`);
  return withFamily(u.family, () => {
    if (a.how === "split") {
      const found = u.dates.map(splitPlan).filter((p) => p && !p.parts.every((x) => seenBefore({ slot: x.slot, date: p.date }, u)) && (!u.kind || p.parts.every((x) => x.slot.kinds?.includes(u.kind)))).slice(0, 2);
      return { found: found.map((p) => ({ id: keep({ split: p, date: p.date }), date: p.date, weekday: parts(p.date).w, parts: p.parts.map((x) => ({ kids: x.family.kids.length, name: x.slot.name, start: x.slot.start })) })) };
    }
    if (a.how === "change") {
      const found = relaxPlans(u.dates[0], u.venues).filter((o) => !seenBefore(o, u));
      return { found: found.map((o) => ({ id: keep({ slot: o.slot, date: o.date, change: o.say }), change: o.say, ...brief(o.slot) })) };
    }
    // 자리까지 확인한 것을 앞에, 자리를 우리가 읽지 못하는 곳을 뒤에 둔다. 콕 집어 말한 것이 이름에 있으면 맨 앞이다.
    const words = u.wish && wordsOf(u.wish), wished = (x) => !!words && ((s) => words.test(u.wish.length > 1 ? s.replace(/\s/g, "") : s))(`${x.name} ${x.c?.visit?.what || ""}`), inside = u.tilt.where === "indoor";
    const look = (venues, kind, anywhere, only) => {
      const ready = u.dates.flatMap((d) => {
        const slots = seatsOn(d, venues).filter(once).map((s) => ({ c: { slot: s, date: d }, ...brief(s) }));
        const programs = !anywhere || family.after ? [] : data.programs.filter((p) => (p.days || p.start === p.end) && !p.open_end && p.status === "접수중" && p.remaining && `program|${p.id}` !== family.not && runs(p, d) && (!kind || p.kinds?.includes(kind)) && who(p).length === family.kids.length && p.remaining >= need({ ...p, guardian: false }) && !clash(p))
          .map((p) => ({ c: { program: p, date: d }, date: d, weekday: parts(d).w, name: p.title, ...factsOf(p), place: p.library, status: STATE[stateOf(p)][0] }));
        return [...slots, ...programs];
      });
      // 종류를 말하지 않았으면 공연과 전시도 후보에 넣는다.
      const visits = !anywhere ? [] : u.dates.flatMap((d) => [...visitsOn(d, kind), ...(kind ? [] : seesOn(d).filter((x) => x.kind === "show" || x.kind === "exhibit")), ...(!kind || kind === "놀이" ? cafesOn(d, CAFE.test(parentSaid(talk))) : [])].map((x) => ({ c: { visit: x, other: x.other, date: d }, date: d, weekday: parts(d).w, name: x.name, ...factsOf(x), status: STATE[stateOf(x)][0] })));
      // 실내를 바라면 야외는 뒤로 미루지 않고 뺀다. 남는 곳이 없으면 없다고 말한다.
      const all = [...ready, ...visits].filter((f) => !seenBefore(f.c, u) && !(inside && isOutdoor(itemOf(f))) && !(u.tilt.free && !isFree(itemOf(f))));
      talk.many = new Set(all.map((f) => f.name)).size;
      const show = (list) => list.map(({ c, ...rest }) => ({ id: keep(c), ...rest }));
      // 시설을 콕 집었으면 시간 순서 그대로 둔다. 아니면 rank.js의 점수로 순서를 정하고, 종류도 말하지 않았으면 종류가 겹치지 않는 세 곳만 준다.
      if (!anywhere) return show(all.sort((a, b) => wished(b) - wished(a)).slice(0, 9));
      const named = byRank(all.filter(wished), "", u.tilt), others = all.filter((f) => !wished(f));
      if (named.length || only) { talk.many = new Set(named.map((f) => f.name)).size; return show(named.slice(0, 9)); }
      const three = kind ? null : show(pickThree(others, u.dates[0], u.tilt));
      if (three) talk.three = three.map((f) => f.id);
      return [...show(named.slice(0, 9)), ...(three || show(byRank(others, "", u.tilt).slice(0, 15 - Math.min(named.length, 9))))];
    };
    let found = look(u.venues, u.kind, !u.place);
    // 콕 집어 말한 것은 자료에 다른 종류로 적혀 있어도 찾는다(눈썰매는 놀이로 적혀 있다).
    if (words && u.kind && !u.place && !found.some((f) => wished({ ...f, c: talk.seen.get(f.id) }))) { const other = look(Object.keys(data.venues), "", true, true); if (other.length) found = other; }
    // 가고 싶은 곳이 막혔으면 같은 날 같은 종류의 다른 곳을 AI가 묻기 전에 함께 준다. 같은 종류가 없으면 다른 종류를 준다.
    let instead = [];
    if (u.place && !found.length) {
      const type = data.venues[u.venues[0]].kinds?.[0] || "";
      instead = look(Object.keys(data.venues).filter((v) => !u.venues.includes(v) && data.venues[v].kinds?.includes(type)).concat("none"), type, true);
      if (!instead.length) instead = look([], "", true);
    }
    // 못 찾은 뒤에 AI가 그 말을 빼고 다시 찾아도 못 찾았다는 것은 그대로 둔다.
    if (u.wish) talk.missed = found.some((f) => wished({ ...f, c: talk.seen.get(f.id) })) ? "" : u.wish;
    else if (u.kind && !talk.lack) talk.missed = found.length ? "" : `${inside ? "실내에서 " : ""}${typeName(u.kind)}`;
    talk.lack = !!talk.missed && !u.place && (!!u.wish || !!talk.lack);
    if (plain) trail(didSteps(u, talk.many, found.length));
    const blocked = u.dates.flatMap((d) => (u.venues.length ? u.venues.filter((v) => data.venues[v]) : Object.keys(data.venues)).map((v) => ({ date: d, name: data.venues[v].name, why: blockedBy(v, d) })).filter((b) => b.why));
    // 처음 말한 곳을 기억한다. AI가 대신할 곳을 찾느라 다른 이름을 넣어도 바꾸지 않는다.
    if (u.place && !(talk.wanted?.why && talk.wanted.place !== u.place)) talk.wanted = { ...u, why: found.length ? "" : [...new Set(blocked.map((b) => b.why))][0] || "" };
    if (instead.length) step(`${talk.wanted.why || "자리가 없음"}. 같은 날 다른 곳을 고르는 중`);
    else if (!found.length) step(`${[...new Set(blocked.map((b) => b.why))].slice(0, 2).join(", ") || "자리가 없음"}. 다른 방법을 찾는 중`);
    return { found, ...(found.length && !u.kind && !u.wish && !u.place && { next: `${tiltText(u.tilt) ? `부모의 말대로 ${tiltText(u.tilt)} 고른 것임. why는 heard와 이어서 쓰되 kind와 where로 확인되는 것만 쓸 것` : "종류를 말하지 않아 서로 다른 종류로 고른 것임"}. 부모가 싫다고 한 것만 빼고 이 순서 그대로 모두 answer에 넣을 것` }), ...(instead.length && { instead, next: "부모가 그곳만 된다고 못박지 않았으면 instead에서 골라 answer로 끝낼 것" }), ...(u.wish && talk.missed && { note: `이름과 설명에 "${u.wish}"가 있는 곳은 없음. 대신 갈 곳으로만 고를 것` }), blocked: blocked.slice(0, 10), finds_left: MAX_FIND - talk.finds };
  });
}

// 답하기 직전에 새 자료를 받아 아직 자리가 있는지 다시 본다. 찬 것은 빼고, 남은 것은 새로 읽은 값으로 바꾼다.
function still(c) {
  const again = (s, f) => seatsOn(c.date, [s.venue], { ...f, time: "any" }).find((x) => x.start === s.start);
  if (c.visit) return c;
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

// 화면에 그리기. 찾는 중, 되묻기, 결과가 한 화면에서 통째로 바뀐다. 가장 중요한 버튼은 화면 아래쪽(talk-foot)에 둔다.
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/></svg>';
const HINT = $("talk-text").placeholder;
const paint = (html, foot = "") => { $("talk-out").innerHTML = html; $("talk-foot").innerHTML = foot; };
// 입력칸, 마이크, 보내기는 한 벌뿐이다. 홈에 있다가 말을 보내면 찾는 화면 아래로 옮겨 가 "다시 말하기"가 되고, 그 화면을 떠나면 홈으로 돌아온다.
const boxHome = () => { if ($("talk-box").parentElement !== $("hero")) { $("talk-title").after($("talk-box")); $("talk-text").placeholder = HINT; } };
const boxDock = (hint = "다시 말하기") => { if ($("talk-box").parentElement !== $("talk-dock")) $("talk-dock").append($("talk-box")); $("talk-text").placeholder = hint; };
// 찾는 동안에는 듣기와 적기는 되고 보내기만 기다린다.
const busy = (on) => { $("scr-talk").classList.toggle("busy", on); const b = $("talk-form").querySelector(".send"); if (on) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy"); b.setAttribute("aria-label", on ? "찾는 중" : "보내기"); };
// 묻는 말인지 말끝과 의문사로 본다. 음성으로 들어온 글에는 물음표가 없어서다. 애매하면 붙이지 않는다.
const ASK_END = /(있어요?|있나요?|있니|있냐|없어요?|없나요?|돼요?|되나요?|되니|되냐|인가요?|이야|나요|[가-힣]까요?|(있|없|되|하|가|오|맞|좋|거|이|많|열|받)(니|냐)|어때요?)$/;
const ASK_WORD = /(몇|언제|어디|얼마|누구|무슨|어떤|왜|어떻게|어느|뭐|무엇)(?!든|나 )/, NOT_ASK = /(줘요?|주세요|줄래요?|싶어요?|싶다|부탁해요?|해요|할게요?|갈게요?|가자|괜찮아요?|좋아요?|[가-힣]면 돼요?|명|곳|세|살|학년|초\d)$/;
function asksIt(text) {
  const t = text.trim();
  if (!t || /[?？]$/.test(t)) return !!t;
  if (/[.!。]$/.test(t) || NOT_ASK.test(t)) return false;
  return ASK_END.test(t) || ASK_WORD.test(t);
}
const asked = (text) => (asksIt(text) && !/[?？]$/.test(text.trim()) ? `${text.trim()}?` : text);
let slowT = 0;
// 끝난 줄에는 실제로 한 일(did)을 적는다. 없으면 "~하는 중"만 지운다.
const past = (s) => talk?.did?.[s] || s.replace(/이해하는 중$/, "이해했어요").replace(/찾는 중$/, "찾았어요").replace(/ 중$/, "");
// 단계는 새 줄만 덧붙여 앞줄이 다시 움직이지 않게 한다.
const step = (text) => {
  // 아직 못 보여 준 줄이 있으면 먼저 적는다. 기다리게 하지 않는다.
  clearTimeout(trailT);
  for (const [t] of (talk.trail || []).splice(0)) lineUp(t);
  lineUp(text);
};
// 코드가 방금 확인한 일을 한 줄씩 보여 준다. AI의 답을 기다리는 동안에만 나오므로 결과가 늦어지지 않는다. [하는 중, 끝난 뒤]
let trailT = 0;
const trail = (items) => {
  const mine = talk;
  mine.did = { ...mine.did, ...Object.fromEntries(items.filter((i) => i[1])) };
  mine.trail = items;
  const next = () => {
    if (talk !== mine || !mine.trail.length) return;
    lineUp(mine.trail.shift()[0]);
    trailT = setTimeout(next, 450);
  };
  next();
};
const lineUp = (text) => {
  talk.steps.push(text);
  let list = $("talk-out").querySelector(".steps");
  if (!list) {
    // 되물은 뒤 다시 찾을 때는 앞 단계를 끝난 줄로 둔다. 기다리는 동안 결과가 올 자리를 카드 모양으로 잡아 둔다.
    boxDock();
    busy(true);
    paint(`<h2 class="big">우리 갈 곳<br>찾고 있어요</h2><ol class="steps">${talk.steps.slice(0, -1).map((s) => `<li class="done old"><i></i><span>${esc(past(s))}</span></li>`).join("")}</ol>
      <div class="skel" aria-hidden="true"><i></i><i></i><i></i></div>
      <p class="sub" id="talk-slow" hidden>조금 더 걸리고 있어요.</p>
      <p class="sub">나이, 인원, 이용 규정은 AI 짐작이 아니라 코드로 꼼꼼히 확인해요.</p>`);
    list = $("talk-out").querySelector(".steps");
    clearTimeout(slowT);
    slowT = setTimeout(() => { if ($("talk-slow")) $("talk-slow").hidden = false; }, 8000);
  }
  // 끝난 줄은 "~하는 중"을 지운다. 체크 표시와 말이 어긋나지 않게.
  if (list.lastElementChild) { list.lastElementChild.className = "done"; const s = list.lastElementChild.querySelector("span"); s.textContent = past(s.textContent); }
  list.insertAdjacentHTML("beforeend", `<li class="now new"><i></i><span>${esc(text)}</span></li>`);
};
const drawTalk = (html, foot = "") => {
  clearTimeout(slowT);
  clearTimeout(trailT);
  if (talk) talk.trail = [];
  boxDock();
  busy(false);
  paint(html, foot);
  [...$("talk-out").children].slice(0, 6).forEach((el, i) => { el.classList.add("in"); el.style.setProperty("--i", i); });
  scrollTo(0, 0);
};
// AI가 쓴 이유에 숫자나 자리 이야기가 있으면 코드가 확인한 값이 아니므로 빼고 보여 준다.
const safeWhy = (said, miss = "", why = goodWhy(said, miss)) => (why && why.length <= 80 && !/\d|자리|마감|무료|예약/.test(why) ? why : "");
// 알아들은 날에는 해도 적는다. AI가 해를 잘못 읽어도 부모가 알아볼 수 있다. 같은 해는 한 번만 적는다.
const daysAs = (dates) => dates.map((d, i) => { const p = parts(d), y = d.slice(0, 4); return `${dates[i - 1]?.slice(0, 4) === y ? "" : `${y}년 `}${p.m}월 ${p.d}일 ${p.w}`; }).join(", ");
function heardAs(c) {
  const time = c.family.after ? `${c.family.after} 뒤` : { any: "언제든", am: "오전", pm: "오후" }[c.family.time];
  return [daysAs(c.dates), names(c.family.kids), `어른 ${c.family.people - c.family.kids.length}명${c.guessed ? "(말하지 않아 한 명으로 봤어요)" : ""}`, time, c.wish || c.kind, c.tilt && tiltText(c.tilt)].filter(Boolean).join(" · ");
}
// 알아들은 내용. 뜻이 다르면 부모가 눌러 더 꼼꼼한 AI가 같은 말을 한 번 다시 읽게 한다. 기억해 둔 답에는 다시 읽을 말이 남아 있지 않아 두지 않는다.
const understood = () => (talk.cond ? `<p class="cond2"><span>${esc(heardAs(talk.cond))}</span><button type="button" data-edit>바꾸기</button>${talk.contents && !talk.again ? '<button type="button" data-again>다르게 알아들었어요</button>' : ""}</p>` : "");
// 다시 읽은 뜻이 처음과 같으면 그렇다고 알린다.
const againNote = () => (!talk.again || talk.kept || !talk.cond ? "" : talk.before && heardAs(talk.before) === heardAs(talk.cond) ? "다시 읽어도 같은 뜻으로 이해했어요. 바꾸기를 눌러 조금 다르게 말해 줘요." : "말을 다시 읽고 찾은 결과예요.");
const seenAt = (list) => { const t = list.filter((c) => !c.visit).flatMap((c) => (c.split ? c.split.parts.map((p) => p.slot) : [c.slot || c.program])).map((x) => x.checked).sort()[0]; return t ? `<p class="sub">${esc(`${short(t.slice(0, 10))} ${t.slice(11)}`)} 이후에 확인한 자리예요. 그새 찰 수 있고, 아직 예약된 건 아니에요.</p>` : ""; };
// 결과 카드. 작은 꼬리표, 큰 날짜, 장소 세 줄에 남은 자리를 오른쪽에 크게 둔다. 누르면 자세히 보는 화면이 열린다.
const found = (c, why = "", i = 0) => withFamily(c.family, () => {
  const p = parts(c.date), on = `${p.m}월 ${p.d}일 ${p.w}`, tag = safeWhy(why) || c.change || (c.split ? "아이별로 나눠 가기" : i ? "다른 곳" : "AI 추천");
  if (c.split) return `<li><button type="button" class="rc" data-pick="${i}"><span class="t"><small class="tg">${esc(tag)}</small><strong>${esc(on)}</strong><span class="s"><span>${esc(c.split.parts.map(({ slot }) => `${course(slot.name)[0]} ${slot.start}`).join(" + "))}</span></span></span>${CHEV}</button></li>`;
  if (c.visit) { const x = c.visit, state = stateOf(x);
    return `<li><button type="button" class="rc" data-pick="${i}"><span class="t"><small class="tg">${esc(tag)}</small><strong>${esc(x.name)}</strong><span class="s">${stateTag(x)}<span>${esc([on, shortSite(x.gu)].join(" · "))}</span></span>${briefFacts(x) ? `<span class="s fx">${briefFacts(x)}</span>` : ""}</span><span class="n word"><b>${{ visit: "방문", seat: x.kind === "cafe" ? "확인" : "예매", ask: x.other.phone ? "전화" : "확인" }[state]}</b></span></button></li>`; }
  const x = c.program || c.slot, [title, site] = c.program ? [x.title, x.library] : course(x.name);
  return `<li><button type="button" class="rc" data-pick="${i}"><span class="t"><small class="tg">${esc(tag)}</small><strong>${esc(c.slot ? `${on} ${x.start}` : on)}</strong><span class="s">${stateTag(x)}<span>${esc([title, shortSite(site)].filter(Boolean).join(" · "))}</span></span></span><span class="n"><b>${x.remaining}</b><small>자리</small></span></button></li>`;
});
// 가고 싶다고 한 곳이 막혔고 같은 날 그 시설의 마감 자리가 목록에 있으면 그 자리를 맡겨 둘 수 있다.
const wantedItem = () => { const w = talk.wanted; return w?.why ? fullItems().find((x) => x.src?.venue && w.venues.includes(x.src.venue) && w.dates.includes(x.date)) : null; };
const keepIt = () => { const i = wantedItem(); return i ? `<button type="button" class="go ghost" data-i="${ref({ wait: i.key })}">자리 나면 알림 받기</button>` : ""; };
// 가고 싶다고 한 곳이 막혀 다른 곳을 보여 줄 때, 그곳의 다른 날도 접어서 함께 둔다.
function wantedToo() {
  const w = talk.wanted;
  if (!w?.why) return "";
  return withFamily(w.family, () => {
    const list = relaxPlans(w.dates[0], w.venues).slice(0, 2);
    return list.length ? `<details><summary>꼭 ${esc(PLACES[w.place][0].split(" ")[0])}에 가고 싶으면 다른 날에 자리가 있어요</summary><ul class="rows">${list.map((o) => line({ slot: o.slot, date: o.date, family: w.family }, { big: `${o.slot.remaining}`, unit: "자리", name: o.say, info: [`${short(o.date)} ${o.slot.start}`], tags: flag(o.slot) })).join("")}</ul></details>` : "";
  });
}
// 결과 화면. 새로 찾았을 때와 기억해 둔 답을 다시 보여 줄 때 함께 쓴다.
function showResult(note = againNote()) {
  talk.show = showResult;
  const list = talk.list, live = list.filter((c) => !c.gone), w = talk.wanted?.why ? talk.wanted : null;
  // 대신 갈 곳은 맨 앞 하나의 이름을 부른다. 이름이 길거나 같은 곳이면 "여기"라고 한다.
  const first = live[0], at = first?.slot ? Object.keys(PLACES).find((k) => PLACES[k][1](first.slot.venue)) : "", nick = at ? at !== w?.place && NICK[at] : first?.visit?.name, there = nick && nick.length <= 7 ? `우리 ${esc(nick)} 갈까요?` : "우리 여기는 어때요?";
  // "챙겨 놨어요"는 나이와 자리를 확인한 곳이 하나라도 있을 때만 말한다.
  const sure = live.some((c) => c.split || withFamily(c.family || family, () => ((x) => !noLimit(x) && ["ready", "visit"].includes(stateOf(x)))(c.slot || c.program || c.visit)));
  const title = !live.length ? "찾아 둔 곳이<br>그새 다 찼네요" : w ? w.why === "마감" ? `${esc(josa(NICK[w.place], "은", "는"))} 벌써 다 찼네요.<br>${there}` : `${esc(josa(NICK[w.place], "은", "는"))} 어려워요.<br>${there}` : talk.lack ? `${esc(talk.missed)} 말고<br>갈 수 있는 곳이에요` : talk.missed ? `${esc(josa(talk.missed, "은", "는"))} 못 찾았어요.<br>${there}` : live.some((c) => c.split) ? "우리 나눠서 갈까요?<br>그러면 갈 수 있어요" : `${live.length}곳 ${sure ? "챙겨 놨어요!" : "찾았어요"}<br>${live.length > 1 ? "어디가 끌려요?" : "여기는 어때요?"}`;
  const card = (c, i) => (c.gone ? `<li><div class="rc gone"><span class="t"><small class="tg">마감됨</small><strong>${esc(c.gone.when)}</strong><span class="s"><span>${esc(c.gone.name)}</span></span></span></div></li>` : found(c, c.why, i));
  drawTalk(`<h2 class="big">${title}</h2>${understood()}${note ? `<p class="sub">${esc(note)}</p>` : ""}${w && w.why !== "마감" ? `<p class="sub">${esc(`${PLACES[w.place][0]}: ${w.why}`)}</p>` : ""}<ul class="cards">${list.map(card).join("")}</ul>${wantedToo()}${seenAt(live)}`,
    `${keepIt()}<button type="button" class="go ghost" data-retry>원하는 곳이 없어요</button>`);
}
// 원하는 곳이 없다고 하면 무엇이 마음에 안 들었는지 듣고, 보여 준 곳을 빼고 다시 추천한다.
const WHYS = ["그냥 다른 곳 보여 줘요", "실내가 좋아요", "밖에서 놀고 싶어요", "다른 종류로 보여 줘요", "다른 날로 볼래요"];
function askWhy() {
  if ($("talk-go").disabled) return;
  talk.retry = true;
  drawTalk(`<p class="kicker">${SPARK}다시 찾아볼게요</p><h2 class="big">어디가 마음에<br>안 들었어요?</h2><p class="sub">원하는 걸 더 말해 주면 방금 본 곳은 빼고 찾을게요.</p>`,
    `<div class="picks big">${WHYS.map((w) => `<button type="button" data-say="${esc(w)}">${esc(w)}</button>`).join("")}</div><button type="button" class="txt" data-seen>아까 본 곳 다시 보기</button>`);
  boxDock("말하거나 적기");
  $("talk-text").value = "";
}
// 다시 추천하기 전의 결과로 돌아간다.
const seenBtn = () => (talk.prev ? '<button type="button" class="txt" data-seen>아까 본 곳 다시 보기</button>' : "");
function showSeen() {
  if (!talk.retry) talk = talk.prev;
  talk.retry = false;
  titleTalk(talk.trial?.not ? "내 나들이 바꾸기" : titleOf(talk.text));
  $("talk-text").value = "";
  talk.show();
}
// 마지막 AI 답을 이 탭에만 기억한다. 그린 화면이 아니라 자리 번호를 두고, 다시 볼 때 지금 자료로 새로 그려 남은 자리가 최신이게 한다.
const LAST = "gwangju-kids-last", LAST_FOR = 30 * 60 * 1000;
const pack = (c) => { const p = parts(c.date), x = c.program || c.slot;
  return { date: c.date, family: c.family, why: c.why || "", change: c.change || "", ...(c.visit ? { visit: c.visit.name } : c.program ? { program: x.id } : c.split ? { split: true } : { slot: slotKey(x) }),
    label: { when: `${p.m}월 ${p.d}일 ${p.w}${c.slot ? ` ${x.start}` : ""}`, name: c.visit ? c.visit.name : c.split ? "아이별로 나눠 가기" : c.program ? x.title : course(x.name)[0] } }; };
// 처음에 물어본 말. 다시 추천받았어도 맨 처음 말을 쓴다. 내 나들이에서 바꾸려고 앱이 대신 적은 말이면 앞 나들이의 것을 쓴다.
const firstOf = (t) => t.ask ?? (t.prev ? firstOf(t.prev) : t.text);
function remember(open = true) {
  try { sessionStorage.setItem(LAST, JSON.stringify({ at: Date.now(), open, text: talk.text, ask: firstOf(talk), said: saidSoFar(talk), shown: talk.shown, cond: talk.cond, wanted: talk.wanted, missed: talk.missed, lack: talk.lack, list: talk.list.filter((c) => !c.gone).map(pack) })); } catch { /* 기억 없이 계속 */ }
}
function lastSaved() {
  try { const l = JSON.parse(sessionStorage.getItem(LAST)); return l && Date.now() - l.at < LAST_FOR && l.list?.length ? l : null; } catch { return null; }
}
const unpack = (o) => {
  const c = { date: o.date, family: o.family, why: o.why, ...(o.change && { change: o.change }) };
  if (o.visit) { const v = withFamily({ ...o.family, time: "any" }, () => [...visitsOn(o.date), ...seesOn(o.date), ...cafesOn(o.date, true)].find((x) => x.name === o.visit)); return v && { ...c, visit: v, other: v.other }; }
  if (o.program) { const p = data.programs.find((x) => x.id === o.program && x.status === "접수중" && x.remaining); return p && { ...c, program: p }; }
  if (o.split) { const split = withFamily(o.family, () => splitPlan(o.date)); return split && { ...c, split }; }
  const slot = seatsOn(o.date, [o.slot.split("|")[0]], { ...o.family, time: "any" }).find((x) => slotKey(x) === o.slot);
  return slot && { ...c, slot };
};
function showLast() {
  const l = lastSaved();
  if (!l || !data || $("talk-go").disabled) return;
  talk = { text: l.text, ask: l.ask, said: l.said, shown: l.shown, cond: l.cond, wanted: l.wanted, missed: l.missed, lack: l.lack, steps: [], seen: new Map(), old: true, list: l.list.map((o) => unpack(o) || { gone: o.label, date: o.date }) };
  titleTalk(titleOf(l.text));
  if (stack.at(-1)?.name !== "talk") open({ name: "talk" });
  const m = Math.floor((Date.now() - l.at) / 60000);
  showResult(`${m < 1 ? "방금" : `${m}분 전에`} 찾은 결과예요. 남은 자리는 지금 자료로 다시 봤어요.`);
  try { sessionStorage.setItem(LAST, JSON.stringify({ ...l, open: true })); } catch { /* 기억 없이 계속 */ }
}

function showNone(note = againNote()) {
  talk.show = showNone;
  const v = data.venues[venuesOf(talk.wanted?.place)[0]], w = talk.wanted?.why ? talk.wanted : null;
  drawTalk(`${ART.find}<h2 class="big">${talk.prev ? "다른 곳은 더 못 찾았어요.<br>다른 날도 볼까요?" : "이번엔 못 찾았어요.<br>우리 다른 날도 볼까요?"}</h2>${understood()}${note ? `<p class="sub">${esc(note)}</p>` : ""}${w ? `<p class="sub">${esc(`${w.dates.map(short).join(", ")} ${PLACES[w.place][0]}: ${w.why}`)}</p>` : ""}${talk.cond ? "" : '<p class="sub">가고 싶은 날이랑 아이 나이를 같이 적어 줘요.</p>'}${wantedToo()}`,
    `${keepIt()}${v ? `<a class="txt" href="${link(v.url)}" target="_blank" rel="noopener">공식 예약 페이지 보기</a>` : ""}<button type="button" class="go" data-browse>직접 둘러보기</button>${seenBtn()}`);
}

// 콕 집어 말한 것이 자료에 없으면 상관없는 곳을 추천처럼 내놓지 않는다. 없다고 먼저 말하고, 보겠다고 할 때만 보여 준다.
function showLack(note = againNote()) {
  talk.show = showLack;
  const kind = talk.cond.kind;
  drawTalk(`${ART.find}<h2 class="big">${esc(talk.missed)}에 맞는 곳은<br>아직 못 찾았어요</h2>${understood()}${note ? `<p class="sub">${esc(note)}</p>` : ""}<p class="sub">우리 자료에서 그날 갈 수 있는 곳을 못 찾은 거예요. 다른 데서는 할 수도 있어요.</p>`,
    `<button type="button" class="go" data-instead>${kind ? `다른 ${esc(typeName(kind))} 보기` : "다른 나들이 보기"}</button>${seenBtn()}`);
  boxDock("다르게 말해 보기");
  $("talk-text").value = "";
}
function showInstead() {
  talk.list = talk.held;
  mark("결과", talk.list.map((c) => { const { when, name } = pack(c).label; return `${when} ${name}`; }).join(" / "));
  showResult();
  remember();
}

function showOffer(note = againNote()) {
  const c = talk.offer;
  talk.show = showOffer;
  drawTalk(`<h2 class="big">${esc(c.change)}<br>자리가 있어요!</h2>${understood()}${note ? `<p class="sub">${esc(note)}</p>` : ""}<ul class="cards">${found(c)}</ul>`, '<div class="picks big"><button type="button" data-offer="yes">좋아요</button><button type="button" data-offer="no">다른 건 싫어요</button></div>');
}

// 끝내는 도구. 화면에 냈으면 null, 다시 해야 하면 AI에 돌려줄 말.
async function finish(name, a) {
  if (name === "ask_parent") {
    // AI가 원래 언제 가기로 했는지 물으려 하면, 적어 둔 나들이가 있을 때는 묻지 않고 거기서 이어 간다. 없으면 없다고 말한다.
    if (!talk.trial && /원래|이미\s*(예약|정)|예약해\s*(둔|두|놓)|가기로/.test(a.question)) {
      if (going()) { talk.moving = "what"; titleTalk("내 나들이 바꾸기"); showHeld(); return null; }
      a = { question: `정해 둔 나들이가 이 기기에는 없어요. ${knowsAge() ? "언제 갈까요?" : "언제, 몇 년생 아이랑 갈까요?"}`, choices: [] };
    }
    if (knowsAge() && asksAge(a)) return { error: "아이 나이는 이미 앎. 나이를 묻지 말고 use_saved=true로 바로 찾을 것. 날짜를 모르면 날짜만 물을 것" };
    if (talk.asked) return { error: "이미 한 번 물었음. 아는 것만으로 찾거나 answer로 끝낼 것" };
    talk.asked = true;
    talk.waiting = true;
    drawTalk(`<p class="kicker">${SPARK}하나만 물어볼게요</p><h2 class="big">${esc(a.question)}</h2>`, `<div class="picks big">${(a.choices || []).slice(0, 5).map((c) => `<button type="button" data-say="${esc(c)}">${esc(c)}</button>`).join("")}</div>`);
    boxDock("직접 적기");
    $("talk-text").value = "";
    return null;
  }
  const picks = name === "suggest_change" ? [{ id: a.id }] : (a.picks || []).slice(0, MAX_PICKS);
  if (picks.some((p) => !talk.seen.has(p.id))) return { error: "find_seats가 준 번호만 쓸 수 있음" };
  if (name === "answer" && picks.some((p) => talk.seen.get(p.id).change)) return { error: "조건을 바꾼 것은 answer가 아니라 suggest_change로 부모에게 먼저 물을 것" };
  if (name === "suggest_change" && !talk.seen.get(a.id).change) return { error: "how가 change인 결과의 번호만 쓸 수 있음" };
  // 코드가 정한 추천 순서를 지킨다. AI는 빼거나 이유를 쓸 수 있지만 순서는 바꾸지 못한다.
  if (talk.three && picks.every((p) => talk.three.includes(p.id))) picks.sort((a, b) => talk.three.indexOf(a.id) - talk.three.indexOf(b.id));
  const why = new Map(picks.map((p) => [talk.seen.get(p.id), p.why])), list = picks.length ? await recheck(picks.map((p) => p.id)) : [];
  if (picks.length && !list.length && talk.finds < MAX_FIND) return { error: "그사이 자리가 참. 다른 것을 찾을 것" };
  const lack = name === "answer" && list.length && talk.lack;
  if (list.length && !lack) mark("결과", list.map((c) => { const { when, name } = pack(c).label; return `${when} ${name}`; }).join(" / "));  // 못 찾았을 때는 남기지 않는다
  if (!list.length) showNone();
  else if (name === "suggest_change") {
    [talk.offer] = talk.list = list.slice(0, 1);
    showOffer();
  } else {
    const whyOf = (c) => [...why].find(([k]) => k.date === c.date && (k.slot?.venue === c.slot?.venue) && k.program?.id === c.program?.id && k.visit?.name === c.visit?.name)?.[1];
    const made = list.map((c) => ({ ...c, why: safeWhy(whyOf(c), talk.missed) }));
    if (lack) { talk.held = made.map((c) => ({ ...c, why: "다른 나들이", miss: talk.missed })); talk.list = []; showLack(); }
    else { talk.list = made; showResult(); remember(); }
  }
  return null;
}

async function callAI() {
  const res = await fetch(ASK, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ contents: talk.contents, ...(talk.again && talk.contents.length === 1 && { again: true }) }), signal: until(60000) });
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
    if (talk === mine && mine.first) keepFirst(mine);
    else if (talk === mine) drawTalk(ART.find + '<h2 class="big">지금은 제가<br>찾을 수 없어요</h2><p class="sub">둘러보기에서 날짜랑 종류를 고르면 바로 볼 수 있어요.</p>', `<button type="button" class="go" data-browse>직접 둘러보기</button>${seenBtn()}`);
  } finally {
    if (talk === mine) $("talk-go").disabled = false;
  }
}
// 지금까지 부모가 한 말. 되물은 것과 그 답도 처음 말에 붙여 한 번에 읽게 한다. 기억해 둔 답에는 대화가 없어 함께 기억해 둔 말을 쓴다.
function saidSoFar(t) {
  if (!t.contents) return t.said || [`부모의 말: ${t.text}`];
  return [t.contents[0].parts[0].text, ...t.contents.flatMap((c) => c.parts).flatMap((p) => (p.functionCall?.name === "ask_parent" ? [`되물은 말: ${p.functionCall.args.question}`] : p.text?.startsWith("부모의 답: ") ? [p.text] : []))];
}
// "다르게 알아들었어요"를 누르면 같은 말을 더 꼼꼼한 AI가 한 번 다시 읽는다. 뜻을 읽는 첫 단계만 맡기고 나머지는 하던 대로 한다.
function readAgain() {
  const first = talk;
  if (!first?.contents || first.again || $("talk-go").disabled) return;
  if (down) return nudge();
  talk = { text: first.text, ask: first.ask, contents: [{ role: "user", parts: [{ text: saidSoFar(first).join("\n") }] }], seen: new Map(), steps: [], finds: 0, calls: 0, asked: first.asked, trial: first.trial, home: first.home, shown: first.shown, prev: first.prev, again: true, first, before: first.cond };
  step("다시 확인하는 중");
  run();
}
// 다시 읽지 못하면 처음 찾은 결과를 그대로 보여 준다.
function keepFirst(mine) {
  talk = mine.first;
  talk.again = talk.kept = true;
  $("talk-go").disabled = false;
  talk.show("다시 읽지 못해서 처음 찾은 결과를 그대로 보여 줘요.");
}
// 전화번호와 이메일은 보내기 전에 지운다.
const clean = (text) => text.replace(/[\w.+-]+@[\w.-]+/g, "").replace(/\d{2,3}[-\s.]?\d{3,4}[-\s.]?\d{4}/g, "").trim().slice(0, 200);
const MD = (iso) => { const p = parts(iso); return `${p.m}월 ${p.d}일`; };
// 찾을 수 없는 먼 날을 말했으면 AI를 부르지 않고 찾을 수 있는 날을 알려 준다. 앞에서 한 말은 두었다가 답과 함께 보낸다.
function showFar() {
  const sundays = data.days.filter((d) => parts(d).w === "일").slice(0, 2), week = (sun) => [data.days[data.days.indexOf(sun) - 1], sun].filter(Boolean);
  const say = sundays.map((s, i) => `${["이번", "다음"][i]} 주말(${week(s).map(MD).join(", ")})`);
  talk.show = showFar;
  drawTalk(`${ART.find}<h2 class="big">그날은 아직<br>못 찾아요</h2><p class="sub">${esc(`${MD(data.days[0])}부터 ${MD(data.days.at(-1))}까지 찾을 수 있어요. 언제 갈까요?`)}</p>`, `<div class="picks big">${say.map((c) => `<button type="button" data-say="${esc(c)}">${esc(c)}</button>`).join("")}</div>`);
  boxDock("다른 날 적기");
  $("talk-text").value = "";
}
function askFor(raw) {
  const text = clean(raw);
  if (!text || !data || $("talk-go").disabled) return;
  const far = tooFar(text, data.days[0], data.days.at(-1));
  if (talk?.waiting) {
    if (far) { mark("보냄", text); return showFar(); }
    talk.waiting = false;
    talk.days = null;
    if (talk.far) { talk.far = false; talk.contents[0].parts[0].text += `\n되물은 말: 그날은 아직 찾을 수 없음. 언제 갈까요?\n부모의 답: ${text}`; }
    else talk.contents.at(-1).parts.push({ text: `부모의 답: ${text}` });
  } else {
    const prev = talk?.retry ? talk : null, held = trial || prev?.trial || null;
    if (prev) prev.retry = false;
    const home = held || (prev?.cond && { ...prev.cond.family, guessed: prev.cond.guessed }) || (example ? heardKids() : family), shown = prev ? [...(prev.shown || []), ...shownOf(prev)] : [];
    const about = `(저장해 둔 아이 정보: ${home ? '있음. 나이를 묻지 않는다. "5살"처럼 말했으면 age에 그대로 넣어 찾는다' : "없음"})`;
    const lines = prev ? [...saidSoFar(prev).join("\n").split("\n").filter((l) => !/^\(|^이미 보여 준 곳: /.test(l)), `이미 보여 준 곳: ${shown.map((s) => `${s.name}(${s.kind})`).join(", ")}`, `부모가 마음에 안 들어 하며 더 한 말: ${text}`,
      `(이미 보여 준 곳은 코드가 뺀다. 더 한 말이 앞의 말과 다르면 더 한 말을 따르고, 나머지 조건은 앞의 말 그대로 둔다. ${/다른\s*(종류|거|것|체험|활동)/.test(text) ? "보여 준 곳의 종류를 less에 넣는다" : "보여 준 곳의 종류를 싫어한다고 짐작하지 않는다"}${/다른\s*(날|주|요일)/.test(text) ? ". 앞에서 말한 날은 싫다는 뜻이다. 원하는 날을 말했으면 그날로 찾고, 말하지 않았으면 언제가 좋은지 ask_parent로 묻는다" : ""})`] : [`부모의 말: ${text}`];
    talk = { text: prev ? `${prev.text} ${text}` : text, ask: held?.not ? trip?.ask || "" : prev?.ask, contents: [{ role: "user", parts: [{ text: [...lines, about].join("\n") }] }], seen: new Map(), steps: [], finds: 0, calls: 0, asked: false, trial: held, home, shown, prev };
  }
  mark("보냄", text);
  if (far) { talk.waiting = talk.far = true; return showFar(); }
  step("말을 이해하는 중");
  run();
}
// 말을 보내면 찾는 화면으로 넘어간다. 보낸 말은 그 화면 위에 한 줄로 남긴다.
function sayIt(raw) {
  const text = asked(clean(raw)), tell = (t) => setTimeout(() => { $("talk-mic-note").textContent = t; });  // 마이크 안내가 지워진 다음에 적는다
  if (!data) return;
  // 인터넷이 끊긴 동안에는 AI를 부르지 않고 끊김 줄을 흔들어 알린다.
  if (down) return nudge();
  // 찾는 동안에 보낸 말은 지우지 않고 그대로 둔다.
  if ($("talk-go").disabled) return tell("아직 찾고 있어요. 끝나면 다시 보내 줘요.");
  // 빈칸으로 누르면 무엇을 적을지 알려 준다.
  if (!text) { $("talk-text").focus(); return tell("가고 싶은 날이랑 아이 나이를 적어 줘요."); }
  sawNote();
  $("talk-text").value = "";
  // 정해 둔 나들이를 못 가게 됐다는 말은 새로 찾지 않고 그 나들이부터 챙긴다.
  if (talk?.moving && !trial) return moveSay(text);
  if (!trial && !talk?.waiting && !talk?.retry && heldSay(text)) return;
  titleTalk(trial?.not || talk?.trial?.not ? "내 나들이 바꾸기" : titleOf(`${talk?.waiting || talk?.retry ? talk.text : ""} ${text}`));
  if (stack.at(-1)?.name !== "talk") open({ name: "talk" });
  askFor(text);
}
// 찾는 화면을 떠나면 찾던 것을 그만둔다.
function endTalk() {
  talk = null;
  clearTimeout(slowT);
  try { const l = JSON.parse(sessionStorage.getItem(LAST)); if (l) sessionStorage.setItem(LAST, JSON.stringify({ ...l, open: false })); } catch { /* 기억 없이 계속 */ }
  boxHome();
  busy(false);
  paint("");
  if (data) showQuick();
  $("talk-text").value = "";
  $("talk-go").disabled = false;
}
$("talk-form").onsubmit = (e) => { e.preventDefault(); sayIt($("talk-text").value); };
$("talk-text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); const f = $("talk-form"); if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event("submit", { cancelable: true })); } };
// 예문 칩은 완성된 문장이라 누르면 바로 찾는다.
$("talk-quick").onclick = (e) => { 
  const q = quicks[e.target.closest("[data-q]")?.dataset.q];
  if (!q) return;
  if (q.tab) return goTab(q.tab);
  if (q.it) return open({ name: "detail", ...q.it });
  // 비나 눈이 올 때는 야외인 곳을 빼고 찾는다.
  if (q.dry) trial = { ...family, dry: true };
  sayIt(q.ask);
  trial = null;
};
$("talk-last").onclick = () => showLast();
$("scr-talk").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !talk) return;
  const { say: text, offer, pick } = b.dataset;
  if (text) sayIt(text);
  if (b.dataset.move) return moveBy(b.dataset.move);
  if (pick !== undefined && !talk.list[pick].gone) openFrom(b, { name: "detail", ...talk.list[pick] });
  if (offer === "yes") { const c = still(talk.offer); if (c) open({ name: "detail", ...c }); else showNone(); }
  if (offer === "no") showNone();
  // 조건이 다르면 홈으로 돌아가 하던 말을 고쳐 쓴다.
  if (b.dataset.edit !== undefined) { const said = talk.text; after = () => { $("talk-text").value = said; $("talk-text").focus(); }; back(); }
  if (b.dataset.again !== undefined) readAgain();
  if (b.dataset.retry !== undefined) askWhy();
  if (b.dataset.instead !== undefined) showInstead();
  if (b.dataset.seen !== undefined) showSeen();
  if (b.dataset.browse !== undefined) leave(() => goTab("find"));
});
