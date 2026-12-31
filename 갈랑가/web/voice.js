// 마이크로 적기. 브라우저의 음성 인식으로 말을 글자로 바꿔 입력칸에 넣는다. 부모가 보고 고친 뒤 찾기를 눌러야 AI로 간다.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_FAIL = {
  "not-allowed": "마이크를 쓸 수 없어요. 브라우저 주소창에서 마이크를 허용하고 다시 눌러 줘요.",
  "service-not-allowed": "이 브라우저에서는 말을 못 들어요. 크롬에서 열거나 글자로 적어 줘요.",
  "language-not-supported": "이 브라우저에서는 한국어를 못 들어요. 크롬에서 열거나 글자로 적어 줘요.",
  "audio-capture": "마이크를 못 찾았어요. 연결됐는지 봐 줘요.",
  "no-speech": "말이 안 들렸어요. 버튼을 누르고 다시 말해 줘요.",
  network: "지금은 말을 못 들어요. 인터넷을 확인하거나 글자로 적어 줘요.",
};
const HUSH = 9000;  // 이만큼 조용하면 말을 마친 것으로 본다
const TRIES = 4;  // 되묻는 화면에서 바로 다시 누르면 앞 듣기가 덜 끝나 못 켜질 수 있다
const DONE = "맞게 적혔는지 보고 보내기를 눌러 줘요.";
// 안드로이드 크롬은 계속 듣기를 켜면 같은 말이 겹쳐 적힐 수 있다. 켜지 않고, 끊길 때마다 다시 켜서 이어 붙인다.
const ANDROID = /Android/.test(navigator.userAgent);
// 말로 적을 수 있는 칸은 둘이다. 홈의 찾기와 내 나들이의 달라진 것 적기. spot은 지금 듣는 칸이다.
const SPOTS = [{ text: "talk-text", mic: "talk-mic", note: "talk-mic-note", form: "talk-form" }, { text: "trip-text", mic: "trip-mic", note: "trip-mic-note", form: "trip-form" }];
let spot = SPOTS[0];
let mic = null, quiet = 0, hush = 0;
let closing = null;  // 끄라고 했지만 아직 완전히 끝나지 않은 앞 인식. 이것이 끝나기 전에 새로 시작하면 크롬이 바로 끊는다.
// 아이폰은 크롬이나 카카오톡 같은 다른 앱 안에서 이 음성 인식을 쓸 수 없다. 대신 어디서나 되는 키보드의 받아쓰기로 이어 준다.
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SAFARI = /Version\/[\d.]+.* Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|KAKAOTALK|NAVER|Instagram|FBA[NV]|Line\//i.test(navigator.userAgent);
const KEYBOARD = "키보드에 있는 마이크를 누르고 말해 줘요. 안 보이면 설정 > 일반 > 키보드에서 받아쓰기를 켜요.";
let useKeyboard = APPLE && (!Speech || !SAFARI);

const micSays = (text) => { $(spot.note).textContent = text; };
function micOff(note = "") {
  const old = mic;
  mic = null;
  if (old) { if (old.live) closing = old; old.abort(); }
  clearTimeout(quiet);
  clearTimeout(hush);
  $(spot.text).classList.remove("soft");
  $(spot.mic).textContent = "마이크로 말하기";
  $(spot.mic).classList.remove("on", "wait");
  micSays(note);
}
function micOn() {
  // 누른 순간에 불러야 키보드가 올라온다. 이미 초점이 있으면 focus가 아무 일도 하지 않으므로 한 번 뗐다가 다시 준다.
  if (useKeyboard) { $(spot.text).blur(); $(spot.text).focus(); return micSays(KEYBOARD); }
  if (!Speech) return micSays(MIC_FAIL["service-not-allowed"]);
  const box = $(spot.text), before = box.value.trim(), me = new Speech();
  let kept = "", heard = "", fail = "", tries = 0, redo = false, last = 0;  // kept: 끊기기 전까지 들은 말, last: 마지막으로 말이 들린 때
  const all = () => `${kept} ${heard}`.trim();
  const listen = () => { last = Date.now(); clearTimeout(hush); hush = setTimeout(() => { if (mic === me) micStop(); }, HUSH); };
  me.lang = "ko-KR";
  me.interimResults = true;
  me.continuous = !ANDROID;
  me.said = () => !!all();
  me.onstart = () => {
    me.live = true;
    if (mic !== me || me.done) return;
    // 실제로 들을 수 있을 때부터 듣는 중으로 보인다.
    $(spot.mic).classList.remove("wait");
    $(spot.mic).classList.add("on");
    if (last) return;  // 이어 듣는 중이면 조용한 시간을 처음부터 다시 세지 않는다
    listen();
    micSays("듣고 있어요. 다 말하면 네모를 눌러 줘요.");
    // 3초 동안 아무 말도 들리지 않으면 한 번 더 알린다.
    clearTimeout(quiet);
    quiet = setTimeout(() => { if (mic === me && !all()) micSays("편하게 말해 줘요. 듣고 있어요."); }, 3000);
  };
  // 글자가 늦게 나와도 말소리가 들리면 조용한 것이 아니다.
  me.onspeechstart = me.onspeechend = () => { if (mic === me && !me.done) listen(); };
  me.onresult = (e) => {
    if (mic !== me) return;
    const now = [...e.results].map((r) => r[0].transcript.trim()).join(" ").trim();
    if (now !== heard && !me.done) listen();
    heard = now;
    const text = `${before} ${all()}`.trim();
    box.value = text.slice(0, box.maxLength);
    // 아직 확정되지 않은 글자가 있으면 흐리게, 확정되면 진하게 보인다.
    box.classList.toggle("soft", [...e.results].some((r) => r.isFinal === false));
    if (text.length >= box.maxLength && !me.done) micStop();  // 칸이 다 차면 더 듣지 않는다
  };
  me.onerror = (e) => {
    if (e.error === "no-speech") return;  // 조용해서 끊긴 것이다. 9초가 안 됐으면 onend에서 다시 켠다
    // 이어 듣기를 막는 브라우저에서는 들은 데까지로 마친다.
    if (last && ["not-allowed", "service-not-allowed"].includes(e.error)) { me.done = true; return; }
    if (APPLE && ["service-not-allowed", "language-not-supported"].includes(e.error)) { useKeyboard = true; fail = "여기서는 바로 듣지 못해요. 입력칸을 눌러 줘요. " + KEYBOARD; return; }
    // 앞 인식이 덜 끝나 끊긴 것이면 잠깐 뒤에 다시 켠다.
    if (e.error === "aborted" && mic === me && tries < TRIES) { redo = true; return; }
    fail = MIC_FAIL[e.error] || "듣다가 멈췄어요. 다시 누르거나 글자로 적어 줘요.";
  };
  me.onend = () => {
    me.live = false;
    if (closing === me) closing = null;
    if (mic !== me) return;
    kept = all(), heard = "";
    if (redo && !me.done) { redo = false; tries++; return void setTimeout(begin, 300); }
    // 브라우저가 먼저 끊었으면 다시 켜서 이어 듣는다.
    if (!fail && !me.done && last && Date.now() - last < HUSH) return void setTimeout(begin, 200);
    mic = null;  // 이미 끝났으므로 다시 끊지 않는다
    micOff(fail || (kept ? DONE : MIC_FAIL["no-speech"]));
  };
  // 켜지 못하면 잠깐 뒤에 몇 번 더 해 본다.
  const begin = () => {
    if (mic !== me) return;
    try { me.start(); } catch { if (tries >= TRIES) return micOff(kept ? DONE : "마이크를 못 켰어요. 글자로 적어 줘요."); tries++; setTimeout(begin, 300); }
  };
  mic = me;
  $(spot.mic).textContent = "그만 듣기";
  $(spot.mic).classList.add("wait");
  micSays("마이크를 켜고 있어요. 물어보면 허용을 눌러 줘요.");
  // 아이폰과 아이패드는 버튼을 누른 순간에 바로 켜야 한다. 기다렸다 켜면 막는다.
  if (APPLE) { closing = null; return begin(); }
  // 앞 인식이 끝나기를 기다렸다가 시작한다. 5초가 지나도 안 끝나면 그냥 시작한다.
  const since = Date.now(), wait = () => (closing && Date.now() - since < 5000 ? setTimeout(wait, 50) : (closing = null, begin()));
  wait();
}
// 그만 듣기는 들은 데까지 글자로 남긴다.
// 아직 듣기 시작 전이거나 다시 켜는 사이면 stop이 끝났다는 신호를 주지 않으므로 바로 끈다.
// 멈추라고 한 뒤 끝났다는 신호가 오지 않는 브라우저가 있어, 잠깐 기다렸다가 직접 끈다. 그래야 다음에 다시 켤 수 있다.
function micStop() {
  const me = mic, end = () => micOff(me.said() ? DONE : "");
  if (!me.live) return end();
  me.done = true;
  me.stop();
  // 끝나기를 기다리는 동안에도 화면은 바로 꺼진 것으로 보인다.
  $(spot.mic).textContent = "마이크로 말하기";
  $(spot.mic).classList.remove("on", "wait");
  micSays(me.said() ? DONE : "");
  setTimeout(() => { if (mic === me) end(); }, 1500);
}
// 끝나는 중에 누르면 다시 켜려는 것이다. 무시하지 않고 앞 인식을 정리한 뒤 새로 켠다.
for (const s of SPOTS) $(s.mic).onclick = () => {
  if (mic && !mic.done && spot === s) return micStop();
  if (mic) micOff();  // 다른 칸에서 듣던 것도 끄고 옮겨 온다
  spot = s;
  micOn();
};
// 직접 고치거나 다른 버튼을 누르면 늦게 온 음성이 덮어쓰지 않게 끈다.
for (const s of SPOTS) $(s.text).addEventListener("input", () => { if (mic && spot === s) micOff(); });
for (const s of SPOTS) $(s.form).addEventListener("submit", () => { if (spot === s) micOff(); }, true);  // 보내면서 칸을 비우기 전에 먼저 끈다
for (const id of ["talk-quick", "talk-out", "talk-foot", "tabs", "trip-now"]) $(id).addEventListener("click", (e) => { if (mic && e.target.closest("button")) micOff(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && mic) micOff(); });
