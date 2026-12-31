// Supabase 함수. 인터뷰 링크로 연 화면(web/use.js)이 보낸 접속, 보냄, 결과, 정함의 시각과 내용(적은 말, 추천받은 곳, 정한 곳)을 kids_use에 남긴다.
// 다른 것은 받아도 버린다. 1월 8일 발표가 끝나면 더 받지 않고, 남긴 것은 use.sql의 예약이 지운다.
const WHAT = ["접속", "보냄", "결과", "정함"], END = Date.parse("2027-01-09T00:00:00+09:00"), PER_DAY = 2000;
const env = (name: string) => Deno.env.get(name) ?? "";
const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" };
const reply = (status: number) => new Response(null, { status, headers });

// 누구나 부를 수 있어 하루 횟수를 막는다. 함수가 새로 켜지면 다시 센다.
let today = "", total = 0;

Deno.serve(async (req) => {
  const at = new Date().toISOString();
  if (req.method === "OPTIONS") return reply(204);
  if (req.method !== "POST") return reply(405);
  if (Date.parse(at) >= END) return reply(410);
  const raw = await req.text();
  if (raw.length > 1200) return reply(413);
  let visit: unknown, what: unknown, note: unknown;
  try { ({ visit, what, note } = JSON.parse(raw)); } catch { return reply(400); }
  if (typeof visit !== "string" || !/^[0-9a-f]{32}$/.test(visit) || typeof what !== "string" || !WHAT.includes(what) || (note !== undefined && (typeof note !== "string" || note.length > 500))) return reply(400);
  if (at.slice(0, 10) !== today) { today = at.slice(0, 10); total = 0; }
  if (++total > PER_DAY) return reply(429);
  // Supabase가 함수에 넣어 주는 키로 저장한다. kids-watch와 같은 방식이다.
  const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default, old = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/kids_use`, {
    method: "POST", body: JSON.stringify({ visit, what, at, note: note || null }),
    headers: { "Content-Type": "application/json", ...(key ? { apikey: key } : { apikey: old, Authorization: `Bearer ${old}` }) },
  });
  if (!res.ok) console.error("저장 실패", res.status);
  return reply(res.ok ? 204 : 502);
});
