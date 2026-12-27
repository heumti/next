# 스페인어 공부 (`app-15`)

## 1. 서비스 개요

**22개 장소(기본 21개 + 사용자 지정) × 6개 상황(이성친구 데이트 포함)**과 장면 일러스트 배너를 활용해 실전 **스페인어 회화**를 연습하는 롤플레이 학습 서비스입니다. 스페인어 문장 교정·추천 표현 토글, 대화 중 돌발 상황 추가, 최근 7일 **`복습하기`**, 로컬 Kokoro TTS 스페인어 음성 듣기를 제공합니다.

- **서비스 슬롯 / 경로**: `app-15` / `/apps/app-15`
- **카테고리**: 역량강화
- **독립 DB**: `backend/service_dbs/spanish_study.db` (스페인어 복습 노트 독립 저장)
- **지원 AI 모델 슬롯**: `text` (스페인어 회화·상황·교정·번역), `image` (사용자 지정 장소 그림 생성), `speech` (로컬 Kokoro TTS)

---

## 실제 화면

![스페인어 공부 실제 화면](./screenshots/app-15.png)

---

## 2. 구조

```text
backend/app/ai_modules/spanish_study/
└── handler.py                      # app-15 전용 래퍼 (english_study 공용 엔진을 language="es"로 호출)

backend/app/ai_modules/english_study/
├── handler.py / scenarios.py / languages.py / interruptions.py / db.py  # 다국어 공용 코어

frontend/src/ai_apps/SpanishStudyApp/
└── index.jsx                       # EnglishStudyApp을 language="es" 모드로 마운트
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 스페인어 회화·교정·번역·사용자 지정 그림 생성 키 | 필수 |
| `KOKORO_MODEL_PATH` / `KOKORO_VOICES_PATH` | 로컬 Kokoro TTS 모델 경로 | `models/kokoro/kokoro-v1.0.onnx` / `voices-v1.0.bin` |
| `KOKORO_VOICE_ES_FEMALE` / `KOKORO_VOICE_ES_MALE` | 스페인어 여성/남성 화자 | `ef_dora` / `em_alex` |
| `SPANISH_STUDY_DATABASE_URL` | 스페인어 복습 노트 DB 개별 지정 | 미지정 시 `SERVICE_DB_DIR/spanish_study.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **실전 스페인어 회화·교정·추천**: 장소와 상황에 맞는 스페인어 롤플레이 대화를 진행하고, 부자연스러운 문장에 대한 교정과 대안 표현을 아이콘 클릭으로 깔끔하게 확인할 수 있습니다.
- **독립 복습 노트 & 7일 랜덤 복습**: 스페인어 교정·추천 표현은 `spanish_study.db`에 별도 저장되며, 첫 화면 `장소 선택` 옆 **`복습하기`** 버튼으로 최근 7일 표현을 복습할 수 있습니다.
- **로컬 Kokoro 스페인어 TTS**: `ef_dora`(여성), `em_alex`(남성) 음성으로 무료 로컬 음성 읽기를 지원합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# (선택) Kokoro 로컬 TTS 모델 다운로드
.\download_kokoro.bat

# 백엔드·프론트엔드 실행 후 포털 로그인 → [역량강화] 카테고리 → [스페인어 공부]
```

### 실행 시 주의할 점
- `backend/models/kokoro/` 모델 파일이 없으면 브라우저 내장 스페인어 음성(Web Speech API)으로 자동 전환됩니다.
- `사용자 지정` 장소 선택 시에만 이미지 생성 API가 호출됩니다.
