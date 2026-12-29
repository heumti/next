# 그림일기 (`app-09`)

## 1. 서비스 개요

오늘 날짜와 실시간 날씨를 자동 입력해 일기를 작성하면, **문단별 임베딩으로 과거 유사 일기를 실시간 추천**하고 **일기 내용·날씨에 어울리는 삽화 그림을 자동 생성**하는 프라이버시 우선 그림일기 서비스입니다. 모든 일기 원문과 그림은 서버에 저장하지 않고 **접속자 PC의 로컬 폴더(`diary/`)에 일기별 사용자 암호로 암호화 저장**합니다.

- **서비스 슬롯 / 경로**: `app-09` / `/apps/app-09`
- **카테고리**: 그림, 일상생활
- **독립 DB**: 없음 (접속자 PC 로컬 `diary/` 폴더 전용, 호스트 서버 미저장)
- **지원 AI 모델 슬롯**: `embedding` (문단 유사도 벡터), `image` (일기 삽화 생성), `text` (영문 삽화 프롬프트 보강)

---

## 실제 화면

![그림일기 실제 화면](./screenshots/app-09.png)

---

## 2. 구조

```text
backend/app/ai_modules/picture_diary/
├── handler.py      # 실시간 날씨 조회, 문단 임베딩 계산, 영문 프롬프트 보강 및 그림 생성만 수행
└── paragraphs.py   # 일기 본문 문단 분리 유틸리티

frontend/src/ai_apps/PictureDiaryApp/
├── index.jsx          # 일기 작성·오늘 일기 자동 수정·실시간 연관 일기·풀스크린 뷰어·설정 토글
├── diaryLocalStore.js # File System Access API로 내 PC diary/YYYY/MM/*.diary.enc 읽기/쓰기
├── diaryCrypto.js     # Web Crypto API (SHA-256 키 파생 + 대칭 암호화 + HMAC-SHA256 무결성 검증)
└── api.js             # /api/ai-apps/app-09/run 호출 래퍼
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 임베딩·프롬프트 보강·그림 생성 API 키 | 필수 |
| `OPENAI_EMBEDDING_MODEL` | 문단 임베딩 기본 모델 | `text-embedding-3-small` |
| `OPENAI_IMAGE_MODEL` | 그림 생성 기본 모델 (스토리북 스튜디오와 동일 시작, 개별 변경 가능) | `gpt-image-2.5-flare` |
| `NVIDIA_EMBEDDING_MODEL` / `NVIDIA_IMAGE_MODEL` | NVIDIA 사용 시 모델 | `nvidia/nemotron-3.5-embed-8b` / `flux-3-image-klein` |
| `CUSTOM_AI_EMBEDDING_MODEL` / `CUSTOM_AI_IMAGE_MODEL` | Custom 사용 시 모델 | `qwen3-embedding-4b` / `Qwen-Image` |
| `WEATHER_DEFAULT_CITY` | 기본 날씨 조회 도시 | `수원` (헤더 `위치 설정`으로 변경 가능) |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

### 필수 브라우저 설정
- 상단 헤더의 **`폴더 설정`** 버튼(File System Access API)에서 내 PC 데이터 폴더를 먼저 지정해야 저장이 활성화됩니다.
- 일기 저장·열람 시 **사용자 암호**를 입력해야 합니다(일기마다 서로 다른 암호 설정 가능, 동일 암호 일기만 열람 및 연관 검색 격리).

---

## 4. 주요 구현내용

- **100% 접속자 PC 로컬 암호화 저장**: 브라우저가 `diary/YYYY/MM/<date>_<id>.diary.enc` 형식으로 직접 암호화·저장하며, 서버는 일기 파일이나 암호를 저장하지 않습니다.
- **일기별 암호 격리**: 각 일기에 서로 다른 사용자 암호를 설정할 수 있고, 현재 입력한 암호로 복호화되는 일기만 목록과 연관 추천에 노출됩니다.
- **문단별 임베딩 실시간 연관 일기 추천**: 문단별 임베딩 벡터(`*.embeddings.json`)를 로컬에 함께 저장하고, 일기를 작성하는 동안 코사인 유사도가 높은 과거 일기를 실시간으로 추천합니다.
- **자동 그림 생성 & 오늘 일기 수정 모드**: 저장 시 내용과 날씨에 맞춘 그림을 생성하며, 오늘 작성한 일기가 있으면 자동으로 수정 모드로 불러옵니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드·프론트엔드 실행 후 Chrome/Edge에서 포털 로그인
# 1) 상단 헤더 [폴더 설정]에서 로컬 저장 폴더 지정
# 2) [그림] 또는 [일상생활] → [그림일기] 진입 → 암호 입력 후 작성·저장
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_picture_diary.py -v
```

### 실행 시 주의할 점
- **Chrome 또는 Edge 브라우저**가 필요합니다(File System Access API 미지원 브라우저에서는 로컬 폴더 저장 불가).
- 브라우저를 재시작하면 보안 정책상 헤더의 **`폴더 설정`**에서 `접근 권한 허용`을 한 번 다시 클릭해야 합니다.
- **사용자 암호를 분실하면 암호화된 `.diary.enc` 파일은 복구할 수 없으므로** 암호를 안전하게 보관하세요.
