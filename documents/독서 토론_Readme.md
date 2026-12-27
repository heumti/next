# 독서 토론 (`app-10`)

## 1. 서비스 개요

도서명만 입력하거나 `.txt` 전자책 파일을 업로드하면 **목차·챕터 기호·30KB 문단 단위로 자동 분리**하고, **2~5명의 참가자(사용자 + 선택 가능한 1~4명의 AI 챗봇)**가 **스포일러 방지** 규칙을 지키며 챕터별 독서 토론을 진행하는 서비스입니다. 모든 책·챕터·토론 내역·임베딩은 서버에 저장하지 않고 **접속자 PC 로컬 폴더(`bookclub/`)**에 저장합니다.

- **서비스 슬롯 / 경로**: `app-10` / `/apps/app-10`
- **카테고리**: 역량강화
- **독립 DB**: 없음 (접속자 PC 로컬 `bookclub/` 폴더 전용)
- **지원 AI 모델 슬롯**: `text` (토론·요약·번역), `embedding` (동일 도서 챕터 기억), `speech` (로컬 Kokoro TTS 음성 읽기)

---

## 실제 화면

![독서 토론 실제 화면](./screenshots/app-10.png)

---

## 2. 구조

```text
backend/app/ai_modules/reading_club/
├── handler.py      # 책 분석, 다중 AI 참가자(Emma/Noah/Sora/Leo) 토론, 요약, 번역, 임베딩, TTS
├── txt_splitter.py # 순수 Python 3단계 분할기 (① 목차 → ② 챕터 기호 → ③ 30KB 문단, 서문/목차 제외)
└── storage.py      # 로컬 포맷 직렬화·코사인 유사도 검색 유틸리티

frontend/src/ai_apps/ReadingClubApp/
├── index.jsx          # 챕터 선택 모달, 참가자(2~5명) 선택, 영어공부 스타일 확대 채팅 UI, 설정 토글
├── localBookStore.js  # File System Access API로 bookclub/<bookId>/book_meta.json, chapters/*.txt, discussions.json 관리
├── ReadAloud.jsx      # 메시지별 Kokoro TTS / 브라우저 음성 읽기
└── api.js             # /api/ai-apps/app-10/run 호출 래퍼
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 토론·요약·번역·임베딩 API 키 | 필수 |
| `OPENAI_EMBEDDING_MODEL` | 동일 도서 토론 기억 임베딩 모델 | `text-embedding-3-small` |
| `KOKORO_MODEL_PATH` / `KOKORO_VOICES_PATH` | 로컬 Kokoro TTS 모델 파일 경로 | `models/kokoro/kokoro-v1.0.onnx` / `voices-v1.0.bin` |
| `KOKORO_SPEED` / `KOKORO_VOICE_EN_FEMALE` / `KOKORO_VOICE_EN_MALE` | 영어 음성 속도·화자 | `1.0` / `af_heart` / `am_michael` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

### 기타 설정
- 상단 헤더 **`폴더 설정`**에서 내 PC 데이터 폴더를 지정하면 `bookclub/` 하위에 책과 토론 기록이 저장됩니다.
- Kokoro 로컬 TTS 음성을 쓰려면 프로젝트 루트의 `download_kokoro.bat`을 실행해 모델 파일 2개를 `backend/models/kokoro/`에 내려받으세요(파일이 없으면 브라우저 기본 음성으로 자동 대체).
- 사용자 프로필의 영문 이름(`name_en`)을 설정하면 영어 토론 시 AI 참가자들이 해당 영문 이름으로 호칭합니다.

---

## 4. 주요 구현내용

- **순수 Python 3단계 `.txt` 자동 챕터 분리**: 파일 업로드 시 파일명으로 제목을 자동 등록하고, ① Contents 목차 → ② 본문 챕터 기호(`Chapter I.`, `CHAPTER II`, `제N장` 등) → ③ 30KB 문단 단위로 분리하며 목차·서문·Gutenberg 라이선스 등은 자동 제외합니다.
- **2~5명 다중 참가자 그룹 토론**: 사용자 + 1~4명의 AI 참가자(엠마/Emma, 노아/Noah, 소라/Sora, 레오/Leo) 중 원하는 멤버를 선택할 수 있으며, 전체에게 말하면 한 명씩 돌아가며 답변하고 특정 이름을 부르거나 직전 질문에 답하면 해당 참가자가 자동으로 응답합니다.
- **4대 토론 관점 대화형 진행 & 스포일러 방지**: 인상 깊은 문장/분위기, 이해가 안 되거나 다른 생각, 공감된 내용, 독서 후 감정을 한 번에 1가지씩 질문하며, 아직 토론하지 않은 이후 챕터 내용은 언급하지 않습니다.
- **토큰 절약 & 임베딩 기억**: 이전 챕터는 요약본으로 유지하고 필요 시 로컬 원문을 발췌하며, 같은 책의 다른 챕터 토론 내용을 임베딩 벡터로 기억해 자연스럽게 연결합니다.
- **영어 기본 토론 + 자연스러운 문장 확인 + 한국어 번역**: 영어 기본(한국어 입력 시 영문 번역 전달), 부자연스러운 표현 확인 멘트, 메시지별 `한국어 번역` 및 `음성 듣기`, `토론 초기화`를 지원합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# (선택) 로컬 고품질 영어 TTS 모델 다운로드
.\download_kokoro.bat

# 백엔드·프론트엔드 실행 후 Chrome/Edge 로그인 → 헤더 [폴더 설정] → [역량강화] → [독서 토론]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_reading_club.py -v
```

### 실행 시 주의할 점
- 로컬 폴더 저장은 Chrome/Edge의 File System Access API를 사용합니다.
- `.txt` 파일은 UTF-8 또는 일반 텍스트 인코딩을 권장하며, 매우 큰 도서라도 목차/챕터 분리 자체는 AI API를 호출하지 않고 로컬 Python 파서로 처리됩니다.
