// Supabase 함수. 한 번 부르면 장소 하나를 읽어 kids_slots에 쌓는다. 예: POST {"venue": "kiumtteul"}
// 한 번에 150초까지라 장소마다 따로 부른다. 예약 실행은 ../../schema.sql에 있다.
import { read, VENUES } from "./read.ts";

const env = (name: string) => Deno.env.get(name) ?? "";

// Supabase가 함수에 넣어 주는 키로 데이터베이스를 부른다. 키를 따로 적거나 응답에 싣지 않는다.
function db(path: string, body: unknown) {
  const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default, old = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(key ? { apikey: key } : { apikey: old, Authorization: `Bearer ${old}` }) },
  });
}

const kept = { at: 0, text: "" };  // 화면이 몰려도 데이터베이스는 30초에 한 번만 읽는다

Deno.serve(async (req) => {
  // 화면이 읽는 지금 빈자리. 누리집에 공개된 자리 수뿐이라 누구나 읽을 수 있고, 예약 사이트에는 접속하지 않는다.
  if (req.method === "GET") {
    if (Date.now() - kept.at > 30000) {
      const now = await db("rpc/kids_now", {});
      if (!now.ok) return new Response("잠시 뒤에 다시", { status: 502, headers: { "Access-Control-Allow-Origin": "*" } });
      kept.text = await now.text(), kept.at = Date.now();
    }
    return new Response(kept.text, { headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" } });
  }
  // 예약 실행만 부를 수 있다. 아무나 불러 예약 사이트에 요청이 몰리지 않게 막는다.
  const pass = await db("rpc/kids_key_ok", { given: req.headers.get("x-watch-key") ?? "" });
  if (!pass.ok || (await pass.json()) !== true) return new Response("거절", { status: 401 });
  const { venue } = await req.json().catch(() => ({}));
  if (!VENUES.includes(venue)) return new Response("모르는 장소", { status: 400 });
  const checked_at = new Date().toISOString(), started = Date.now(), region = env("SB_REGION");
  const seconds = () => Math.round((Date.now() - started) / 1000);
  try {
    // 요청을 줄이려고, 그날 남은 자리 합계가 바뀌었거나 회차를 연 지 오래된 날(주말 30분, 평일 2시간)만 회차를 연다.
    const res0 = await db("rpc/kids_opened", { v: venue });
    if (!res0.ok) throw new Error(`기록 읽기 실패 ${res0.status}`);
    const known = new Map((await res0.json()).map((k: { date: string; total: number; at: string }) => [k.date, k]));
    const open = (date: string, left: number) => {
      const k = known.get(date) as { total: number; at: string } | undefined, day = new Date(date + "T00:00:00Z").getUTCDay();
      return !k || k.total !== left || started - Date.parse(k.at) > (day % 6 ? 118 : 28) * 60000;
    };
    const rows = (await read(venue, undefined, open)).map((r) => ({ ...r, checked_at }));
    const res = await db("kids_slots", rows);
    if (!res.ok) throw new Error(`저장 실패 ${res.status}`);
    return Response.json({ venue, region, rows: rows.length, seconds: seconds() });
  } catch (e) {
    return Response.json({ venue, region, seconds: seconds(), error: e instanceof Error ? e.message : "오류" }, { status: 502 });
  }
});
