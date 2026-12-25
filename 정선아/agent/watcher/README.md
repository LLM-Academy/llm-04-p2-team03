# 어린이 체험 빈자리 감시

광주시 [바로예약](https://www.gwangju.go.kr/reserve/bookingList.do?pageId=reserve44&searchCate1=B)을 30분마다 확인해, 가족 조건에 맞는 자리가 새로 생기면 알리고 예약 전에 볼 정보를 정리한다. **예약 확정은 사람이 직접 한다.**

| 장소 | 대상 | 설정 이름 |
|---|---|---|
| 시청 어린이 안전체험관 | 5~13세 | `city_hall` |
| 빛고을국민안전체험관 새싹안전 | 만 4~6세 미취학 | `bitgoeul_sprout` |
| 빛고을국민안전체험관 지진안전 | 초등학생 이상 | `bitgoeul_quake` |

## 실행

준비물: Windows, Python 3.12, Microsoft Edge. 체험관과 도서관은 API 키가 필요 없다. 저장소 맨 위 폴더에서 한 줄씩 실행한다.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r 정선아\agent\watcher\requirements.txt
copy 정선아\agent\watcher\config.example.json 정선아\agent\watcher\config.json
cd 정선아\agent
..\..\.venv\Scripts\python -m watcher check
..\..\.venv\Scripts\python -m watcher watch
```

- `config.json`에 아이 출생연도, 인원(보호자 포함), 날짜, 요일, 시간, 원하는 장소 순서를 적는다.
- `check`는 한 번만, `watch`는 30분마다 확인한다. `Ctrl+C`로 끝낸다. 컴퓨터가 켜져 있어야 한다.
- `library`는 남구·서구 도서관의 어린이 프로그램을 한 번 읽어 접수 시작과 빈자리를 알린다. 목록 첫 화면만 본다.
- `keys`는 공연(KOPIS)과 축제(한국관광공사) API 키가 되는지 확인한다. `정선아/agent/.env.example`을 `정선아/agent/.env`로 복사해 키를 넣는다.
- `log`는 가족 조건과 상관없이 두 체험관의 날짜별 상태(열림, 마감, 휴무 등)와 주말 회차를 30분마다 `data/slots.csv`에, 도서관 프로그램을 `data/programs.csv`에 쌓는다. 매진율 계산용이며 `--until`(기본 2027-01-05)까지 돈다.
- 결과는 화면과 `data/history.md`에 남는다. `config.json`과 `data/`는 저장소에 올라가지 않는다.

테스트(`정선아/agent` 폴더에서): `..\..\.venv\Scripts\python -m pytest watcher/tests`

## 알림 기준

- **현재 가능:** 처음 조회했을 때 이미 있는 자리
- **빈자리 발생:** 지난번에는 조건에 맞지 않았는데 이번에 맞는 자리 (취소 등)
- **새로 열림:** 지난번에 없던 날짜의 자리
- 1순위 장소가 차 있으면 다른 장소의 가장 빠른 자리를 함께 보여 준다.
- 조회에 실패하면 이전 기록을 그대로 두고 알리지 않는다. 3번 연속 실패하면 멈춘다.

## 민간 키즈카페

`kids_cafes.json`에 10곳의 주말 시간, 요금, 출처, 확인일이 있다. 손으로 정리한 자료이고 실시간 빈자리는 아니다. 추천에는 아직 연결하지 않았다. 표로 보기: [research/children/kids_cafes.md](../../research/children/kids_cafes.md)

## 지키는 선

- 프로그램 이름을 밝히고 접속하며, 로그인·예약 신청 주소로 가는 요청은 코드에서 막는다.
- 막히거나 대기 화면이 나와도 우회하지 않는다.

## 아직 안 되는 것

- 휴대폰 알림, 웹 화면, 말로 조건 입력하기
- 나이는 출생연도로 어림한다. 예약 전에 대상 나이를 다시 확인해야 한다.
