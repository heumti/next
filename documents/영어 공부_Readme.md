# 영어 공부 (`app-11`)

## 1. 서비스 개요

공항·식당·호텔·영화관·병원·약국·렌트카·부동산 등 **22개 장소(기본 21개 + 사용자 지정)**와 각 장소별 **기본 6개 상황(모든 장소 이성친구 데이트 상황 포함) + AI 추가 상황 + 직접 입력**으로 실전 영어 회화를 연습하는 롤플레이 학습 서비스입니다. 대화 중 돌발 특별 상황 추가, 부자연스러운 문장 교정·추천 표현 아이콘 토글, 최근 7일 표현 **복습하기**, 로컬 Kokoro TTS 발음 듣기를 지원합니다.

- **서비스 슬롯 / 경로**: `app-11` / `/apps/app-11`
- **카테고리**: 역량강화
- **독립 DB**: `backend/service_dbs/english_study.db` (최근 교정·추천 표현 복습 노트 저장)
- **지원 AI 모델 슬롯**: `text` (회화·상황 생성·교정·번역), `image` (사용자 지정 장소 장면 그림 생성), `speech` (로컬 Kokoro TTS)

---

## 실제 화면

![영어 공부 실제 화면](./screenshots/app-11.png)

---

## 2. 구조

```text
backend/app/ai_modules/english_study/
├── handler.py        # 4개 언어 공용 롤플레이 엔진 (start / chat / suggest_scenarios / translate / speak / review_list / generate_scene)
├── scenarios.py      # 22개 장소 및 장소별 기본 6개 상황(데이트 포함)·배경 이미지 매핑
├── languages.py      # 영어/프랑스어/일본어/스페인어 언어별 프롬프트·페르소나·Kokoro 설정
├── interruptions.py  # 대화 중 특별 상황(매진·연속 좌석 없음·품절 등) 프리셋 및 주입 로직
└── db.py             # english_study.db 복습 노트 테이블 (최근 7일 랜덤 복습 조회)

frontend/src/ai_apps/EnglishStudyApp/
├── index.jsx         # 장소·상황 선택(3열 그리드·호버 상세), 상단 장면 배너, 1.5배 확대 채팅, 복습하기 모달, 우측 설정 토글
├── languages.js      # 언어별 UI 문구·샘플·기본 설정
└── api.js            # /api/ai-apps/{slug}/run 호출 래퍼

frontend/public/english-study/   # 기본 21개 장소별 상황 맞춤 배경 일러스트
frontend/public/study-partners/  # 대화 상대 아바타 이미지
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 회화·교정·번역·사용자 지정 장면 그림 생성 키 | 필수 |
| `OPENAI_IMAGE_MODEL` | 사용자 지정 장소 그림 생성 기본 모델 (그림일기와 동일 시작) | `gpt-image-2.5-flare` |
| `KOKORO_MODEL_PATH` / `KOKORO_VOICES_PATH` | 로컬 Kokoro TTS 모델 경로 (API 키 불필요) | `models/kokoro/kokoro-v1.0.onnx` / `voices-v1.0.bin` |
| `KOKORO_VOICE_EN_FEMALE` / `KOKORO_VOICE_EN_MALE` | 영어 여성/남성 음성 화자 | `af_heart` / `am_michael` |
| `ENGLISH_STUDY_DATABASE_URL` | 복습 노트 DB 개별 지정 | 미지정 시 `SERVICE_DB_DIR/english_study.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **22개 장소 × 6개 상황 + AI/직접 설정**: 장소 선택 후 3열 그리드로 상황 제목을 표시하며 마우스 오버 시 상세 설명을 보여 줍니다. 모든 장소에 자연스러운 이성친구 데이트 상황이 포함되어 있습니다.
- **상단 장면 배경 배너**: 기본 21개 장소는 전용 일러스트를 즉시 표시하고, `사용자 지정` 장소는 AI 이미지 모델로 상황에 맞는 배경 그림을 자동 생성합니다.
- **대화 중 특별 상황 실시간 주입**: 예매 매진, 연속 좌석 없음, 품절 등 돌발 상황을 대화 도중 추가·변경해 실전 대응력을 연습할 수 있습니다.
- **깔끔한 교정·추천 표현 토글 & 7일 복습하기**: 부자연스러운 표현 교정과 더 자연스러운 대안 표현은 기본 숨김(아이콘 클릭 시 펼침)으로 제공되며, 자동 저장된 표현이 1개 이상이면 첫 화면 `장소 선택` 옆 **`복습하기`** 버튼으로 최근 7일 표현을 랜덤 플래시카드로 복습할 수 있습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# (선택) Kokoro 로컬 TTS 모델 설치
.\download_kokoro.bat

# 백엔드·프론트엔드 실행 후 포털 로그인 → [역량강화] 카테고리 → [영어 공부]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_english_study.py -v
```

### 실행 시 주의할 점
- `사용자 지정` 장소를 선택하면 상단 배경 그림 생성을 위해 이미지 생성 API가 1회 호출됩니다(기본 21개 장소는 로컬 정적 이미지를 사용해 이미지 API 비용이 발생하지 않습니다).
- `backend/models/kokoro/` 모델 파일이 없으면 음성 듣기 시 브라우저 내장 Web Speech API로 자동 폴백됩니다.
