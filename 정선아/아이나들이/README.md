# 광주 아이 나들이

AI가 아이와 갈 곳을 찾아오고, 프로그램이 빈자리를 지켜보고, 우리 아이에게 맞는 것만 보여 주는 웹 화면입니다. 왜 만드는지는 [기획.md](기획.md)에 있습니다.

## 기능

- **빈자리 확인:** 체험 예약처를 30분마다 확인하고, 마감된 자리가 다시 나면 화면에서 알림
- **AI 찾기:** 누리집 공지와 포스터에서 새 어린이 프로그램을 찾음 (하루 한 번)
- **조건 맞춤:** 아이 나이, 인원, 보호자 규정, 휴관일 확인
- **대안 추천:** 마감된 자리 대신 같은 날 갈 만한 곳을 최대 2곳 추천

## 실행

준비물: Windows, Python 3.12, Microsoft Edge. 저장소 맨 위 폴더에서 한 줄씩 실행합니다.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r 정선아\agent\watcher\requirements.txt
cd 정선아\agent
..\..\.venv\Scripts\python -m watcher log
```

첫 확인에 몇 분 걸립니다. `data.json 저장`이 나오면 새 창을 열고 `정선아\agent` 폴더에서 화면을 켭니다.

```powershell
..\..\.venv\Scripts\python -m http.server 8787 --bind 127.0.0.1 --directory ..\web
```

브라우저에서 `http://127.0.0.1:8787`을 엽니다. 컴퓨터가 절전되거나 꺼지면 확인도 멈춥니다.

AI 찾기는 `정선아/agent/.env`에 `GEMINI_API_KEY`가 있을 때만 돌고, 없으면 건너뜁니다. 키는 저장소에 올리지 않습니다.

## 폴더

| 위치 | 내용 |
|---|---|
| [../web](../web) | 화면 |
| [../agent/watcher](../agent/watcher/README.md) | 빈자리 확인, AI 찾기, 채점 (자세한 설명서) |
| [../research/children](../research/children) | 조사 자료와 출처 |
