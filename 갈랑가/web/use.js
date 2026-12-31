// 인터뷰 링크(?utm_source=interview)로 열었을 때만 접속, 보냄, 결과, 정함을 서버에 남긴다. 시각은 서버가 적는다.
// 말로 찾기에 적은 말(전화번호와 이메일은 지운 것), 추천받은 곳, 정한 곳을 함께 보낸다. 저장해 둔 아이 정보와 내 나들이에 적은 말은 보내지 않는다.
const USE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:8791" : "https://yvpyfujsgappkvtyyvnq.supabase.co/functions/v1/kids-use";
const VISIT = "gwangju-kids-visit", interview = new URLSearchParams(location.search).get("utm_source") === "interview";
let visit = "";
if (interview) try { visit = sessionStorage.getItem(VISIT) || ""; } catch { /* 기억 없이 계속 */ }

function mark(what, note = "") {
  if (!interview) return;
  if (!visit) {
    visit = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem(VISIT, visit); } catch { /* 기억 없이 계속 */ }
  }
  // 남기지 못해도 화면은 그대로 쓴다. 다른 누리집으로 넘어가도 끝까지 보낸다.
  fetch(USE, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ visit, what, note: note.slice(0, 500) }), keepalive: true }).catch(() => {});
}
// 휴대폰 하나로 여러 분이 이어서 쓸 때, 내 정보를 지우면 다음 분은 새 방문으로 센다.
function forgetVisit() {
  visit = "";
  try { sessionStorage.removeItem(VISIT); } catch { /* 없으면 그만 */ }
}
if (interview) document.getElementById("kept-note").hidden = false;  // 적기 전에 저장한다고 알린다
if (!visit) mark("접속");  // 새로고침은 같은 방문이라 다시 남기지 않는다
