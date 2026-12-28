# 광주 아이 나들이

AI가 아이와 갈 곳을 찾아오고, 프로그램이 빈자리를 지켜보고, 우리 아이에게 맞는 것만 보여 주는 웹 화면입니다. 왜 만드는지는 [기획.md](기획.md)에 있습니다.

2026-12-28 기준

## 이용 흐름

```mermaid
flowchart TD
    A[아이 태어난 해, 인원, 시간대, 사는 곳 넣기] --> B[날짜 고르기]
    B --> C{우리 집 조건에 맞는 자리가 있나?}
    C -->|있음| D[추천 자리와 가기 전에 볼 것 확인]
    C -->|마감| E[자리 나면 알림 켜기]
    C -->|마감| F[이날 다른 곳 보기]
    C -->|접수 전| G[시작하면 알림 켜기]
    E --> H[공식 누리집에서 직접 신청]
    F --> H
    G --> H
    D --> H
```

조건은 한 번 넣으면 그 기기에 남습니다. 로그인과 예약 신청은 대신 하지 않습니다.

## 기능

| 기능 | 하는 일 | 방식 |
|---|---|---|
| 빈자리 확인 | 시청·빛고을·키움뜰은 약 10분마다, 나머지는 약 30분마다 확인 | 자동 확인 |
| 마감 자리 지켜보기 | 골라 둔 자리가 다시 나면 알림 | 규칙 |
| 접수 시작 알림 | 접수 전날과 시작할 때 알림 | 규칙 |
| 조건·규정 대조 | 나이, 인원, 보호자 규정, 사는 곳, 휴관일을 맞춰 보고 안 맞는 이유 표시 | 규칙 |
| 대안 추천 | 마감된 자리 대신 같은 날 갈 만한 곳을 최대 2곳 추천 | 규칙 |
| 새 프로그램 찾기 | 누리집 공지와 포스터를 읽고 어린이용을 골라 담음 (하루 한 번) | AI |
| 다른 선택 | 공연, 전시, 키즈카페를 좌우로 넘겨 보기 | 규칙 |

아이가 여러 명이면 모두 갈 수 있는 곳을 먼저 보여 주고, 일부만 갈 수 있으면 누가 되는지 알려 줍니다. 알림은 화면을 켜 둬야 옵니다.

## 데이터 목록

### 자동으로 읽는 것

| 데이터 | 출처 | 가져오는 내용 | 주기 |
|---|---|---|---|
| 시청 어린이 안전체험관 | [광주시 바로예약](https://www.gwangju.go.kr/reserve/bookingList.do?pageId=reserve44&searchCate1=B) | 날짜·회차별 남은 자리 | 약 10분 |
| 빛고을국민안전체험관 8종 | [광주시 바로예약](https://www.gwangju.go.kr/reserve/safetyCalendar.do?ctgryCd=A&typeCd=GNRL&pageId=reserve45) | 날짜·회차별 남은 자리 | 약 10분 |
| 키움뜰 실내놀이터 | [광주육아종합지원센터](https://www.gjicare.or.kr/page/playground/play_list) | 날짜·회차별 남은 자리 | 약 10분 |
| 도서관 어린이 프로그램 | [남구](https://lib.namgu.gwangju.kr/main/clturReq), [서구](https://library.seogu.gwangju.kr/course/18788668475.kb) 도서관 | 대상, 일정, 접수 기간, 남은 자리 | 약 30분 |
| 빛누리과학체험관 | [빛누리과학체험관](https://gice.jge.go.kr/apply.es?mid=a10310030300&pid=PROG041) | 대상, 일정, 접수 상태, 남은 자리 | 약 30분 |
| 국립광주과학관 교육 | [국립광주과학관](https://www.sciencecenter.or.kr) | 대상, 일정, 접수 상태 (남은 자리는 공개하지 않음) | 약 30분 |
| 미술관 전시 | [광주시립미술관](https://gjartmuse.jeonnam-gwangju.go.kr) | 전시 이름, 장소, 기간, 관람료 | 약 30분 |
| 축제·행사 | 한국관광공사 API | 이름, 장소, 기간 (앞으로 35일 안 행사는 현재 0건) | 약 30분 |

### AI가 찾는 것 (하루 한 번)

| 누리집 | 현재 찾은 것 |
|---|---|
| [북구시설관리공단](https://www.gbfmc.or.kr/board.es?mid=a10201000000&bid=0001) 공지·포스터 | 7개 |
| [광주유아교육진흥원](https://g-iedu.jge.go.kr/home/board/1) | 3개 |
| 광주시립미술관 교육, 키움뜰 참여 활동 | 0개 |

### 손으로 정리한 것 (2026-12-25 확인)

| 데이터 | 내용 | 참고 |
|---|---|---|
| 민간 키즈카페 10곳 | 주말 시간, 요금, 휴무일 | 빈자리는 알 수 없어 전화로 확인 |
| 어린이 공연 | 레미어린이극장, 북구 예술의전당 공연 | KOPIS API 키가 되면 자동으로 바꿀 예정 |
| 국립아시아문화전당 어린이 프로그램 2개 | 대상, 일정, 접수 시작 | 누리집이 자동 조회를 막아 손으로 적음 |

### 저장하는 것

| 파일 | 내용 | 저장소에 올리나 |
|---|---|---|
| `slots.csv`, `programs.csv` | 확인할 때마다 쌓는 자리와 접수 기록 | main에는 올리지 않음 |
| `found.json` | AI가 찾은 프로그램 | main에는 올리지 않음 |
| `data.json` | 화면이 읽는 파일 | main에는 올리지 않음 |
| Supabase `kids_slots` | 시청·빛고을·키움뜰 빈자리. 화면이 `data.json`과 함께 읽고, 응답이 없으면 `data.json`만 씀 | Supabase에 7일 보관 |
| 아이 정보, 지켜보기 목록 | 사용자가 넣은 조건 | 사용자 브라우저에만 저장. AI에도 보내지 않음 |

자동 실행을 시험하면서 쌓은 기록과 `data.json`은 `kids-data` 브랜치에 있습니다.

## 실행

준비물: Windows, Python 3.12, Microsoft Edge. 저장소 맨 위 폴더에서 한 줄씩 실행합니다.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r 아이나들이\agent\watcher\requirements.txt
cd 아이나들이\agent
..\..\.venv\Scripts\python -m watcher log
```

첫 확인에 몇 분 걸립니다. `data.json 저장`이 나오면 새 창을 열고 `아이나들이\agent` 폴더에서 화면을 켭니다.

```powershell
..\..\.venv\Scripts\python -m http.server 8787 --bind 127.0.0.1 --directory ..\web
```

브라우저에서 `http://127.0.0.1:8787`을 엽니다. 컴퓨터가 절전되거나 꺼지면 확인도 멈춥니다.

키는 `아이나들이/agent/.env`에 넣고 저장소에 올리지 않습니다. 없으면 그 기능만 건너뜁니다.

| 키 | 쓰는 곳 |
|---|---|
| `GEMINI_API_KEY` | AI 찾기 |
| `DATA_GO_KR_KEY` | 축제·행사 |
| `KOPIS_KEY` | 어린이 공연 (아직 작동하지 않아 화면에 쓰지 않음) |

**컴퓨터 없이 돌리기:** [깃허브 자동 실행](../.github/workflows/kids-watch.yml)을 두 번 시험해 모두 돌았습니다. 국립광주과학관만 두 번 다 응답이 없었습니다. 약 30분마다 돌고, 가끔 늦거나 건너뛸 수 있습니다.

## 폴더

| 위치 | 내용 |
|---|---|
| [web](web) | 화면 |
| [agent/watcher](agent/watcher/README.md) | 빈자리 확인, AI 찾기, 채점 (자세한 설명서) |
| [agent/supabase](agent/supabase/README.md) | 10분마다 빈자리 확인 (Supabase) |
| [research](research) | 조사 자료와 출처 |
