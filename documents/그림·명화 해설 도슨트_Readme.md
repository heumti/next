# 그림·명화 해설 도슨트 (`app-02`)

## 1. 서비스 개요

세계 명화 10선 갤러리 또는 사용자가 직접 업로드한 그림/사진을 **멀티모달 비전(Vision) 모델**로 직접 관찰·분석하고, **한국어 도슨트 해설**로 보강해 제공하는 미술 해설 서비스입니다.

- **서비스 슬롯 / 경로**: `app-02` / `/apps/app-02`
- **카테고리**: 그림
- **독립 DB**: 없음 (요청 단위 실시간 분석)
- **지원 AI 모델 슬롯**: `vision` (그림 비전 분석), `text` (한국어 해설 보강)

---

## 실제 화면

![그림·명화 해설 도슨트 실제 화면](./screenshots/app-02.png)

---

## 2. 구조

```text
backend/app/ai_modules/art_docent/
├── handler.py        # /api/ai-apps/app-02/run 액션 처리 (갤러리 목록, 명화/업로드 해설)
├── catalog.py        # 세계 명화 10선 메타데이터 및 로컬 이미지 경로 매핑
└── docent_engine.py  # 멀티모달 비전 관찰 + 한국어 도슨트 보강 파이프라인

frontend/src/ai_apps/ArtDocentApp/
├── index.jsx         # 명화 10선 갤러리, 이미지 업로드, 도슨트 해설 뷰, 우측 설정 토글
└── api.js            # /api/ai-apps/app-02/run 호출 래퍼

frontend/public/artworks/   # 세계 명화 10선 정적 이미지 파일
```

---

## 3. 필요한 env 설정 및 기타 설정

### 필수 / 선택 환경변수 (`backend/.env`)

| 변수명 | 설명 | 기본값 / 비고 |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | OpenAI 비전·텍스트 API 키 | 필수 |
| `OPENAI_VISION_MODEL` | OpenAI 비전 분석 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `OPENAI_DOCENT_TEXT_MODEL` | 한국어 해설 보강 모델 | 비우면 `OPENAI_DEFAULT_MODEL` 사용 |
| `NVIDIA_API_KEY` / `NVIDIA_VISION_MODEL` / `NVIDIA_VLM_BASE_URL` | NVIDIA VLM 사용 시 설정 | `google/paligemma` / `https://ai.api.nvidia.com/v1/vlm` |
| `NVIDIA_VISION_MAX_TOKENS` / `NVIDIA_VISION_TOP_P` | NVIDIA VLM 생성 파라미터 | `512` / `0.7` |
| `CUSTOM_AI_BASE_URL` / `CUSTOM_AI_VISION_MODEL` | 커스텀 멀티모달 서버 설정 | `qwen3-vl-32b` |
| `OPENAI_MOCK_MODE` | 모의 응답 모드 | 테스트 시 `true` |

### 기타 설정
- 상단 헤더 **`Model 설정`**에서 `vision` 모델과 `text` 모델을 각각 지정할 수 있습니다.
- 앱 화면 우측 상단 **`설정`** 버튼으로 현재 활성화된 비전·텍스트 모델 정보를 확인할 수 있습니다.

---

## 4. 주요 구현내용

- **세계 명화 10선 갤러리**: 사전 큐레이션된 명화 10점을 선택해 즉시 도슨트 해설을 요청할 수 있습니다.
- **사용자 그림 직접 업로드**: 로컬 이미지 파일을 업로드(Data URL/Base64)하면 구도·색채·분위기·상징을 관찰해 해설합니다.
- **2단계 해설 파이프라인**:
  1. 비전 모델(`vision`)이 이미지의 시각적 요소를 직접 관찰·기술합니다.
  2. 텍스트 모델(`text`)이 관찰 결과를 자연스러운 한국어 미술관 도슨트 어조로 보강합니다.
- **NVIDIA VLM 대용량 이미지 자동 축소**: NVIDIA VLM 전송 시 큰 이미지를 자동으로 리사이즈해 페이로드 한도 오류를 방지합니다.

---

## 5. 실행 방법 및 실행시에 주의할점

### 실행 방법
```powershell
# 백엔드 및 프론트엔드 실행 후 포털 로그인 → [그림] 카테고리 → [그림·명화 해설 도슨트] 선택
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
- 단위 테스트: `Set-Location backend; ..\.venv\Scripts\python.exe -m pytest tests/test_art_docent.py -v`

### 실행 시 주의할 점
- 비전 기능을 지원하지 않는 텍스트 전용 모델을 `vision` 슬롯에 지정하면 이미지 분석이 실패할 수 있으므로 멀티모달 지원 모델을 선택해야 합니다.
- 고해상도 이미지 업로드는 전송 크기가 커지므로 일반적인 JPG/PNG/WebP 이미지를 권장합니다.
