// 막혔을 때 다시 찾는 규칙. AI 없이 화면이 바로 쓰고, 말로 물어볼 때는 AI가 이 가운데 하나를 고른다.
// 자리 수와 나이, 규정은 모두 app.js의 matches와 checks로 확인한 것만 내보낸다.
const TURN = 10;  // 어른이 한 명일 때 앞 체험이 끝나고 다음 체험까지 둘 시간(분)
const toMinutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

// 조건을 잠깐 바꿔서 찾는다.
function withFamily(f, find) {
  const old = family;
  family = f;
  try { return find(); } finally { family = old; }
}
const seatsOn = (d, venues, f = family) => withFamily(f, () => matches(d).filter((s) => !venues.length || venues.includes(s.venue)));

// 아이를 두 무리로 나눠 가는 방법. 어른이 둘이면 같은 때에, 한 명이면 겹치지 않게 차례로 간다.
function splitPlan(d) {
  const { kids } = family, adults = family.people - kids.length;
  if (kids.length < 2 || adults < 1) return null;
  let best = null;
  for (let mask = 1; mask < 2 ** kids.length - 1; mask += 2) {
    const [a, b] = [kids.filter((_, i) => mask >> i & 1), kids.filter((_, i) => !(mask >> i & 1))];
    const families = [{ ...family, kids: a, people: a.length + 1 }, { ...family, kids: b, people: b.length + Math.max(adults - 1, 1) }];
    const [first, second] = families.map((f) => seatsOn(d, [], f));
    for (const x of first) for (const y of second) {
      const near = x.place === y.place, [from, to] = x.start <= y.start ? [x, y] : [y, x], gap = toMinutes(to.start) - toMinutes(from.end);
      if (x === y || adults === 1 && (!near || gap < TURN)) continue;
      const score = (near ? 0 : 10000) + (adults === 1 ? gap : Math.abs(toMinutes(x.start) - toMinutes(y.start)) * 10 + toMinutes(from.start) / 100);
      if (!best || score < best.score) best = { score, date: d, adults, parts: [{ slot: x, family: families[0] }, { slot: y, family: families[1] }].sort((p, q) => p.slot.start.localeCompare(q.slot.start)) };
    }
  }
  return best;
}
const splitNote = (p) => (p.adults > 1 ? `어른 ${p.adults}명이 나눠서 함께 가요.` : "어른이 한 명이면 앞 체험이 끝난 뒤 다음 체험으로 가요. 그동안 다른 아이가 함께 기다릴 수 있는지는 시설에 확인해 주세요.");
const splitRows = (p) => p.parts.map(({ slot, family: f }) => withFamily(f, () => row(slot.remaining, "자리", course(slot.name)[0], `${names(f.kids)} · ${slot.start}~${slot.end}`, slot.url, "신청", verdict(slot)))).join("");

// 조건 하나만 바꾸면 되는 자리. venues를 주면 그곳만 본다.
function relaxPlans(d, venues = []) {
  const out = [], add = (say, date, slot) => { if (slot && !out.some((o) => o.slot === slot)) out.push({ say, date, slot }); };
  if (family.time !== "any") add(family.time === "am" ? "같은 날 오후도 괜찮으면" : "같은 날 오전도 괜찮으면", d, seatsOn(d, venues, { ...family, time: "any" })[0]);
  const away = (x) => Math.abs(Date.parse(x) - Date.parse(d)), near = data.days.filter((x) => x !== d && seatsOn(x, venues).length).sort((a, b) => away(a) - away(b));
  const same = near.find((x) => weekend(x) === weekend(d)), other = near.find((x) => weekend(x) !== weekend(d));
  if (same) add(weekend(d) ? "다른 주말도 괜찮으면" : "다른 평일도 괜찮으면", same, seatsOn(same, venues)[0]);
  if (other) add(weekend(d) ? "평일도 괜찮으면" : "주말도 괜찮으면", other, seatsOn(other, venues)[0]);
  return out;
}
const relaxRow = (o) => row(o.slot.remaining, "자리", `${o.say} ${short(o.date)}`, `${o.slot.name} · ${o.slot.start}~${o.slot.end}`, o.slot.url, "신청", verdict(o.slot));

// 고른 날에 모두 함께 갈 자리가 없을 때 첫 카드에 붙인다.
function plansHtml(d) {
  const split = splitPlan(d), relax = relaxPlans(d);
  return (split ? `<h3>나눠서 들어가면 갈 수 있어요</h3><p class="sub">${esc(splitNote(split))}</p><ul class="plans">${splitRows(split)}</ul>` : "")
    + (relax.length ? `<h3>하나만 바꾸면 자리가 있어요</h3><ul class="plans">${relax.map(relaxRow).join("")}</ul>` : "");
}
// 꼭 그곳에 가고 싶을 때를 위한 같은 곳의 다른 날
function samePlaceHtml(src, d) {
  const list = src?.venue ? relaxPlans(d, [src.venue]).filter((o) => o.date !== d).slice(0, 2) : [];
  return list.length ? `<p>꼭 이곳이면 다른 날에 자리가 있어요.</p><ul>${list.map(relaxRow).join("")}</ul>` : "";
}
