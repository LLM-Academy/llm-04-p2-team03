// 인터뷰 링크(?utm_source=interview)로 열었을 때만 접속, 보냄, 결과, 정함 시각을 서버에 남긴다.
// 보내는 것은 아무렇게나 만든 방문 번호와 네 낱말 가운데 하나뿐이다. 부모의 말, 아이 나이, 고른 곳은 보내지 않는다. 시각은 서버가 적는다.
const USE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:8791" : "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-use";
const VISIT = "gwangju-kids-visit", interview = new URLSearchParams(location.search).get("utm_source") === "interview";
let visit = "";
if (interview) try { visit = sessionStorage.getItem(VISIT) || ""; } catch { /* 기억 없이 계속 */ }

function mark(what) {
  if (!interview) return;
  if (!visit) {
    visit = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem(VISIT, visit); } catch { /* 기억 없이 계속 */ }
  }
  // 남기지 못해도 화면은 그대로 쓴다. 다른 누리집으로 넘어가도 끝까지 보낸다.
  fetch(USE, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ visit, what }), keepalive: true }).catch(() => {});
}
// 휴대폰 하나로 여러 분이 이어서 쓸 때, 내 정보를 지우면 다음 분은 새 방문으로 센다.
function forgetVisit() {
  visit = "";
  try { sessionStorage.removeItem(VISIT); } catch { /* 없으면 그만 */ }
}
if (!visit) mark("접속");  // 새로고침은 같은 방문이라 다시 남기지 않는다
