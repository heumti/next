# EDA Tool (`app-20`)

## 1. 서비스 개요
CSV 또는 Excel(`.xlsx`) 파일 및 디렉터리 전체를 불러와 **최대 100줄 미리보기**, **기준 Column / Sub Column 통계 분석 및 그래프 시각화**, **AI 모델 API 기반 CSV 파일 자동 분류·분리**를 수행하는 탐색적 데이터 분석 도구입니다.

## 실제 화면

![EDA Tool 실제 화면](./screenshots/app-20.png)

---

## 2. 구조
- **Backend**: `backend/app/ai_modules/eda_tool/`
  - `parser.py`: CSV/TSV(UTF-8/CP949/EUC-KR 자동 감지) 및 Excel(`.xlsx`, `openpyxl`) 파서, CSV 직렬화
  - `analyzer.py`: 기준 Column(항목별 개수·평균·최대·최소·일정 단위별 평균 개수) 및 Sub Column(개수·합·평균값·누계값·일정 구간별 평균개수/평균값/누계값) 통계 산출
  - `splitter.py`: AI 모델 API로 선언적 분류 계획(`group_by` 또는 `rules`) 생성 후 CSV 행 안전 분리
  - `handler.py`: `POST /api/ai-apps/app-20/run` (`init`, `load_files`, `get_preview`, `analyze`, `ai_split`, `download_dataset`, `remove_dataset`, `clear_datasets`)
- **Frontend**: `frontend/src/ai_apps/EdaToolApp/` (`api.js`, `Charts.jsx`, `index.jsx`)
- **아이콘**: `frontend/public/service-icons/app-20.svg`

## 3. 필요한 env 설정 및 기타 설정
- **Python 패키지**: `openpyxl>=3.1.0` (`backend/requirements.txt`)
- **AI 모델 설정**: AI CSV 분리 기능은 포털 상단 **`Model 설정`**의 `app-20` 텍스트 슬롯을 사용합니다.

## 4. 주요 구현 내용
1. **CSV / Excel 파일 및 디렉터리 로드**: 다중 파일 선택과 폴더 단위 로드를 지원하며, 각 파일당 최대 100줄까지 테이블로 미리보기할 수 있습니다.
2. **Column / Sub Column 통계 및 그래프**:
   - 기준 Column: 항목별 개수, 평균·최대·최소 개수, 일정 단위별 평균 개수 그래프
   - Sub Column: 유효 개수, 합계, 평균값, 누계값 추이 그래프 및 일정 구간별 평균개수·평균값·누계값 그래프
3. **AI 기반 CSV 분리 및 즉시 재분석**: 자연어 분리 기준을 입력하면 AI가 분류 규칙을 생성해 여러 CSV 파일로 분리하고, 분리된 각 파일을 로드된 파일 목록에 자동 등록해 클릭 한 번으로 동일하게 분석·다운로드할 수 있습니다.
