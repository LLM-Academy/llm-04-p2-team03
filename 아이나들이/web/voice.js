// 마이크로 적기. 브라우저의 음성 인식으로 말을 글자로 바꿔 입력칸에 넣는다. 부모가 보고 고친 뒤 찾기를 눌러야 AI로 간다.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_FAIL = {
  "not-allowed": "마이크를 쓸 수 없어요. 브라우저 주소창에서 마이크를 허용한 뒤 다시 눌러 주세요.",
  "service-not-allowed": "이 브라우저에서는 음성 입력을 쓸 수 없어요. 크롬에서 열거나 글자로 적어 주세요.",
  "language-not-supported": "이 브라우저에서는 한국어 음성 입력을 쓸 수 없어요. 크롬에서 열거나 글자로 적어 주세요.",
  "audio-capture": "마이크를 찾지 못했어요. 마이크가 연결됐는지 확인해 주세요.",
  "no-speech": "말이 들리지 않았어요. 버튼을 누르고 다시 말해 주세요.",
  network: "음성 인식에 연결하지 못했어요. 인터넷을 확인하거나 글자로 적어 주세요.",
};
let mic = null;
// 아이폰은 크롬이나 카카오톡 같은 다른 앱 안에서 이 음성 인식을 쓸 수 없다. 대신 어디서나 되는 키보드의 받아쓰기로 이어 준다.
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SAFARI = /Version\/[\d.]+.* Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|KAKAOTALK|NAVER|Instagram|FBA[NV]|Line\//i.test(navigator.userAgent);
const KEYBOARD = "키보드에 있는 마이크를 누르고 말해 주세요. 마이크가 안 보이면 아이폰 설정 > 일반 > 키보드에서 받아쓰기를 켜 주세요.";
let useKeyboard = APPLE && (!Speech || !SAFARI);

const micSays = (text) => { $("talk-mic-note").textContent = text; };
function micOff(note = "") {
  const old = mic;
  mic = null;
  old?.abort();
  $("talk-mic").textContent = "마이크로 말하기";
  $("talk-mic").classList.remove("on");
  micSays(note);
}
function micOn() {
  if (useKeyboard) { $("talk-text").focus(); return micSays(KEYBOARD); }  // 누른 순간에 불러야 키보드가 올라온다
  if (!Speech) return micSays(MIC_FAIL["service-not-allowed"]);
  const box = $("talk-text"), before = box.value.trim(), me = new Speech();
  let heard = "", fail = "";
  me.lang = "ko-KR";
  me.interimResults = true;
  me.onstart = () => { if (mic === me) micSays("듣고 있어요. 말을 마치면 글자로 들어가요."); };
  me.onresult = (e) => {
    if (mic !== me) return;
    heard = [...e.results].map((r) => r[0].transcript).join("").trim();
    box.value = `${before} ${heard}`.trim().slice(0, box.maxLength);
  };
  me.onerror = (e) => {
    if (APPLE && ["service-not-allowed", "language-not-supported"].includes(e.error)) { useKeyboard = true; fail = "여기서는 바로 듣지 못해요. 입력칸을 누르고 " + KEYBOARD; return; }
    fail = MIC_FAIL[e.error] || "음성 입력이 멈췄어요. 다시 누르거나 글자로 적어 주세요.";
  };
  me.onend = () => { if (mic === me) micOff(fail || (heard ? "맞게 적혔는지 보고 찾기를 눌러 주세요." : MIC_FAIL["no-speech"])); };
  mic = me;
  $("talk-mic").textContent = "그만 듣기";
  $("talk-mic").classList.add("on");
  micSays("마이크를 켜는 중이에요. 물어보면 허용을 눌러 주세요.");
  try { me.start(); } catch { micOff("음성 입력을 켜지 못했어요. 글자로 적어 주세요."); }
}
// 그만 듣기는 들은 데까지 글자로 남긴다.
$("talk-mic").onclick = () => (mic ? mic.stop() : micOn());
// 직접 고치거나 다른 버튼을 누르면 늦게 온 음성이 덮어쓰지 않게 끈다.
$("talk-text").addEventListener("input", () => { if (mic) micOff(); });
$("talk-form").addEventListener("submit", () => micOff());
for (const id of ["talk-quick", "talk-out"]) $(id).addEventListener("click", (e) => { if (mic && e.target.closest("button")) micOff(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && mic) micOff(); });
