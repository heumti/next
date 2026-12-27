# Formeter (`app-18`)

## 1. 서비스 개요

사용자가 **[수정 전]**과 **[수정 후]** 예시를 입력하면 AI가 **AI 모델용 변환 프롬프트(System Prompt)**를 자동 생성·검증하고, 이후 업로드된 텍스트 파일들을 해당 프롬프트와 함께 AI 모델에 전달해 일괄 변환·미리보기·다운로드(개별 / ZIP)할 수 있는 AI 포맷 변환 서비스입니다.

- **서비스 슬롯 / 경로**: `app-18` / `/apps/app-18`
- **카테고리**: 일상생활, 역량강화
- **독립 DB**: `backend/service_dbs/formeter.db` (사용자별 변환 프롬프트 저장)
- **지원 AI 모델 슬롯**: `text` (AI 변환 프롬프트 생성 및 텍스트 파일 변환)

---

## 실제 화면

![Formeter 실제 화면](./screenshots/app-18.png)

---

## 2. 구조

```text
backend/app/ai_modules/formeter/
├── handler.py      # list_rules / generate_rule / test_rule / save_rule / delete_rule / apply_files
├── rule_engine.py  # AI 시스템 프롬프트 생성(generate_prompt_from_examples), 청크 기반 AI 파일 변환(transform_text_with_prompt)
└── db.py           # formeter.db 독립 SQLite 연결 및 formeter_rules 테이블(system_prompt 자동 마이그레이션 포함)

frontend/src/ai_apps/FormeterApp/
├── index.jsx       # 3단계 UI (예시 입력 → AI 프롬프트 확인·수정·테스트·저장 → 텍스트 파일 업로드·AI 변환·ZIP 다운로드)
└── api.js          # /api/ai-apps/app-18/run 호출 래퍼
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명                    | 설명                                   | 기본값 / 비고                                        |
| :------------------------ | :------------------------------------- | :--------------------------------------------------- |
| `OPENAI_API_KEY`        | AI 프롬프트 생성 및 파일 변환용 API 키 | 필수 (NVIDIA/Custom 선택 시 해당 공급자 키 사용)     |
| `FORMETER_DATABASE_URL` | 전용 DB URL 개별 지정                  | 미지정 시 `SERVICE_DB_DIR/formeter.db`             |
| `OPENAI_MOCK_MODE`      | 모의 모드 여부                         | `true` 시 외부 API 호출 없이 결정적 Mock 변환 동작 |

---

## 4. 주요 구현내용

- **예시 기반 AI 프롬프트 자동 생성 및 검증**: `[수정 전 / 수정 후]` 예시를 분석해 재사용 가능한 `System Prompt`를 자동 작성하고, 즉시 `[수정 전]` 예시에 적용해 `[수정 후]`와 100% 일치 여부를 검증합니다.
- **프롬프트 직접 편집 · 저장 · 재사용**: 생성된 프롬프트를 사용자가 자유롭게 수정하고 `예시로 AI 테스트` 후 `formeter.db`에 저장해 반복 활용할 수 있습니다.
- **대용량 청킹 & Few-shot 일관성 유지**: 파일 변환 시 `[수정 전/후]` 예시를 few-shot으로 함께 전달하고, 6,000자를 넘는 긴 텍스트 파일은 줄 단위로 분할하되 직전 청크의 마지막 출력 줄(순번·id 등)을 이어받아 일관되게 변환합니다.
- **파일 교체 선택 & ZIP 일괄 다운로드**: `파일 선택` 시 기존 선택 파일을 자동 교체하며, 최대 20개 파일 변환 후 개별 다운로드 및 ZIP 일괄 다운로드를 제공합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법

```powershell
# 백엔드·프론트엔드 실행 후 포털 로그인 → [일상생활] 또는 [역량강화] → [Formeter]
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests/test_formeter.py -v
```

### 실행 시 주의할 점

- 파일 변환 시 업로드된 파일(및 6,000자 초과 시 분할 청크)마다 선택된 AI 텍스트 모델 API가 호출됩니다.
- 예시를 **2줄 이상** 입력하면 순번(`id="1"`, `id="2"` 등)과 구조 패턴을 AI가 훨씬 정확하게 프롬프트에 반영합니다.
