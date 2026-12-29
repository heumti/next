# 일본어 공부 (`app-14`)

## 1. 서비스 개요

**22개 장소(기본 21개 + 사용자 지정) × 6개 상황(이성친구 데이트 포함)**과 장면 일러스트 배너를 기반으로 실전 **일본어 회화**를 연습하는 롤플레이 학습 서비스입니다. 자연스러운 일본어 교정·추천 표현 토글, 대화 중 돌발 상황 추가, 최근 7일 **`복습하기`**, 로컬 Kokoro TTS 일본어 음성 듣기를 제공합니다.

- **서비스 슬롯 / 경로**: `app-14` / `/apps/app-14`
- **카테고리**: 역량강화
- **독립 DB**: `backend/service_dbs/japanese_study.db` (일본어 복습 노트 독립 저장)
- **지원 AI 모델 슬롯**: `text` (일본어 회화·상황·교정·번역), `image` (사용자 지정 장소 그림 생성), `speech` (로컬 Kokoro TTS)

---

## 실제 화면

![일본어 공부 실제 화면](./screenshots/app-14.png)

---

## 2. 구조

```text
backend/app/ai_modules/japanese_study/
└── handler.py                      # app-14 전용 래퍼 (english_study 공용 엔진을 language="ja"로 호출)

backend/app/ai_modules/english_study/
├── handler.py / scenarios.py / languages.py / interruptions.py / db.py  # 다국어 공용 코어

frontend/src/ai_apps/JapaneseStudyApp/
└── index.jsx                       # EnglishStudyApp을 language="ja" 모드로 마운트
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | 일본어 회화·교정·번역·사용자 지정 그림 생성 키 | 필수 |
| `KOKORO_MODEL_PATH` / `KOKORO_VOICES_PATH` | 로컬 Kokoro TTS 모델 경로 | `models/kokoro/kokoro-v1.0.onnx` / `voices-v1.0.bin` |
| `KOKORO_VOICE_JA_FEMALE` / `KOKORO_VOICE_JA_MALE` | 일본어 여성/남성 화자 | `jf_alpha` / `jm_kumo` |
| `JAPANESE_STUDY_DATABASE_URL` | 일본어 복습 노트 DB 개별 지정 | 미지정 시 `SERVICE_DB_DIR/japanese_study.db` |
| `OPENAI_MOCK_MODE` | 모의 모드 여부 | 테스트 시 `true` |

---

## 4. 주요 구현내용

- **일본어 특화 롤플레이·경어/반말 페르소나**: 장소별 상대방 역할(점원·승무원·의사·데이트 파트너 등)에 맞는 자연스러운 일본어 어조로 대화를 이어 가며, 부자연스러운 일본어 표현을 교정해 줍니다.
- **독립 복습 노트 & 7일 랜덤 복습**: 교정·추천 표현은 `japanese_study.db`에 별도 저장되며, 복습할 표현이 있을 때 첫 화면 `장소 선택` 옆 **`복습하기`** 버튼으로 복습할 수 있습니다.
- **로컬 Kokoro 일본어 TTS**: `jf_alpha`(여성), `jm_kumo`(남성) 음성으로 문장과 추천 표현을 API 비용 없이 들을 수 있습니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# (선택) Kokoro 로컬 TTS 모델 다운로드
.\download_kokoro.bat

# 백엔드·프론트엔드 실행 후 포털 로그인 → [역량강화] 카테고리 → [일본어 공부]
```

### 실행 시 주의할 점
- 일본어 Kokoro TTS 음소 처리를 위해 `backend/requirements.txt`의 일본어 음소화 의존성이 설치되어 있어야 하며, 모델 파일이 없으면 브라우저 내장 일본어 음성으로 자동 폴백됩니다.
- `사용자 지정` 장소 선택 시에만 이미지 생성 API가 호출됩니다.
