# Supabase: 10분마다 빈자리 읽기

시청, 빛고을 8종, 키움뜰의 빈자리를 브라우저 없이 읽는다. 2026-12-28에 서울 지역 무료 프로젝트에 올렸고 [화면](../../web/app.js)이 이 자리를 읽는다. 나머지 자료는 [깃허브 자동 실행](../../../.github/workflows/kids-watch.yml)이나 PC에서 만든 `data.json`에서 온다.

화면은 함수 주소를 GET으로 불러 지금 빈자리만 받는다. 공개된 자리 수뿐이라 키가 없다. 응답이 없거나 `data.json`이 더 새것이면 `data.json`을 쓴다.

- `functions/kids-watch/read.ts`: 시청, 빛고을 8종, 키움뜰의 날짜와 회차를 읽는다
- `functions/kids-watch/index.ts`: POST는 장소 하나를 읽어 저장하고(예약 실행만), GET은 지금 빈자리를 준다
- `functions/kids-ask/index.ts`: 말로 찾기. 클로드와 구글 AI 키를 숨기고 말만 전한다. 부모의 말은 저장하지 않는다. 내 나들이(`web/trip.js`)에 적은 말도 여기서 읽는다(`trip`을 함께 보낼 때). AI가 답하지 못하면 화면이 낱말로 짐작한다. 부모가 "다르게 알아들었어요"를 누르면 `again`을 함께 보내고, 이때만 Sonnet 5.6이 같은 말을 한 번 다시 읽는다(한 사람 하루 5번, 모두 50번까지). PC에서 시험할 때는 `local.mjs`로 켠다
- `functions/kids-use/index.ts`: 인터뷰 링크로 연 화면(`web/use.js`)의 접속, 보냄, 결과, 정함 시각과 적은 말, 추천받은 곳, 정한 곳을 `kids_use`에 남긴다. 말에 적은 아이 나이도 함께 남는다. 못 찾았을 때는 결과를 남기지 않는다
- `use.sql`: `kids_use` 표, 방문마다 걸린 시간과 내용을 보는 `kids_use_time`, 1월 25일 밤 12시에 모두 지우는 예약. 시간은 Supabase SQL Editor에서 `select * from kids_use_time`으로 본다. 필요한 값은 지워지기 전에 옮겨 적는다
- `schema.sql`: 저장할 표와 10분마다 부르는 예약
- 달력은 10분마다 보고, 회차는 남은 자리 합계가 바뀐 날이나 오래된 날(주말 30분, 평일 2시간)만 연다. 취소와 신청이 겹쳐 합계가 같으면 그만큼 늦게 알 수 있다
- `compare.py`: 지금 프로그램과 결과를 맞춰 본다 (`갈랑가/agent`에서 `..\..\.venv\Scripts\python supabase\compare.py kiumtteul`)

## 아직 없는 것

도서관·빛누리 프로그램, 국립광주과학관, 전시·행사, AI 찾기, 장소 안내 문구(`data.json`의 `venues`)

과학관은 접속 대기열을 거쳐야 해서 브라우저 없이 읽지 않는다.

## 올리는 순서

1. Supabase에 가입하고 프로젝트를 서울(ap-northeast-2)에 만든다.
2. 함수 `kids-watch`(`index.ts`, `read.ts`)를 올리고 JWT 확인을 끈다. 대신 함수가 예약 실행의 비밀값을 확인한다.
3. `schema.sql`의 `<프로젝트 주소>`를 바꿔 SQL Editor에서 실행한다. 비밀값은 저절로 만들어져 Vault에만 남는다.
4. 말로 찾기를 쓰려면 함수 비밀값에 `ANTHROPIC_API_KEY`(먼저 씀)와 `GEMINI_API_KEY`(클로드가 막히면 씀)를 넣고, 함수 `kids-ask`를 올린 뒤 JWT 확인을 끈다. 누구나 부를 수 있으므로 지시문을 함수에 고정하고 하루 횟수를 제한한다.
5. 인터뷰 시간을 재려면 `use.sql`을 SQL Editor에서 실행하고, 함수 `kids-use`를 올린 뒤 JWT 확인을 끈다(2026-12-31에 올림). 누구나 부를 수 있어 정해진 네 낱말만 받고 하루 횟수를 제한한다.

[무료 한도](https://supabase.com/docs/guides/functions/limits)(2026-12-28 확인): 한 번에 150초, CPU 2초. 7일 동안 거의 안 쓰면 [프로젝트가 멈춘다](https://supabase.com/docs/guides/platform/free-project-pausing).
