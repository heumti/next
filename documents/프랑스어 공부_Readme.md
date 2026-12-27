# 프랑스어 공부 (`app-13`)

## 1. 서비스 개요

영어 공부(`app-11`)와 동일한 **22개 장소(기본 21개 + 사용자 지정) × 6개 상황(이성친구 데이트 포함)**과 장면 일러스트 배너를 활용해 실전 **프랑스어 회화**를 연습하는 서비스입니다. 부자연스러운 프랑스어 표현 교정, 추천 표현 토글, 대화 중 돌발 상황 주입, 최근 7일 **`복습하기`** 플래시카드, 로컬 Kokoro TTS 프랑스어 음성 듣기를 지원합니다.

- **서비스 슬롯 / 경로**: `app-13` / `/apps/app-13`
- **카테고리**: 역량강화
- **독립 DB**: `backend/service_dbs/french_study.db` (프랑스어 복습 노트 독립 저장)
- **지원 AI 모델 슬롯**: `text` (프랑스어 회화·상황·교정·번역), `image` (사용자 지정 장소 그림 생성), `speech` (로컬 Kokoro TTS)

---

## 실제 화면

![프랑스어 공부 실제 화면](./screenshots/app-13.png)

---

## 2. 구조

```text
backend/app/ai_modules/french_study/
└── handler.py                      # app-13 전용 래퍼 (english_study 공용 엔진을 language="fr"로 호출)

backend/app/ai_modules/english_study/
├── handler.py / scenarios.py / languages.py / interruptions.py / db.py  # 다국어 공용 코어

frontend/src/ai_apps/FrenchStudyApp/
└── index.jsx                       # EnglishStudyApp을 language="fr" 모드로 마운트
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 프랑스어 회화·교정·번역·사용자 지정 그림 생성 키 | 필수 |
| `KOKORO_MODEL_PATH` / `KOKORO_VOICES_PATH` | 로컬 Kokoro TTS 모델 경로 | `models/kokoro/kokoro-v1.0.onnx` / `voices-v1.0.bin` |
| `KOKORO_VOICE_FR_FEMALE` / `KOKORO_VOICE_FR_MALE` | 프랑스어 여성/남성 화자 | `ff_siwis` / `am_michael` |
| `FRENCH_STUDY_DATABASE_URL` | 프랑스어 복습 노트 DB 개별 지정 | 미지정 시 `SERVICE_DB_DIR/french_study.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **다국어 공용 엔진 + 독립 DB/모델 슬롯**: `app-11`과 동일한 UX(장소 선택, 3열 상황 그리드, 마우스 오버 상세, 1.5배 확대 대화, 교정·추천 아이콘 토글, 대화 중 특별 상황, 우측 `설정` 토글)를 제공하면서 복습 노트 DB(`french_study.db`)와 모델 슬롯은 프랑스어 전용으로 완전히 분리됩니다.
- **프랑스어 맞춤 교정 & 최근 7일 복습**: 대화 중 어색한 프랑스어 문장의 교정·추천 표현이 자동 저장되며, 복습할 표현이 1개 이상이면 첫 화면 `장소 선택` 옆 **`복습하기`** 버튼이 표시됩니다.
- **Kokoro 로컬 프랑스어 발음 지원**: API 키 없이 로컬 ONNX 모델로 프랑스어 음성을 재생합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# (선택) Kokoro 로컬 TTS 모델 다운로드
.\download_kokoro.bat

# 백엔드·프론트엔드 실행 후 포털 로그인 → [역량강화] 카테고리 → [프랑스어 공부]
```

### 실행 시 주의할 점
- Kokoro v1.0 모델에는 프랑스어 전용 남성 음성이 없어 남성 화자는 영어 남성 화자(`am_michael`)가 프랑스어 음소로 읽도록 설정되어 있습니다.
- `사용자 지정` 장소 선택 시에만 이미지 생성 API가 호출됩니다.
