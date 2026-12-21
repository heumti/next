와

# 통합 App Service 플랫폼 (App Portal)

다양한 생성형·실용 애플리케이션 서비스(OpenAI, NVIDIA NIM, 사용자 커스텀 OpenAI 호환 API 지원)를 단일 웹 포털에서 이용할 수 있는 **통합 App Service 웹 플랫폼**입니다.

회원가입 및 로그인을 완료한 사용자에게만 서비스를 개방하며, 서비스별 **클릭 수(이용 빈도)**와 **연결 시간(체류 시간)** 데이터를 수집·분석해 **나의 추천 Top 3(개인별)** 및 **전체 인기 Top 3(전체 사용자)** 서비스를 대시보드 상단에 제공합니다. 전체 서비스는 **그림 · 게임 · 주식 · 일상생활 · 역량강화 · Tools** 카테고리로 다중 분류되어 제공됩니다.

> 상세 아키텍처, DB ERD, REST API 및 설계 명세는 [DESIGN.md](./DESIGN.md)를 참고하세요.

---

## 대상 사용자 및 제공 서비스 (사용자 요구사항)

본 프로젝트는 아래 **4개 대상 사용자 그룹**의 요구사항을 중심으로 서비스를 구성·제공합니다.

| 대상 사용자 그룹                         | 요구사항 / 목적                                                                       | 제공 App                                                                                                                                                                                                          |
| :--------------------------------------- | :------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **취업희망자 · 역량강화**         | 면접·진로 준비, 인지 역량 훈련 및 외국어 실전 회화 연습                              | 기술 면접 모의 코치 (`app-04`), CareerMate (`next-careermate`), 역량 게임 연습장 (`app-12`), 영어·프랑스어·일본어·스페인어 공부 (`app-11`, `app-13`, `app-14`, `app-15`), 독서 토론 (`app-10`) |
| **AI를 통한 편의가 필요한 사용자** | 일상 서류 정리, 일정 관리, 기록·감상·창작 및 여행·야외 활동 지원                   | 생활서류 비서 (`app-17`), 스케줄러 (`app-05`), 그림일기 (`app-09`), 그림해설 (`app-02`), 스토리북 (`app-01`), BuddyTrip (`next-buddytrip`), GreenWays (`next-greenways`)                            |
| **AI를 이용한 특별 서비스 사용자** | 문서·텍스트 일괄 포맷팅, 원격 서버 로그 필터링, 대용량 데이터 탐색 등 전문 도구 활용 | Formeter (`app-18`), SSH 터미널 (`app-19`), EDA Tool (`app-20`), PLANA (`app-16`)                                                                                                                         |
| **심심풀이 / 가벼운 여가 사용자**  | 부담 없이 즐길 수 있는 캐주얼 미니게임·취향 테스트·운세                             | 몬스터 디펜스 (`app-07`), 초원의 개구리 (`app-08`), 오늘의 쉼표 (`app-06`), Pickit 취향 월드컵 (`next-pickit`)                                                                                            |

---

## 1. 제공 서비스 목록 및 카테고리 분류

전체 21개 서비스(`app-01` ~ `app-19`, `next-pickit`, `next-greenways`)와 대시보드 내 **비서 챗봇**이 등록되어 있습니다. 하나의 서비스는 성격에 따라 **여러 카테고리에 중복 포함**될 수 있습니다.

### 1.1 카테고리별 서비스 한눈에 보기

| 카테고리           | 포함 서비스                                                                                                                                                                                       |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **그림**     | 스토리북 (`app-01`), 그림해설 (`app-02`), 그림일기 (`app-09`)                                                                                                                               |
| **게임**     | 몬스터 디펜스 (`app-07`), 초원의 개구리 (`app-08`), 역량 게임 연습장 (`app-12`), Pickit 취향 월드컵 (`next-pickit`)                                                                       |
| **주식**     | 주식 정보 30초 체크 (`app-03`)                                                                                                                                                                  |
| **일상생활** | 스케줄러 (`app-05`), 오늘의 쉼표 (`app-06`), 그림일기 (`app-09`), GreenWays 둘레길·자전거길 (`next-greenways`)                                                                           |
| **역량강화** | 기술 면접 모의 코치 (`app-04`), 독서 토론 (`app-10`), 영어 공부 (`app-11`), 역량 게임 연습장 (`app-12`), 프랑스어 공부 (`app-13`), 일본어 공부 (`app-14`), 스페인어 공부 (`app-15`) |
| **Tools**    | 스케줄러 (`app-05`), PLANA (`app-16`), 생활서류 비서 (`app-17`), Formeter (`app-18`), SSH 터미널 (`app-19`)                                                                             |

### 1.2 개별 서비스 상세 내용

|        슬롯        | 서비스명                             | 카테고리       |          독립 DB          | 주요 기능                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :----------------: | :----------------------------------- | :------------- | :------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|     `app-01`     | **스토리북 스튜디오**          | 그림, 기타     |     `story_tree.db`     | 초안과 지역·시간·참고 정보를 바탕으로 3단계 자동 스토리 확장, 트리/1:1 문장 비교 편집, 영문 프롬프트 번역 및 맞춤 삽화 이미지 생성·로컬 파일 저장 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
|     `app-02`     | **그림·명화 해설 도슨트**     | 그림           |             -             | 세계 명화 10선 갤러리 및 사용자 업로드 그림을 멀티모달 비전(Vision) 모델로 직접 관찰·분석하고 한국어 도슨트 해설로 보강 제공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
|     `app-03`     | **주식 정보 30초 체크**        | 주식           |     `stock_check.db`     | 리딩방·커뮤니티 주식 정보 글에서 주장을 분리해 DART 공시·주가 데이터와 대조 검증하고 투자 판단 훈련 사례 제공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
|     `app-04`     | **기술 면접 모의 코치**        | 기타           |   `interview_coach.db`   | 직무별 기술 면접 질문에 답변하면 채점표 기준으로 점수·빠진 핵심 포인트를 분석하고 심화 꼬리질문 생성                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
|     `app-05`     | **스마트 일정 스케줄러**       | 일상생활       |   `smart_scheduler.db`   | 자연어 일정 메모를 LLM으로 분석해 **목표 시각·진행 상태(시작전/진행 중/시작 예정/완료/지연/미완료 종료)·할일**을 자동 추출해 날짜별 스케줄러에 등록하며, 메모 수정 시 스케줄도 자동 업데이트                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
|     `app-06`     | **오늘의 쉼표**                | 일상생활, 기타 |     `daily_pause.db`     | 별자리·사주 기반 오늘의 운세 및 가벼운 성향테스트로 일상 속 휴식 제공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|     `app-07`     | **몬스터 디펜스**              | 게임           |    `squad_defense.db`    | 총병·경화병·중화병·포병 삼각 대형 스쿼드로 진격하는 몬스터 군단과 파괴 가능한 장애물(바위·통나무)·물웅덩이·보물 상자를 상대하는 웨이브 전투 게임. 보물 상자 타격으로 아군 수 증감 변환 및 무기 즉시 적용 지원, AI 다음 스테이지 생성 시 적 수·레벨·아이템 옵션과 Comment 커스터마이징 가능                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|     `app-08`     | **초원의 개구리**              | 게임           |     `aqua_quest.db`     | 20×20 이상 초원 맵에서 개구리가 물길과 3초 유지 임시 물 흔적(최대 10칸 이동 제한)을 활용해 고속 순찰 코브라를 피해 제한시간 내 모든 먹이를 사냥하는 게임. 오프라인 11개 난이도 프리셋 및 AI 다음 스테이지 생성(적 수·장애물 수/크기·먹이 수·Comment 커스터마이징) 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
|     `app-09`     | **그림일기**                   | 그림, 일상생활 | 없음 (접속자 PC 로컬 전용) | 오늘 날짜·실시간 날씨 자동 입력, **메인 화면 데이터 폴더의 `diary/` 하위 폴더**에 브라우저가 직접 저장(폴더 미설정 시 저장 차단, 서버는 임베딩·그림 생성만 담당). **일기별 개별 사용자 암호**(SHA-256 해시 대칭키 + HMAC-SHA256, 브라우저에서 암·복호화)로 `diary/YYYY/MM/*.diary.enc` 암호화 저장 및 **동일 암호 일기만 열람·연관 검색 격리**. 문단별 임베딩 벡터 평문 저장(`*.embeddings.json`)과 작성 중 실시간 코사인 유사도 연관 일기 추천, 저장 시 그림 동시 생성, 오늘 일기 자동 수정 모드, 연관/저장 일기 클릭 시 전용 풀스크린 뷰어, `Test 일기 작성`(5건 시드) 지원                                                                                                                                                                                                                                                                             |
|     `app-10`     | **독서 토론**                  | 일상생활, 기타 | 없음 (접속자 PC 로컬 전용) | **호스트 서버 미저장 · 접속자 PC 로컬 전용**(메인 화면에서 설정한 내 PC 데이터 폴더의 `bookclub/` 하위 폴더에 `book_meta.json`, `chapters/*.txt`, 토론 내역·임베딩 `discussions.json`을 직접 읽기/쓰기). 도서명만 입력 시 AI 지식 기반 토론, `.txt` 업로드 시 파일명 자동 제목 등록 및 순수 Python 파서로 **① 목차(Contents) → ② 본문 챕터 기호(Chapter I./CHAPTER II./제N장/Part 등) → ③ 30KB 이하 문단 단위** 3단계 자동 분리(목차·서문·삽화목록·Gutenberg 라이선스 제외). 챗봇이 4대 토론 관점을 한 번에 1가지씩 대화형으로 질문 후 추가 토론 여부 확인·자동 완료 처리. **스포일러 방지**, 이전 챕터 요약 + 필요 시 내 PC 로컬 원문 발췌 참조로 토큰 절약, **영어 기본 토론**(한국어 자동 영문 번역 전달 + `한국어 번역` 버튼) 및 **동일 도서 내 다른 챕터 토론 임베딩 기억 참조** 지원                                         |
|     `app-11`     | **영어 공부**                  | 역량강화       |    `english_study.db`    | 공항·버스정류장·택시정류장·길 물어보기·관광지·식당·술집·호텔·버스·택시·비행기·놀이동산·영화관·체육관·공원·마트·백화점·병원·약국·렌트카·부동산·사용자 지정 등 **22개 장소**와 각 장소별 **기본 6개 상황(모든 장소 이성친구 데이트 상황 포함, 3열 그리드·마우스 오버 시 상세 설명) + AI 추가 상황 선정 + 사용자 직접 상황 입력** 지원. 대화 시작 시 상단에 **장소·상황 맞춤 장면 그림 배너**(기본 21개 장소 전용 일러스트 + **사용자 지정 장소는 AI 이미지 모델로 자동 생성**, 그림일기와 동일한 기본 이미지 모델) 표시, **대화 중 특별 상황(매진·연속 좌석 없음·품절 등 돌발 변수) 실시간 추가·변경**, **1.5배 확대 대화 글자**, **교정·추천 표현 아이콘 클릭 토글**, **교정·더 자연스러운 표현 자동 저장 및 첫 화면 `복습하기`(최근 7일 랜덤 플래시카드 복습)** 지원(텍스트 기본 모델은 독서 토론과 동일) |
|     `app-12`     | **역량 게임 연습장**           | 게임, 역량강화 |     `brain_check.db`     | 기억 짝 찾기·규칙 찾기·색 글자 집중·도형 회전·원판 옮기기·숫자 순서 기억 6가지 게임으로 작업기억·추론·주의력·공간지각·계획·기억폭을 연습하고 AI 해설을 제공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
|     `app-13`     | **프랑스어 공부**              | 역량강화       |    `french_study.db`    | 영어 공부와 동일한 22개 장소·상황·장면 그림과 실전 프랑스어 회화 연습·교정·복습 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|     `app-14`     | **일본어 공부**                | 역량강화       |   `japanese_study.db`   | 영어 공부와 동일한 22개 장소·상황·장면 그림과 실전 일본어 회화 연습·교정·복습 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|     `app-15`     | **스페인어 공부**              | 역량강화       |    `spanish_study.db`    | 영어 공부와 동일한 22개 장소·상황·장면 그림과 실전 스페인어 회화 연습·교정·복습 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|     `app-16`     | **PLANA**                      | Tools          |        `plana.db`        | 회사 업무 기획서 작성·현황 분석·추진 일정·담당자 관리와 AI Tutor·PDF/Word 내보내기 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
|     `app-17`     | **생활서류 비서**              | Tools          | `life_doc/user_{id}.db` | 고지서·안내문 PDF/텍스트 분석으로 기한·금액·필요서류·할 일 체크리스트·D-Day 및 서류 챗봇 제공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|     `app-18`     | **Formeter**                   | Tools          |      `formeter.db`      | 수정 전·후 예시로 AI 변환 프롬프트를 생성하고 텍스트 파일을 AI 모델로 일괄 변환·다운로드                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
|     `app-19`     | **SSH 터미널**                 | Tools          |    `ssh_terminal.db`    | 외부 서버 SSH 터미널 접속, IP·ID·비밀번호 기반 AI 자동 접속 스크립트 생성, Logging Enable 시 원격 수신 데이터 실시간 필터링(일치 항목만 화면 표시·나머지는 별도 로그 파일 저장) 지원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
|  `next-pickit`  | **Pickit 취향 월드컵**         | 게임           |     `next_pickit.db`     | 음식·영화·책·여행 32강 이상형 월드컵으로 내 취향을 분석하고 결과 기록과 이미지를 저장 (비AI, API 비용 없음)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `next-greenways` | **GreenWays 둘레길·자전거길** | 일상생활       |   `next_greenways.db`   | 전국 코리아둘레길과 자전거길을 지도·사진·날씨로 조회하고, 내 주변 길 찾기·국토종주 목표 관리·완주 기록 저장 지원 (비AI, 공공데이터 키 없이도 예시 둘레길 + 전국 자전거길 CSV로 동작)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|      대시보드      | **비서 챗봇**                  | 포털 공통      |     `user_cache.db`     | 로그인 시 오늘의 날씨·주요 뉴스 브리핑과 자유 대화 제공, 서비스 화면 이용 후 메인 대시보드 복귀 시 당일 대화 내역 유지(날짜 변경 시 자동 초기화)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

### 1.3 서비스별 상세 README 문서 (`documents/`)

각 서비스의 **개요 · 구조 · 필요한 env 및 기타 설정 · 주요 구현내용 · 실행 방법 및 주의할 점**은 아래 개별 문서에서 확인할 수 있습니다.

- `app-01` [스토리북 스튜디오_Readme.md](<./documents/스토리북%20스튜디오_Readme.md>)
- `app-02` [그림·명화 해설 도슨트_Readme.md](<./documents/그림·명화%20해설%20도슨트_Readme.md>)
- `app-03` [주식 정보 30초 체크_Readme.md](<./documents/주식%20정보%2030초%20체크_Readme.md>)
- `app-04` [기술 면접 모의 코치_Readme.md](<./documents/기술%20면접%20모의%20코치_Readme.md>)
- `app-05` [스마트 일정 스케줄러_Readme.md](<./documents/스마트%20일정%20스케줄러_Readme.md>)
- `app-06` [오늘의 쉼표_Readme.md](<./documents/오늘의%20쉼표_Readme.md>)
- `app-07` [몬스터 디펜스_Readme.md](<./documents/몬스터%20디펜스_Readme.md>)
- `app-08` [초원의 개구리_Readme.md](<./documents/초원의%20개구리_Readme.md>)
- `app-09` [그림일기_Readme.md](./documents/그림일기_Readme.md)
- `app-10` [독서 토론_Readme.md](<./documents/독서%20토론_Readme.md>)
- `app-11` [영어 공부_Readme.md](<./documents/영어%20공부_Readme.md>)
- `app-12` [역량 게임 연습장_Readme.md](<./documents/역량%20게임%20연습장_Readme.md>)
- `app-13` [프랑스어 공부_Readme.md](<./documents/프랑스어%20공부_Readme.md>)
- `app-14` [일본어 공부_Readme.md](<./documents/일본어%20공부_Readme.md>)
- `app-15` [스페인어 공부_Readme.md](<./documents/스페인어%20공부_Readme.md>)
- `app-16` [PLANA_Readme.md](./documents/PLANA_Readme.md)
- `app-17` [생활서류 비서_Readme.md](<./documents/생활서류%20비서_Readme.md>)
- `app-18` [Formeter_Readme.md](./documents/Formeter_Readme.md)
- `app-19` [SSH 터미널_Readme.md](<./documents/SSH%20터미널_Readme.md>)
- `next-pickit` [README_PICKIT.md](./README_PICKIT.md)
- `next-greenways` [GreenWays_Readme.md](./documents/GreenWays_Readme.md)
- `대시보드` [비서 챗봇_Readme.md](<./documents/비서%20챗봇_Readme.md>)

---

## 2. 포털 주요 기능

- **회원가입 · 로그인 및 비로그인 접근 차단**
  - 회원가입 시 **사용자 ID(`username`), 이름(`name`), E-mail(`email`), 비밀번호(`password`)**를 입력받으며, E-mail은 소문자 정규화(`strip().lower()`) 후 DB `UNIQUE` 제약으로 **중복 가입을 차단(`409 Conflict`)**합니다.
  - Frontend(`ProtectedRoute`)와 Backend(`get_current_user` JWT 검증 + DB 실존 확인) 이중 가드로 비로그인 접근을 전면 차단합니다.
- **관리자(Admin) 콘솔 (`/admin`)**
  - 서버 시작 시 `backend/.env`의 `ADMIN_USERNAME`, `ADMIN_PASSWORD` 설정으로 관리자 계정을 자동 생성·동기화합니다.
  - 등록된 사용자의 **이름, E-mail, 권한(`USER`/`ADMIN`), 비밀번호** 변경 및 삭제(삭제 시 이용 로그 `ON DELETE CASCADE`), 특정 E-mail(`EXACT`) 또는 도메인(`DOMAIN`) **가입 차단 등록·해제(`403 Forbidden`)**를 지원합니다.
- **대시보드 · 추천 · 카테고리 분류 (`/`)**
  - **오늘의 날씨 배너**, **비서 챗봇**, **추천 서비스**(나의 추천 Top 3 / 전체 인기 Top 3), **오늘의 뉴스(RSS)**, **전체 서비스(카테고리 탭 및 섹션)**를 한 화면에서 제공합니다.
  - 서비스 아이콘 클릭 시 세션 시작(`POST /api/usage/start`), 주기적 `heartbeat`, 이탈/종료 시 `end`(`keepalive: true`)로 클릭 수와 체류 시간을 집계해 추천 순위에 반영합니다.
- **상단 헤더 `Model 설정` 모달 (공급자 · 서비스별 다중 모델 독립 설정)**
  - 헤더의 **`Model 설정`** 버튼에서 전역 공급자(`OpenAI`, `NVIDIA`, `Custom`)를 선택하고, 각 서비스의 **텍스트·이미지·비전·임베딩** 등 1개 또는 2개 이상 모델 슬롯을 서비스별로 독립 설정할 수 있습니다.
  - **공급자별 주요 기본 모델**:
    - **OpenAI**: 텍스트 `gpt-6-luna` (선택 `gpt-6.1-terra`), 이미지 `gpt-image-2.5-flare`, 임베딩 `text-embedding-3-small`
    - **NVIDIA**: 텍스트 `z-ai/glm-5.3-flash`, 비전 `qwen3-v1-32b`, 이미지 `Qwen-Image`, 임베딩 `nvidia/nemotron-3.5-embed-8b`
    - **Custom**: 스토리북·스케줄러 텍스트 `solar-open-100b`, 비전 `qwen3-vl-32b`, 이미지 `Qwen-Image`, 임베딩 `qwen3-embedding-4b`
  - **그림일기(`app-09`)**의 이미지 생성 기본 모델은 **스토리북 스튜디오(`app-01`)**와 동일하게 시작하지만, 설정 변경 시 서로 동기화되지 않고 각각 독립적으로 변경할 수 있습니다.
- **서비스 간 무영향(Zero Cross-Impact) 격리 구조**
  - Backend(`backend/app/ai_modules/{slug}/`, `registry.py`)와 Frontend(`frontend/src/ai_apps/{AppName}/`, `registry.js`)를 서비스별 독립 폴더 및 독립 SQLite DB로 분리하며, `ServiceErrorBoundary`와 `/api/ai-apps/{slug}/run` 예외 격리 래퍼로 특정 서비스 장애가 다른 서비스에 전파되지 않습니다.

---

## 3. 기술 스택 및 디렉토리 구조

- **Backend**: Python 3.12+, FastAPI, SQLAlchemy, SQLite, PyJWT, bcrypt, OpenAI Python SDK
- **Frontend**: React 18, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **E2E Verification**: Playwright (`@playwright/test`)

```text
next/
├── DESIGN.md                        # 전체 시스템 설계서
├── README.md                        # 프로젝트 소개, 서비스 목록 및 실행 가이드
├── .gitignore                       # .venv, .env, *.db, node_modules 등 제외
├── .venv/                           # Python 가상환경 (워크스페이스 루트 또는 backend/.venv)
├── backend/
│   ├── .env-example                 # 백엔드 환경변수 템플릿
│   ├── .env                         # 실제 환경변수 (Git 제외)
│   ├── requirements.txt             # 백엔드 패키지 목록
│   ├── app/
│   │   ├── main.py                  # FastAPI 엔트리포인트 및 lifespan 시딩
│   │   ├── core/                    # config.py, security.py, openai_client.py, service_model_specs.py
│   │   ├── db/                      # database.py, seed.py (서비스/카테고리 정의), user_cache_db.py
│   │   ├── models/                  # user, blocked_email, service, usage, ai_setting
│   │   ├── schemas/                 # Pydantic 요청/응답 스키마
│   │   ├── services/                # email_policy, tracker, recommendation, weather, rss_news, assistant
│   │   ├── ai_modules/              # 21개 독립 서비스 패키지 및 registry.py
│   │   │   ├── story_tree/          # app-01 스토리북
│   │   │   ├── art_docent/          # app-02 그림해설
│   │   │   ├── stock_check/         # app-03 주식 정보 30초 체크
│   │   │   ├── interview_coach/     # app-04 기술 면접 모의 코치
│   │   │   ├── smart_scheduler/     # app-05 스케줄러
│   │   │   ├── daily_pause/         # app-06 오늘의 쉼표
│   │   │   ├── squad_defense/       # app-07 몬스터 디펜스
│   │   │   ├── aqua_quest/          # app-08 초원의 개구리
│   │   │   ├── picture_diary/       # app-09 그림일기 (임베딩·그림 생성, 저장은 브라우저)
│   │   │   ├── reading_club/        # app-10 독서 토론 (목차/챕터/30KB 분리·접속자 PC 로컬 전용)
│   │   │   ├── english_study/       # app-11 영어 공부
│   │   │   ├── brain_check/         # app-12 역량 게임 연습장
│   │   │   ├── french_study/        # app-13 프랑스어 공부
│   │   │   ├── japanese_study/      # app-14 일본어 공부
│   │   │   ├── spanish_study/       # app-15 스페인어 공부
│   │   │   ├── plana/               # app-16 PLANA
│   │   │   ├── life_doc/            # app-17 생활서류 비서
│   │   │   ├── formeter/            # app-18 Formeter
│   │   │   ├── ssh_terminal/        # app-19 SSH 터미널
│   │   │   ├── next_pickit/         # next-pickit Pickit 취향 월드컵
│   │   │   └── next_greenways/      # next-greenways GreenWays 둘레길·자전거길
│   │   └── routers/                 # auth, admin, services, usage, ai_settings, assistant, news, weather, ai_apps
│   └── tests/                       # pytest 단위/통합 테스트
├── frontend/
│   ├── .env-example                 # 프론트엔드 환경변수 템플릿
│   ├── .env                         # 프론트엔드 로컬 설정 (Git 제외)
│   ├── package.json
│   ├── public/                      # 서비스 아이콘(/service-icons), 게임 스프라이트, 명화 이미지
│   └── src/
│       ├── api/                     # Axios 클라이언트 (JWT 자동 첨부)
│       ├── context/                 # AuthContext.jsx
│       ├── components/              # Header, AiModelSettingsModal, AssistantChatbot, RecommendBanner, ServiceIconCard 등
│       ├── hooks/                   # useUsageTracker.js
│       ├── ai_apps/                 # 21개 독립 서비스 React UI 및 registry.js
│       │   ├── StoryTreeApp/        # app-01 스토리북
│       │   ├── ArtDocentApp/        # app-02 그림해설
│       │   ├── StockCheckApp/       # app-03 주식 정보 30초 체크
│       │   ├── InterviewCoachApp/   # app-04 기술 면접 모의 코치
│       │   ├── SmartSchedulerApp/   # app-05 스케줄러
│       │   ├── DailyPauseApp/       # app-06 오늘의 쉼표
│       │   ├── SquadDefenseApp/     # app-07 몬스터 디펜스
│       │   ├── AquaQuestApp/        # app-08 초원의 개구리
│       │   ├── PictureDiaryApp/     # app-09 그림일기
│       │   ├── ReadingClubApp/      # app-10 독서 토론
│       │   ├── EnglishStudyApp/     # app-11 영어 공부
│       │   ├── BrainCheckApp/       # app-12 역량 게임 연습장
│       │   ├── FrenchStudyApp/      # app-13 프랑스어 공부
│       │   ├── JapaneseStudyApp/    # app-14 일본어 공부
│       │   ├── SpanishStudyApp/     # app-15 스페인어 공부
│       │   ├── PlanaApp/            # app-16 PLANA
│       │   ├── LifeDocApp/          # app-17 생활서류 비서
│       │   ├── FormeterApp/         # app-18 Formeter
│       │   ├── SshTerminalApp/      # app-19 SSH 터미널
│       │   ├── PickitApp/           # next-pickit Pickit 취향 월드컵
│       │   └── GreenWaysApp/        # next-greenways GreenWays 둘레길·자전거길
│       └── pages/                   # LoginPage, RegisterPage, DashboardPage, AdminPage, AppWorkspacePage
└── e2e/
    ├── package.json
    ├── playwright.config.ts         # Backend + Frontend 자동 기동 및 테스트 DB 격리
    ├── fixtures/                    # auth.fixture.ts (.env 참조 및 DB 초기화)
    └── tests/                       # 코어 스펙 및 tests/apps/*.spec.ts 서비스 단독 스펙
```

---

## 4. 사전 준비 및 환경변수 설정

### 4.1 등록해야 하는 API Key 및 필수 시크릿 한눈에 보기 (`backend/.env`)

모든 API Key와 시크릿은 **`backend/.env`에만 등록**합니다(`frontend/.env` 및 Git 저장소에는 절대 넣지 마세요).

| 구분                  | 환경변수명             |   필수 여부   | 사용 서비스                                       | 발급처 / 주의사항                                                                                                                                                  |
| :-------------------- | :--------------------- | :------------: | :------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI 공급자**   | `OPENAI_API_KEY`     | **필수** | 전체 AI 서비스 (`app-01`~`app-19`), 비서 챗봇 | [OpenAI Platform](https://platform.openai.com/) · 플레이스홀더 그대로 두면 서버 기동 차단                                                                          |
| **AI 공급자**   | `NVIDIA_API_KEY`     |      선택      | `Model 설정`에서 NVIDIA 공급자 선택 시          | [NVIDIA Build (NIM)](https://build.nvidia.com/) · 텍스트·VLM·GenAI 이미지·임베딩 공용                                                                           |
| **AI 공급자**   | `CUSTOM_AI_API_KEY`  |      선택      | `Model 설정`에서 Custom 공급자 선택 시          | Ollama·vLLM·OpenRouter 등 OpenAI 호환 서버 인증 키 (`CUSTOM_AI_BASE_URL`과 함께 설정)                                                                          |
| **외부 데이터** | `DART_API_KEY`       |      선택      | 주식 정보 30초 체크 (`app-03`)                  | [금융감독원 OpenDART](https://opendart.fss.or.kr/) · 미설정 시 공시 대조 부분 결과, 훈련 신규 사례 미생성                                                          |
| **외부 데이터** | `DATA_GO_KR_API_KEY` |      선택      | 주식 정보 30초 체크 (`app-03`)                  | [공공데이터포털](https://www.data.go.kr/) (금융위원회 주식시세정보) · 미설정 시 시세 대조 불가                                                                     |
| **외부 데이터** | `GREENWAYS_DATA_KEY` |      선택      | GreenWays 둘레길·자전거길 (`next-greenways`)   | [공공데이터포털](https://www.data.go.kr/) (두루누비·국문 관광정보·관광사진·기상청 단기예보) · 미설정 시 예시 둘레길 5개 + 전국 자전거길 CSV로 동작              |
| **지도·장소**  | `KAKAO_REST_API_KEY` |      선택      | 스케줄러 (`app-05`)                             | [카카오 디벨로퍼스](https://developers.kakao.com/console/app) REST API 키 · 예약 매장 전화번호·주소 자동 조회 (**[제품 설정 > 카카오맵 > 활성화 ON]** 필수) |
| **포털 보안**   | `JWT_SECRET_KEY`     | **필수** | 포털 전체 인증                                    | 임의의 64자 이상 랜덤 비밀 문자열 · 플레이스홀더 불가                                                                                                             |
| **관리자 계정** | `ADMIN_PASSWORD`     | **필수** | 관리자 콘솔 (`/admin`)                          | 초기 관리자(`ADMIN_USERNAME`) 자동 시딩 비밀번호 · 플레이스홀더 불가                                                                                            |

> **API Key가 필요 없는 기능**:
>
> - **로컬 TTS (Kokoro)**: `독서 토론(app-10)`, `영어·프랑스어·일본어·스페인어 공부(app-11/13/14/15)`는 API Key 없이 루트의 `download_kokoro.bat`으로 모델 파일 2개만 내려받으면 됩니다.
> - **날씨 · 뉴스 RSS · 네이버 지도/플레이스 링크**: 별도 API Key 없이 동작합니다.
> - **비용 없는 로컬 테스트**: `OPENAI_MOCK_MODE=true`, `EXTERNAL_DATA_MOCK_MODE=true`로 설정하면 외부 API Key를 소비하지 않고 모의 응답으로 테스트할 수 있습니다.

### 4.2 Backend 전체 환경변수 상세 (`backend/.env`)

`backend/.env-example`을 복사해 `backend/.env`를 생성한 뒤 실제 값을 입력합니다.

```powershell
Copy-Item backend\.env-example backend\.env
```

> **중요**: `OPENAI_API_KEY`, `JWT_SECRET_KEY`, `ADMIN_PASSWORD`는 `config.py`에 기본값이 없으며, 비어 있거나 `.env-example`의 예시 문자열(`change-this-...`, `sk-your-openai-api-key-here`)이 그대로 남아 있으면 서버가 기동되지 않습니다.

| 구분                 | 변수명                                                                | 설명                               | 기본값 / 비고                                        |
| :------------------- | :-------------------------------------------------------------------- | :--------------------------------- | :--------------------------------------------------- |
| **OpenAI**     | `OPENAI_API_KEY`                                                    | OpenAI API 키                      | 필수 (플레이스홀더 불가)                             |
|                      | `OPENAI_DEFAULT_MODEL`, `OPENAI_MODELS`                           | 기본 모델 및 선택 목록             | `gpt-6-luna` / `gpt-6-luna,gpt-6.1-terra`        |
|                      | `OPENAI_IMAGE_MODEL`, `OPENAI_EMBEDDING_MODEL`                    | 이미지·임베딩 기본 모델           | `gpt-image-2.5-flare` / `text-embedding-3-small` |
|                      | `OPENAI_MOCK_MODE`                                                  | API 모킹 모드 (`true`/`false`) | 로컬 테스트 시 `true` 권장                         |
| **NVIDIA**     | `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`                               | NVIDIA NIM 키 및 엔드포인트        | `https://integrate.api.nvidia.com/v1`              |
|                      | `NVIDIA_DEFAULT_MODEL`, `NVIDIA_VISION_MODEL`                     | 텍스트·비전 기본 모델             | `z-ai/glm-5.3-flash` / `qwen3-v1-32b`            |
|                      | `NVIDIA_IMAGE_MODEL`, `NVIDIA_EMBEDDING_MODEL`                    | 이미지·임베딩 기본 모델           | `Qwen-Image` / `nvidia/nemotron-3.5-embed-8b`    |
| **Custom**     | `CUSTOM_AI_API_KEY`, `CUSTOM_AI_BASE_URL`                         | Ollama/vLLM 등 호환 서버 설정      | `http://localhost:11434/v1`                        |
|                      | `CUSTOM_AI_STORY_MODEL`, `CUSTOM_AI_SCHEDULER_MODEL`              | 스토리북·스케줄러 기본 모델       | `solar-open-100b`                                  |
|                      | `CUSTOM_AI_IMAGE_MODEL`, `CUSTOM_AI_EMBEDDING_MODEL`              | 이미지·임베딩 기본 모델           | `Qwen-Image` / `qwen3-embedding-4b`              |
| **보안·DB**   | `DATABASE_URL`, `SERVICE_DB_DIR`                                  | 메인 DB 및 서비스별 DB 디렉터리    | `sqlite:///./app.db`                               |
|                      | `JWT_SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`                   | JWT 서명 비밀키 및 만료(분)        | 필수 / `60`                                        |
|                      | `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_EMAIL`               | 초기 관리자 자동 시딩 계정         | `ADMIN_PASSWORD` 필수                              |
| **포털·외부** | `REC_WEIGHT_CLICK`, `REC_WEIGHT_DURATION`                         | 추천 점수 가중치                   | 각 `0.5`                                           |
|                      | `WEATHER_DEFAULT_CITY`, `RSS_FEED_URL`, `RSS_NEWS_LIMIT`        | 날씨 기본 도시 및 뉴스 RSS         | `수원`, Google 뉴스, `5`                         |
|                      | `DART_API_KEY`, `DATA_GO_KR_API_KEY`, `EXTERNAL_DATA_MOCK_MODE` | 주식 정보 30초 체크 외부 API       | 선택 (`false`)                                     |
|                      | `KAKAO_REST_API_KEY`                                                | 스케줄러 매장 전화번호·주소 조회  | 선택 (카카오맵 활성화 필요)                          |
|                      | `GREENWAYS_DATA_KEY`                                                | GreenWays 둘레길·사진·날씨 조회  | 선택 (미설정 시 예시 둘레길 + 자전거길 CSV)          |

### 4.3 Frontend 환경변수 (`frontend/.env`)

```powershell
Copy-Item frontend\.env-example frontend\.env
```

- `VITE_API_BASE_URL=http://localhost:8000`
- `VITE_HEARTBEAT_INTERVAL_MS=15000`
- 주의: `OPENAI_API_KEY`나 `ADMIN_PASSWORD` 같은 시크릿은 절대 `frontend/.env`에 넣지 마세요.

---

## 5. 설치 및 실행 방법 (Windows PowerShell 기준)

### 5.1 Backend 가상환경 구축 및 실행

```powershell
# 가상환경 생성 및 패키지 설치
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# FastAPI 서버 실행 (http://localhost:8000)
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- API Swagger 문서: `http://localhost:8000/docs`
- 헬스 체크: `GET http://localhost:8000/api/health`

### 5.2 Frontend 설치 및 실행

새 터미널을 열어 프론트엔드 개발 서버를 실행합니다.

```powershell
Set-Location frontend
npm install
npm run dev
```

- 웹 포털 접속 주소: `http://localhost:5173`

---

## 6. 기본 사용 흐름

1. **로그인 · 회원가입 (`/login`, `/register`)**: 비로그인 상태로 접속 시 `/login`으로 이동하며, 가입 후 로그인해 대시보드에 진입합니다.
2. **메인 대시보드 (`/`)**:
   - **내 PC 데이터 폴더 설정** 카드에서 그림일기·독서 토론 데이터를 저장할 폴더를 선택합니다.
   - 상단 헤더의 **`Model 설정`** 버튼에서 공급자(OpenAI/NVIDIA/Custom)와 서비스별 모델 슬롯을 언제든 변경할 수 있습니다.
   - **오늘의 날씨**, **비서 챗봇**, **추천 서비스 (개인 Top 3 · 전체 인기 Top 3)**, **오늘의 뉴스 (RSS)**가 표시됩니다.
   - 하단 **전체 서비스**에서 **전체 / 그림 / 게임 / 주식 / 일상생활 / 기타** 카테고리 탭으로 원하는 서비스를 탐색하고 실행합니다.
3. **서비스 이용 (`/apps/:slug`)**:
   - 서비스 아이콘 클릭 시 클릭 수가 기록되고 상단에서 연결 시간이 집계됩니다.
   - **그림일기(`app-09`)**와 **독서 토론(`app-10`)**은 메인 화면의 **`내 PC 데이터 폴더 설정`**에서 고른 폴더 아래 `diary/`, `bookclub/` 하위 폴더에 저장합니다(Chrome·Edge 필요, 폴더는 한 번만 지정하고 브라우저 재시작 후에는 `접근 권한 허용`만 누르면 됩니다).
   - **그림일기(`app-09`)**는 사용자 암호를 입력한 뒤 일기를 작성·저장합니다. 일기마다 서로 다른 암호를 지정할 수 있으며, 입력한 암호와 일치하는 일기만 목록과 연관 일기에 표시됩니다.
4. **관리자 콘솔 (`/admin`)**: 관리자 계정 로그인 시 헤더의 **관리자 설정** 버튼으로 사용자 정보 수정·삭제 및 이메일/도메인 차단 정책을 관리할 수 있습니다.

---

## 7. 테스트 실행 방법 및 의존성 분리

배포용 패키지와 테스트용 패키지를 분리해 운영 배포 이미지에 `pytest-cov` 등이 포함되지 않도록 관리합니다.

- **배포용**: `backend/requirements.txt` (`pytest`, `pytest-asyncio`, `pytest-cov` 제외)
- **테스트용**: `backend/requirements-test.txt` (`-r requirements.txt` + `pytest`, `pytest-asyncio`, `pytest-cov`)

```powershell
# 테스트용 패키지 설치 (최초 1회)
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-test.txt
```

### 7.1 실행 스크립트 (`OPENAI_MOCK_MODE=true` 강제)

```powershell
# 1) Backend 단위·통합 테스트 (pytest)
.\run_pytest.bat
.\run_pytest.bat tests\test_eda_tool.py -v

# 2) Backend 테스트 + 라인 커버리지 측정 (backend\htmlcov\index.html 생성)
.\run_pytest_cov.bat
.\run_pytest_cov.bat tests\test_eda_tool.py

# 3) Web E2E 테스트 (Playwright, 기본 포트 8123 / 5273)
.\run_e2e.bat
.\run_e2e.bat tests/main-dashboard.spec.ts
```

### 7.2 서비스별 필수 요구사항 · API Key · 환경변수 총정리 (24개 App)

> 공통 AI 공급자 키는 **사용하는 공급자 1개 이상**만 `backend/.env`에 설정하면 됩니다 (`OPENAI_API_KEY` / `NVIDIA_API_KEY` / `CUSTOM_AI_API_KEY`).
> 테스트 시에는 `OPENAI_MOCK_MODE=true`, `EXTERNAL_DATA_MOCK_MODE=true`를 사용하여 외부 API Key가 소비되지 않습니다.
> 모든 서비스는 AI 모델 호출 실패 시 상단 전역 알림(`AiErrorAlert`, `role="alert"`)으로 **실패한 서비스 슬롯 · HTTP 상태 코드 · 상세 원인**을 즉시 표시합니다.

|        슬롯        | 서비스명                     | 필수 AI API Key / 슬롯                                   | 추가 API Key / 외부 설정                                   | 추가 패키지 / 로컬 요구사항                                              |
| :-----------------: | :--------------------------- | :------------------------------------------------------- | :--------------------------------------------------------- | :----------------------------------------------------------------------- |
|     `app-01`     | 스토리북                     | 텍스트 + 이미지 (`OPENAI_STORY_MODEL` 등)              | -                                                          | -                                                                        |
|     `app-02`     | 그림해설                     | 비전(`VISION`) + 텍스트 (`OPENAI_DOCENT_TEXT_MODEL`) | -                                                          | 명화 10선 정적 이미지 (`frontend/public/artworks`)                     |
|     `app-03`     | 주식 정보 30초 체크          | 텍스트 (`OPENAI_STOCK_MODEL`)                          | `DART_API_KEY`, `DATA_GO_KR_API_KEY` (선택, Mock 가능) | `EXTERNAL_DATA_MOCK_MODE=true` 테스트 가능                             |
|     `app-04`     | 기술 면접 모의 코치          | 텍스트 (`OPENAI_INTERVIEW_MODEL`)                      | -                                                          | -                                                                        |
|     `app-05`     | 스케줄러                     | 텍스트 (`OPENAI_SCHEDULER_MODEL`)                      | `KAKAO_REST_API_KEY` (선택, 매장 전화·지도 조회)        | 카카오 디벨로퍼스 `[카카오맵/로컬]` 활성화                             |
|     `app-06`     | 오늘의 쉼표                  | 텍스트 (`OPENAI_DEFAULT_MODEL`)                        | -                                                          | -                                                                        |
|     `app-07`     | 몬스터 디펜스                | 텍스트 (`OPENAI_BATTLE_MODEL`)                         | -                                                          | -                                                                        |
|     `app-08`     | 초원의 개구리                | 텍스트 (`OPENAI_GAME_MODEL`)                           | -                                                          | 프리셋 11개는 오프라인 동작                                              |
|     `app-09`     | 그림일기                     | 임베딩(`EMBEDDING`) + 이미지(`IMAGE`)                | -                                                          | **로컬 폴더 설정 필수** (`diary/` 하위 암호화 저장, Chrome/Edge) |
|     `app-10`     | 독서 토론                    | 텍스트 + 임베딩(`EMBEDDING`)                           | -                                                          | **로컬 폴더 설정 필수** (`bookclub/`), Kokoro TTS 모델(선택)     |
|     `app-11`     | 영어 공부                    | 텍스트 + 이미지(커스텀 장소)                             | -                                                          | Kokoro TTS 모델(선택, 미설치 시 브라우저 TTS)                            |
|     `app-12`     | 역량 게임 연습장             | 텍스트 (`OPENAI_GAME_MODEL`)                           | -                                                          | -                                                                        |
|     `app-13`     | 프랑스어 공부                | 텍스트 + 이미지(커스텀 장소)                             | -                                                          | Kokoro TTS 모델(선택)                                                    |
|     `app-14`     | 일본어 공부                  | 텍스트 + 이미지(커스텀 장소)                             | -                                                          | Kokoro TTS(`fugashi`, `unidic-lite`, `jaconv`)                     |
|     `app-15`     | 스페인어 공부                | 텍스트 + 이미지(커스텀 장소)                             | -                                                          | Kokoro TTS 모델(선택)                                                    |
|     `app-16`     | PLANA                        | 텍스트 (`OPENAI_DEFAULT_MODEL`)                        | -                                                          | 전용 REST Router (`plana/router.py`)                                   |
|     `app-17`     | 생활서류 비서                | 텍스트 (`OPENAI_DEFAULT_MODEL`)                        | -                                                          | `pypdf` (PDF 텍스트 추출), 전용 Router (`life_doc/router.py`)        |
|     `app-18`     | Formeter                     | 텍스트 (`OPENAI_DEFAULT_MODEL`)                        | -                                                          | -                                                                        |
|     `app-19`     | SSH 터미널                   | 텍스트 (AI 로그 필터 생성 시)                            | 외부 SSH 접속 정보(호스트·계정·비밀번호)                 | `paramiko`, **로컬 폴더(`sshlog/`)** 1MB 분할 저장             |
|     `app-20`     | EDA Tool                     | 텍스트 (Time 감지 · AI Python 검색 · AI CSV 분리)      | -                                                          | `openpyxl` (Excel `.xlsx` 지원)                                      |
|   `next-pickit`   | Pickit 취향 월드컵           | 없음 (비AI)                                              | -                                                          | API 비용 없음                                                            |
| `next-greenways` | GreenWays 둘레길·자전거길   | 없음 (비AI)                                              | `GREENWAYS_DATA_KEY` (선택)                              | 미설정 시 예시 데이터로 동작                                             |
| `next-careermate` | CareerMate 직업 흥미 검사    | 없음 (비AI)                                              | -                                                          | API 비용 없음                                                            |
| `next-buddytrip` | BuddyTrip 반려동물 동반 여행 | 없음 (비AI)                                              | `BUDDYTRIP_DATA_KEY` 또는 `GREENWAYS_DATA_KEY` (선택)  | 미설정 시 예시 데이터로 동작                                             |
|      대시보드      | 비서 챗봇                    | 텍스트 (`OPENAI_ASSISTANT_MODEL`)                      | `WEATHER_DEFAULT_CITY`, `RSS_FEED_URL` (선택)          | -                                                                        |

### 7.3 수동 테스트 명령어 (참고)

```powershell
# Backend
Set-Location backend
..\.venv\Scripts\python.exe -m pytest -v

# Web E2E
Set-Location e2e
npm install
npx playwright install chromium
npx playwright test
```

---

## 8. 신규 서비스 추가 방법 (격리 개발 가이드)

새로운 서비스(`{slug}`)를 추가할 때 기존 포털 코어나 다른 서비스 코드를 수정하지 않고 독립적으로 확장할 수 있습니다.

1. **서비스·카테고리·모델 스펙 등록**:
   - `backend/app/db/seed.py`: `DEFAULT_SERVICES` 및 `SERVICE_CATEGORY_MAP`에 신규 서비스 메타데이터와 소속 카테고리(복수 지정 가능) 등록
   - `backend/app/core/service_model_specs.py`: `SERVICE_MODEL_SPECS`에 서비스별 모델 슬롯 등록
2. **Backend 구현**:
   - `backend/app/ai_modules/{slug}/` 폴더에 스키마·DB·핸들러 작성 (`app/core/openai_client.py` 사용)
   - `backend/app/ai_modules/registry.py`의 `SERVICE_HANDLERS["{slug}"]`에 등록
   - `backend/tests/test_{slug}.py` 단독 테스트 작성
3. **Frontend 구현**:
   - `frontend/src/ai_apps/{AppName}/index.jsx` 작성 및 아이콘 이미지(`frontend/public/service-icons/{slug}.*`) 추가
   - `frontend/src/ai_apps/registry.js` 및 `frontend/src/components/ServiceIconCard.jsx`의 `SERVICE_IMAGE_MAP`에 등록
4. **E2E 검증**:
   - `e2e/tests/apps/{slug}.spec.ts` 단독 스펙 및 전체 회귀 테스트 실행

---

## 9. 화면 와이어프레임 (UI 구성)

현재 구현(`frontend/src/`) 기준의 **공통/인증/관리자 화면**, **Main 대시보드**, **공통 앱 워크스페이스**, 그리고 **등록된 전체 24개 애플리케이션**의 화면 구성을 ASCII 와이어프레임으로 정리했습니다.

---

### 목차

1. [공통 레이아웃 및 인증·관리자 화면](#1-공통-레이아웃-및-인증관리자-화면)
   - 공통 헤더 (`Header.jsx`) & 모달
   - 로그인 / 회원가입 (`LoginPage`, `RegisterPage`)
   - 관리자 콘솔 (`AdminPage`)
2. [Main 화면 — 대시보드 (`DashboardPage`)](#2-main-화면--대시보드-dashboardpage)
3. [공통 앱 워크스페이스 (`AppWorkspacePage`)](#3-공통-앱-워크스페이스-appworkspacepage)
4. [개별 애플리케이션 화면 와이어프레임 (24개)](#4-개별-애플리케이션-화면-와이어프레임-24개)
   - `app-01` 스토리북 (`StoryTreeApp`)
   - `app-02` 그림해설 (`ArtDocentApp`)
   - `app-03` 주식 정보 30초 체크 (`StockCheckApp`)
   - `app-04` 기술 면접 모의 코치 (`InterviewCoachApp`)
   - `app-05` 스케줄러 (`SmartSchedulerApp`)
   - `app-06` 오늘의 쉼표 (`DailyPauseApp`)
   - `app-07` 몬스터 디펜스 (`SquadDefenseApp`)
   - `app-08` 초원의 개구리 (`AquaQuestApp`)
   - `app-09` 그림일기 (`PictureDiaryApp`)
   - `app-10` 독서 토론 (`ReadingClubApp`)
   - `app-11` 영어 공부 (`EnglishStudyApp`)
   - `app-12` 역량 게임 연습장 (`BrainCheckApp`)
   - `app-13` 프랑스어 공부 (`FrenchStudyApp`)
   - `app-14` 일본어 공부 (`JapaneseStudyApp`)
   - `app-15` 스페인어 공부 (`SpanishStudyApp`)
   - `app-16` PLANA (`PlanaApp`)
   - `app-17` 생활서류 비서 (`LifeDocApp`)
   - `app-18` Formeter (`FormeterApp`)
   - `app-19` SSH 터미널 (`SshTerminalApp`)
   - `app-20` EDA Tool (`EdaToolApp`)
   - `next-pickit` Pickit 취향 월드컵 (`PickitApp`)
   - `next-greenways` GreenWays (`GreenWaysApp`)
   - `next-careermate` CareerMate (`CareerMateApp`)
   - `next-buddytrip` BuddyTrip (`BuddyTripApp`)

---

### 1. 공통 레이아웃 및 인증·관리자 화면

### 1.1 공통 상단 헤더 (`Header.jsx`) + 전역 경고 배너 (`AiErrorAlert.jsx`)

```text
+---------------------------------------------------------------------------------------------------+
| [NEXT 로고 아이콘] NEXT     [관리자 설정*] [내 정보(이름님) ⚠] [Model 설정·공급자] [위치 설정·도시] [폴더 설정·상태] [로그아웃] |
+---------------------------------------------------------------------------------------------------+
| (오류 발생 시) [⚠ AI 모델 호출 실패 Alert — 정확한 실패 원인 표시                              X] |
+---------------------------------------------------------------------------------------------------+
  * 관리자 설정: ADMIN 권한일 때만 표시
  * 내 정보 배지: 영어 이름/성별 미입력 시 '영어 이름·성별 입력' 노란 배지 표시
  * 폴더 설정: 미설정/권한필요 시 빨간 경고 스타일, 설정 완료 시 초록 + 폴더명 배지
```

- 연결 모달:
  - `ProfileModal`: 내 정보 (이름, 영어 이름, 성별) 수정
  - `AiModelSettingsModal`: 전역 공급자(`OpenAI` / `NVIDIA` / `Custom`) 및 서비스별 다중 모델 슬롯 설정
  - `LocationSettingsModal`: 날씨 기준 도시 수동 설정 / IP 자동 감지 전환
  - `DataDirectorySettings`: 내 PC 로컬 데이터 폴더 지정 및 권한 재허용 (`diary/`, `bookclub/`, `sshlog/`)

### 1.2 로그인 (`/login`) · 회원가입 (`/register`)

```text
+--------------------------------------------------+
|               [NEXT] 통합 App Portal             |
|   +------------------------------------------+   |
|   | 로그인 (/login)                          |   |
|   |  아이디   [___________________________]  |   |
|   |  비밀번호 [___________________________]  |   |
|   |  [            로그인                 ]   |   |
|   |  계정이 없으신가요? [회원가입]           |   |
|   +------------------------------------------+   |
+--------------------------------------------------+

+--------------------------------------------------+
| 회원가입 (/register)                             |
|  아이디   [___________________________]          |
|  이름     [___________________________]          |
|  E-mail   [___________________________]          |
|  비밀번호 [___________________________]          |
|  영어 이름 · 성별 (`EnglishProfileFields`)       |
|  [            회원가입 완료              ]       |
+--------------------------------------------------+
```

### 1.3 관리자 콘솔 (`/admin`)

```text
+----------------------------------------------------------------------------------+
| [Header]                                                                         |
+----------------------------------------------------------------------------------+
| 관리자 콘솔                                           [대시보드로 돌아가기]      |
| +------------------------------------------------------------------------------+ |
| | 사용자 관리 테이블: ID | 이름 | 영어이름/성별 | E-mail | 권한 | 수정 | 삭제   | |
| +------------------------------------------------------------------------------+ |
| | 차단 이메일/도메인 관리: [패턴 입력] [EXACT/DOMAIN] [차단 등록]               | |
| |   차단 목록: 패턴 | 유형 | 사유 | [해제]                                      | |
| +------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------+
```

---

### 2. Main 화면 — 대시보드 (`DashboardPage`)

```text
+---------------------------------------------------------------------------------------------------+
| [Header: NEXT | 관리자* | 내 정보 | Model 설정 | 위치 설정 | 폴더 설정 | 로그아웃]                |
+---------------------------------------------------------------------------------------------------+
| [비서 챗봇 패널 (AssistantChatbot)]                                                               |
|  • 로그인 시 오늘의 날씨 브리핑 + 주요 뉴스 + 재방문/첫방문 인사말                                |
|  • 빠른 질문 버튼 / 대화 내역(당일 유지, 날짜 변경 시 초기화)                                     |
|  • [메시지 입력창 _____________________________________________________] [전송] [대화 초기화]     |
+---------------------------------------------------------------------------------------------------+
| [추천 서비스 배너 (RecommendBanner)]                                                              |
|  +-------------------------------------------+  +-----------------------------------------------+ |
|  | 나의 추천 Top 3 (개인 이용 기록 기반)     |  | 전체 인기 Top 3 (전체 사용자 기준)            | |
|  | [1위 카드]  [2위 카드]  [3위 카드]        |  | [1위 카드]  [2위 카드]  [3위 카드]            | |
|  +-------------------------------------------+  +-----------------------------------------------+ |
+---------------------------------------------------------------------------------------------------+
| 전체 서비스 (All Services)                                                       총 24개 서비스   |
| [전체(24)] [● 그림] [● 게임] [● 주식] [● 일상생활] [● 역량강화] [● Tools] ([● 기타*])             |
|   * '기타' 탭은 다른 카테고리에 속하지 않은 서비스가 있을 때만 동적 표시                          |
|                                                                                                   |
| +---------------------------------------------+ +-----------------------------------------------+ |
| | [● 그림] (3개 서비스)                       | | [● 게임] (4개 서비스)                         | |
| |  [스토리북] [그림해설] [그림일기]            | |  [몬스터디펜스] [초원의개구리] [역량게임] [Pickit] | |
| +---------------------------------------------+ +-----------------------------------------------+ |
| +---------------------------------------------+ +-----------------------------------------------+ |
| | [● 주식] (1개 서비스)                       | | [● 일상생활] (5개 서비스)                     | |
| |  [주식 정보 30초 체크]                      | |  [스케줄러] [오늘의쉼표] [그림일기] [GreenWays] [BuddyTrip] | |
| +---------------------------------------------+ +-----------------------------------------------+ |
| +---------------------------------------------+ +-----------------------------------------------+ |
| | [● 역량강화] (8개 서비스)                   | | [● Tools] (6개 서비스)                        | |
| |  [기술면접] [독서토론] [영어] [역량게임]    | |  [스케줄러] [PLANA] [생활서류비서] [Formeter] | |
| |  [프랑스어] [일본어] [스페인어] [CareerMate] | |  [SSH 터미널] [EDA Tool]                      | |
| +---------------------------------------------+ +-----------------------------------------------+ |
+---------------------------------------------------------------------------------------------------+
```

- **서비스 실행 전 누락 설정 경고 모달 (`service-prereq-modal`)**:
  - API 키·로컬 폴더(`app-09`, `app-10`)·권한 등이 누락된 경우 경고 내용 + `[닫고 설정 먼저 업데이트]` / `[그래도 열기]` 버튼 표시

---

### 3. 공통 앱 워크스페이스 (`AppWorkspacePage`)

```text
+---------------------------------------------------------------------------------------------------+
| [Header]                                                                                          |
+---------------------------------------------------------------------------------------------------+
| [← 전체 서비스로 돌아가기]                                              [⏱ 연결 시간: 00:12]      |
+---------------------------------------------------------------------------------------------------+
| +-----------------------------------------------------------------------------------------------+ |
| |   ServiceErrorBoundary (장애 격리 래퍼)                                                       | |
| |     -> <AppComponent service={service} /> (lazy load from registry.js)                        | |
| +-----------------------------------------------------------------------------------------------+ |
+---------------------------------------------------------------------------------------------------+
```

- 예외: `app-19` 팝업 모드(`/apps/app-19?mode=terminal`)는 헤더/뒤로가기 없이 전체 화면 터미널 전용 창으로 렌더링

---

### 4. 개별 애플리케이션 화면 와이어프레임 (24개)

### `app-01` 스토리북 (`StoryTreeApp`)

```text
+-----------------------------------------------------------------------------------+
| 스토리북 스튜디오          [1.초안 입력] [2.자동 확장] [3.트리/비교 편집] [내보내기] |
+-----------------------------------------------------------------------------------+
| Step 1 (DraftInputStep) + ReferenceInfoPanel                                      |
|  초안 텍스트 / 지역·시간·분위기·등장인물·참고 정보 입력 -> [AI 3단계 자동 확장]   |
|  (진행 중: AiGenerationProgress 단계별 게이지)                                    |
+-----------------------------------------------------------------------------------+
| Step 2/3 (AutoStoryStageView / StoryTreeView / SideBySideEditor / NodeEditorPanel)|
|  +---------------------------+ +------------------------------------------------+ |
|  | 스토리 트리 노드 목록      | | 선택 노드 1:1 문장 비교 편집 + 삽화 이미지      | |
|  |  ├─ 1단계 (기)            | | 영문 프롬프트 번역 · [이미지 생성] · [저장]     | |
|  |  ├─ 2단계 (승·전)         | +------------------------------------------------+ |
|  |  └─ 3단계 (결)            |                                                    |
|  +---------------------------+                                                    |
+-----------------------------------------------------------------------------------+
| 모달: StoryExportModal (스토리 · 삽화 묶음 내보내기)                               |
+-----------------------------------------------------------------------------------+
```

### `app-02` 그림해설 (`ArtDocentApp`)

```text
+-----------------------------------------------------------------------------------+
| 그림·명화 해설 도슨트                     [비전 모델 정보] [해설 스타일 선택 ▾]    |
+-----------------------------------------------------------------------------------+
| [세계 명화 10선 갤러리 그리드 (썸네일 카드)]      | [내 그림 업로드 (파일 선택)]  |
+---------------------------------------------------+-------------------------------+
| 선택 작품 확대 이미지       | 추가 질문 [____________________] [AI 도슨트 해설]    |
| (제목 / 작가 / 연도 / 소장) | • 작품 한눈에 보기                                   |
|                             | • 구도와 색채 · 표현 기법                            |
|                             | • 핵심 감상 포인트 / 질문 답변                       |
+-----------------------------------------------------------------------------------+
```

### `app-03` 주식 정보 30초 체크 (`StockCheckApp`)

```text
+-----------------------------------------------------------------------------------+
| 주식 정보 30초 체크                 [검증] [시뮬레이터] [퀴즈] [리포트]            |
+-----------------------------------------------------------------------------------+
| CaptureUpload (텍스트 / 캡처 이미지 입력) -> [주장 분리 & DART·주가 대조 분석]     |
+-----------------------------------------------------------------------------------+
| SummaryCard (요약 판정) | FigureTable (수치 대조표) | CandleChart (주가 캔들차트)  |
| ResultCard (주장별 근거·신뢰도 결과 카드 목록)                                     |
| SimPanel / QuizPanel / ReportPanel (판단 훈련 탭별 뷰)                             |
+-----------------------------------------------------------------------------------+
```

### `app-04` 기술 면접 모의 코치 (`InterviewCoachApp`)

```text
+-----------------------------------------------------------------------------------+
| 기술 면접 모의 코치               [직무/난이도 선택] [세션 시작] [복습] [리포트]   |
+-----------------------------------------------------------------------------------+
| +----------------------------------+ +------------------------------------------+ |
| | OutlinePanel (질문 목차/진행)    | | QuestionPanel (시나리오·꼬리질문 표시)   | |
| | TermText (용어 힌트 팝오버)      | | CodeView (코드 리뷰 문제 뷰)             | |
| |                                  | | 답변 입력 [__________________________]   | |
| |                                  | | [답변 제출] [건너뛰기]                   | |
| +----------------------------------+ +------------------------------------------+ |
| ScoreCard (채점 결과·누락 포인트) | WaitingPanel | SummaryPanel | ReviewPanel | ReportPanel |
+-----------------------------------------------------------------------------------+
```

### `app-05` 스케줄러 (`SmartSchedulerApp`)

```text
+-----------------------------------------------------------------------------------+
| 스케줄러 (AI 스마트 일정 관리)                            [카카오 로컬 장소 검색]  |
+-----------------------------------------------------------------------------------+
| 일정 메모 입력 [내일 오후 3시 강남 OO식당 예약...____________] [분석 및 등록]      |
+-----------------------------------------------------------------------------------+
| +---------------------------+ +-------------------------------------------------+ |
| | 날짜별 요약 / 달력 필터    | | 선택 날짜 일정 카드 목록                        | |
| |  • 2026-12-21 (2건)       | |  [시각] [할일] [상태 배지▾] [장소·전화·지도링크]| |
| |  • 2026-12-22 (1건)       | |  [메모 수정 & 재분석] [삭제]                    | |
| +---------------------------+ +-------------------------------------------------+ |
+-----------------------------------------------------------------------------------+
```

### `app-06` 오늘의 쉼표 (`DailyPauseApp`)

```text
+-----------------------------------------------------------------------------------+
| 오늘의 쉼표                 [별자리] [사주] [타로] [일하는 스타일] [정원 꾸미기]   |
+-----------------------------------------------------------------------------------+
| • ZodiacTab / SajuTab (BirthShared) -> FortuneResult / PeriodViews / ShowcaseViews|
| • TarotTab (CardBack / TarotCard 뒤집기 인터랙션)                                  |
| • WorkStyleTab -> WorkStyleResult                                                 |
| • GardenTab (GardenArt, DecorArt, DecorShop, PotStyles — 화분/장식 배치)           |
+-----------------------------------------------------------------------------------+
```

### `app-07` 몬스터 디펜스 (`SquadDefenseApp`)

```text
+-----------------------------------------------------------------------------------+
| 몬스터 디펜스        [스테이지 N] [아군/적/점수] [⚙ 설정/가이드 모달] [일시정지]   |
+-----------------------------------------------------------------------------------+
| +-------------------------------------------------------------------------------+ |
| |                    HTML5 Canvas 전투 맵 (총병·경화병·중화병·포병 스쿼드)      | |
| |                    장애물(바위/통나무) · 물웅덩이 · 보물상자 · 몬스터 군단     | |
| +-------------------------------------------------------------------------------+ |
| Clear / Fail 결과 화면 오버레이 -> Comment/옵션 입력 후 [AI 다음 스테이지 생성]     |
+-----------------------------------------------------------------------------------+
```

### `app-08` 초원의 개구리 (`AquaQuestApp`)

```text
+-----------------------------------------------------------------------------------+
| 초원의 개구리       [프리셋 1~11▾] [남은 먹이/시간] [ⓘ 설정/가이드] [재시작]      |
+-----------------------------------------------------------------------------------+
| +-------------------------------------------------------------------------------+ |
| |            HTML5 Canvas 20x20+ 초원 맵 (개구리 · 물길 · 3초 임시 물 흔적)     | |
| |            순찰 코브라 · 장애물 · 먹이 아이콘 (GameIcons.jsx)                 | |
| +-------------------------------------------------------------------------------+ |
| Clear / Game Over 오버레이 -> [AI 다음 스테이지 생성] (적/장애물/먹이/Comment)    |
+-----------------------------------------------------------------------------------+
```

### `app-09` 그림일기 (`PictureDiaryApp`)

```text
+-----------------------------------------------------------------------------------+
| 그림일기 (로컬 PC 전용 diary/)      [일기 암호 설정] [Test 일기 작성] [저장목록]  |
+-----------------------------------------------------------------------------------+
| 날짜 (자동) | 실시간 날씨 (자동) | 감정/제목 입력                                 |
| +----------------------------------------------+ +------------------------------+ |
| | 본문 작성 에디터                              | | 실시간 유사 과거 일기 추천   | |
| | (문단별 임베딩 -> 코사인 유사도 실시간 검색)  | | (동일 암호 일기만 격리 노출) | |
| |                                              | |                              | |
| | [암호화 저장 & AI 그림 생성]                 | | 생성된 일기 그림 미리보기    | |
| +----------------------------------------------+ +------------------------------+ |
| 일기/연관 카드 클릭 시 전용 풀스크린 뷰어 모달                                    |
+-----------------------------------------------------------------------------------+
```

### `app-10` 독서 토론 (`ReadingClubApp`)

```text
+-----------------------------------------------------------------------------------+
| 독서 토론 (로컬 PC 전용 bookclub/)   [도서명 입력 / .txt 업로드] [참여자 선택]    |
+-----------------------------------------------------------------------------------+
| +-------------------------+ +---------------------------------------------------+ |
| | 챕터 목차 (스포일러 방지)| | 토론 채팅방 (영어 기본 / 한국어 번역 토글)        | |
| |  ☑ Ch.1 (완료)          | |  AI 참여자 1~3명 순환/지정 응답                   | |
| |  ▶ Ch.2 (토론 중)       | |  [🔊 읽기 (ReadAloud/Kokoro TTS)] [한국어 번역]   | |
| |  🔒 Ch.3 (잠금)         | |  [의견 입력창 ______________________] [전송]      | |
| +-------------------------+ +---------------------------------------------------+ |
+-----------------------------------------------------------------------------------+
```

### `app-11` 영어 / `app-13` 프랑스어 / `app-14` 일본어 / `app-15` 스페인어 공부

*(4개 앱 모두 `EnglishStudyApp` 공통 UI 구조를 기반으로 언어별 설정 래핑)*

```text
+-----------------------------------------------------------------------------------+
| [언어] 공부                    [시작 화면 / 장소 선택] [복습하기(최근 7일)]        |
+-----------------------------------------------------------------------------------+
| [설정 화면] 22개 장소 그리드 -> 기본 6개 상황(데이트 포함) / AI 추가 / 직접 입력  |
|   난이도 선택 + 사용자 설정 장면 시 AI 장면 이미지 자동 생성 (배지+배너 표시)     |
+-----------------------------------------------------------------------------------+
| [대화 화면]                                                                       |
|  +-----------------------------------------------------------------------------+  |
|  | 장소·상황 장면 이미지 배너 (`english-scene-image`) + [돌발 상황 추가]     |  |
|  +-----------------------------------------------------------------------------+  |
|  | 확대 대화 말풍선 (상대방 음성 재생🔊 / 한국어 번역 / 3자 난입 기능)         |  |
|  | 사용자 문장 -> [교정·추천 표현 토글 아이콘] (자동 복습 노트 저장)           |  |
|  +-----------------------------------------------------------------------------+  |
|  | [메시지 입력창 __________________________________________] [전송]           |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

### `app-12` 역량 게임 연습장 (`BrainCheckApp`)

```text
+-----------------------------------------------------------------------------------+
| 역량 게임 연습장             [홈/추천] [종합 세트] [성장 그래프] [꾸준함] [순위]  |
+-----------------------------------------------------------------------------------+
| 6종 게임 카드: 기억 짝 찾기(Nback) · 규칙 찾기(Rule) · 색 글자(Stroop)            |
|               도형 회전(Rotation) · 원판 옮기기(Hanoi) · 숫자 순서(Digits)        |
+-----------------------------------------------------------------------------------+
| 게임 화면 (PracticeParts 연습 안내 -> 본 게임 -> ResultView + AI 해설)            |
| 통계/성장 화면 (Charts / SetViews / HabitViews / StandingViews / LeaderboardViews)|
+-----------------------------------------------------------------------------------+
```

### `app-16` PLANA (`PlanaApp`)

```text
+-----------------------------------------------------------------------------------+
| TopNav: PLANA 로고 | [홈 (Home)] [기획서 작업 (Planner)] [프로젝트 목록] [내보내기]|
+-----------------------------------------------------------------------------------+
| Home: TopicTiles (기획 주제 카드) · ProjectBrowser (저장된 기획서 관리)           |
+-----------------------------------------------------------------------------------+
| Planner:                                                                          |
|  +-------------------------------------------------------+ +--------------------+ |
|  | 문서 시트 탭: DocumentSheet | AnalysisSheet           | | TutorDrawer (AI) / | |
|  |               ScheduleSheet | TeamSheet | PrintReport | | PolishDrawer(윤문) | |
|  +-------------------------------------------------------+ +--------------------+ |
+-----------------------------------------------------------------------------------+
```

### `app-17` 생활서류 비서 (`LifeDocApp`)

```text
+-----------------------------------------------------------------------------------+
| 생활서류 비서                          [새 서류 업로드 (UploadPanel: PDF/텍스트)]  |
+-----------------------------------------------------------------------------------+
| +----------------------+ +---------------------------+ +------------------------+ |
| | DocumentList         | | AnalysisView              | | TaskBoard / ChatPanel  | |
| | 저장된 서류 목록     | | 기한·금액·필요서류·D-Day  | | 체크리스트 (TaskItem)  | |
| | (DdayBadge 표시)     | | 핵심 요약                 | | 서류 질문 AI 챗봇      | |
| +----------------------+ +---------------------------+ +------------------------+ |
+-----------------------------------------------------------------------------------+
```

### `app-18` Formeter (`FormeterApp`)

```text
+-----------------------------------------------------------------------------------+
| Formeter (AI 프롬프트 기반 텍스트 일괄 변환)                    [저장된 규칙 목록] |
+-----------------------------------------------------------------------------------+
| 1단계: 수정 전 예시 [____________] | 수정 후 예시 [____________] [AI 프롬프트 생성]|
| 2단계: 생성된 system_prompt 편집 · 미리보기 테스트 · [규칙 저장]                  |
| 3단계: 변환할 파일 다중 업로드 -> [일괄 변환 실행] -> 결과 비교 & [ZIP 다운로드]  |
+-----------------------------------------------------------------------------------+
```

### `app-19` SSH 터미널 (`SshTerminalApp`)

```text
[기본 창: 접속 설정 화면]
+-----------------------------------------------------------------------------------+
| SSH 터미널                              [저장된 프로필 목록 / 불러오기 / 삭제]     |
+-----------------------------------------------------------------------------------+
| Host(IP) [________] Port [22] Username [____] Password [______] [호스트키 허용]   |
| [터미널 접속 (새 창 팝업)]  [프로필 저장]                                        |
+-----------------------------------------------------------------------------------+

[팝업 창: ?mode=terminal]
+-----------------------------------------------------------------------------------+
| 상태 | [Logging ON/OFF] [전체 / 필터 / 트리거] [AI 필터 설정] [폰트/창 크기] [종료]|
+-----------------------------------------------------------------------------------+
| ANSI 컬러 터미널 출력 영역 (`ansiRenderer.jsx`)                                   |
|  (1MB 자동 로테이션 · 트리거 메모리 링버퍼 · 필터 히트 횟수 표시)                 |
+-----------------------------------------------------------------------------------+
| [한줄 입력 / Single-key 모드 토글] [명령 입력 ______________________] [전송/Ctrl+C]|
+-----------------------------------------------------------------------------------+
```

### `app-20` EDA Tool (`EdaToolApp`)

```text
+-----------------------------------------------------------------------------------+
| EDA Tool (CSV/Excel 탐색·분석·AI 분리·Python 검색)          [파일/폴더 로드]      |
+-----------------------------------------------------------------------------------+
| +----------------------+ +------------------------------------------------------+ |
| | 로드/분리 데이터셋   | | 미리보기 테이블 (최대 100행) + 시간 컬럼/단위 설정   | |
| | (다운로드/삭제)      | | (AI 자동 감지 -> time_sec 초 단위 자동 계산)         | |
| +----------------------+ +------------------------------------------------------+ |
| [탭 1: Sub Column 분석] 기준 Column(청크 캐시) · Element 선택 · Sub/Value Filter  |
|   -> 통계 카드 + 그래프 (`Charts.jsx`: 개수/합/평균/일정구간) + 필터 미리보기     |
| [탭 2: AI 분류 및 파일 분리] 분리 기준 입력 -> 가상 CSV 파일 생성/분석            |
| [탭 3: AI 파일 분석 & Python 검색] 자연어 질의 -> AST 샌드박스 실행               |
|   -> EVENT별 10색 하이라이트 로그 출력 + 범례                                     |
+-----------------------------------------------------------------------------------+
```

### `next-pickit` Pickit 취향 월드컵 (`PickitApp`)

```text
+-----------------------------------------------------------------------------------+
| Pickit 취향 월드컵          [주제 선택: 음식 / 영화 / 책 / 여행] [32강/16강/8강]  |
+-----------------------------------------------------------------------------------+
| +-----------------------------------+  VS  +------------------------------------+ |
| |          후보 카드 A               |      |            후보 카드 B             | |
| +-----------------------------------+      +------------------------------------+ |
| 우승 결과 화면: 취향 분석 · 결과 이미지 저장 · 이전 기록 목록                     |
+-----------------------------------------------------------------------------------+
```

### `next-greenways` GreenWays (`GreenWaysApp`)

```text
+-----------------------------------------------------------------------------------+
| GreenWays 둘레길·자전거길       [홈(Home)] [지도(MapTab)] [국토종주(Jongju)] [기록]|
+-----------------------------------------------------------------------------------+
| • Home: 추천 코스 · 내 주변 길 찾기 · 검색/필터                                   |
| • MapTab: 지도 기반 코스 탐색                                                     |
| • Detail: 코스 상세·사진·날씨·거리/난이도                                         |
| • Jongju / Record: 국토종주 목표 관리 및 완주 기록 저장                           |
+-----------------------------------------------------------------------------------+
```

### `next-careermate` CareerMate (`CareerMateApp`)

```text
+-----------------------------------------------------------------------------------+
| CareerMate (AI 취업·진로 도우미)                                                  |
+-----------------------------------------------------------------------------------+
| 목표 직무 / 이력·경력 정보 입력 -> 맞춤형 역량 점검 · 준비 가이드 · 질의응답 패널 |
+-----------------------------------------------------------------------------------+
```

### `next-buddytrip` BuddyTrip (`BuddyTripApp`)

```text
+-----------------------------------------------------------------------------------+
| BuddyTrip        [온보딩(Onboard)] [홈(Home)] [지역(Region)] [지도(MapTab)] [기록] |
+-----------------------------------------------------------------------------------+
| • Home / Region: 지역별 여행 테마·추천 코스 탐색                                  |
| • Course / Place: 일정별 코스 및 장소 상세 정보                                   |
| • MapTab: 지도 기반 동선 확인 · Record: 여행 기록 저장                            |
+-----------------------------------------------------------------------------------+
```

---

## 10. UML 다이어그램 (시스템 · 메인 · 전체 앱)

본 문서는 **NEXT App Portal**의 **Main 화면(`DashboardPage`)**, 공통 코어(인증·관리자·사용량 추적·비서 챗봇·날씨·뉴스·설정), 그리고 **등록된 전체 24개 App 각각의 상세 UML 다이어그램**(구조/클래스 + 시퀀스)을 실제 코드베이스 기준으로 정리한 문서입니다.

---

## 목차

- [1. 전체 시스템 아키텍처 &amp; Main 화면](#1-전체-시스템-아키텍처--main-화면)
- [2. Portal 공통 실행 흐름 / 상태 / DB 모델](#2-portal-공통-실행-흐름--상태--db-모델)
- [3. 그림 카테고리 (3)](#3-그림-카테고리)
  - [app-01 스토리북 (`StoryTreeApp`)](#app-01-스토리북)
  - [app-02 그림해설 (`ArtDocentApp`)](#app-02-그림해설)
  - [app-09 그림일기 (`PictureDiaryApp`)](#app-09-그림일기)
- [4. 게임 카테고리 (4)](#4-게임-카테고리)
  - [app-07 몬스터 디펜스 (`SquadDefenseApp`)](#app-07-몬스터-디펜스)
  - [app-08 초원의 개구리 (`AquaQuestApp`)](#app-08-초원의-개구리)
  - [app-12 역량 게임 연습장 (`BrainCheckApp`)](#app-12-역량-게임-연습장)
  - [next-pickit Pickit 취향 월드컵 (`PickitApp`)](#next-pickit-pickit-취향-월드컵)
- [5. 주식 카테고리 (1)](#5-주식-카테고리)
  - [app-03 주식 정보 30초 체크 (`StockCheckApp`)](#app-03-주식-정보-30초-체크)
- [6. 일상생활 카테고리 (4)](#6-일상생활-카테고리)
  - [app-05 스케줄러 (`SmartSchedulerApp`)](#app-05-스케줄러)
  - [app-06 오늘의 쉼표 (`DailyPauseApp`)](#app-06-오늘의-쉼표)
  - [next-greenways GreenWays 둘레길·자전거길 (`GreenWaysApp`)](#next-greenways-greenways-둘레길자전거길)
  - [next-buddytrip BuddyTrip 반려동물 동반 여행 (`BuddyTripApp`)](#next-buddytrip-buddytrip-반려동물-동반-여행)
- [7. 역량강화 카테고리 (7)](#7-역량강화-카테고리)
  - [app-04 기술 면접 모의 코치 (`InterviewCoachApp`)](#app-04-기술-면접-모의-코치)
  - [app-10 독서 토론 (`ReadingClubApp`)](#app-10-독서-토론)
  - [app-11 영어 공부 (`EnglishStudyApp`)](#app-11-영어-공부)
  - [app-13 프랑스어 공부 (`FrenchStudyApp`)](#app-13-프랑스어-공부)
  - [app-14 일본어 공부 (`JapaneseStudyApp`)](#app-14-일본어-공부)
  - [app-15 스페인어 공부 (`SpanishStudyApp`)](#app-15-스페인어-공부)
  - [next-careermate CareerMate 직업 흥미 검사 (`CareerMateApp`)](#next-careermate-careermate-직업-흥미-검사)
- [8. Tools 카테고리 (5)](#8-tools-카테고리)
  - [app-16 PLANA (`PlanaApp`)](#app-16-plana)
  - [app-17 생활서류 비서 (`LifeDocApp`)](#app-17-생활서류-비서)
  - [app-18 Formeter (`FormeterApp`)](#app-18-formeter)
  - [app-19 SSH 터미널 (`SshTerminalApp`)](#app-19-ssh-터미널)
  - [app-20 EDA Tool (`EdaToolApp`)](#app-20-eda-tool)

---

## 1. 전체 시스템 아키텍처 & Main 화면

### 1.1 전체 아키텍처 (`flowchart TB`)

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind)"]
        App["App.jsx (BrowserRouter + AuthProvider + DataDirectoryProvider)"]
        Header["Header.jsx (NEXT 로고 · 폴더설정 · 위치설정 · AI모델설정 · 프로필)"]
        Login["LoginPage (/login)"]
        Register["RegisterPage (/register)"]
        Main["DashboardPage (/)<br/>RecommendBanner · Category Tabs · ServiceIconCard(24) · AssistantChatbot"]
        Workspace["AppWorkspacePage (/apps/:slug)<br/>ServiceErrorBoundary · UsageTracker · Lazy Mount"]
        Admin["AdminPage (/admin)"]
        AppReg["ai_apps/registry.js (APP_REGISTRY: 24 Lazy Chunks)"]

        App --> Login
        App --> Register
        App --> Main
        App --> Workspace
        App --> Admin
        Main --> Header
        Workspace --> Header
        Workspace --> AppReg
    end

    subgraph Backend["Backend (FastAPI - backend/app/main.py)"]
        Core["Core Routers: auth / admin / services / usage / ai_settings / assistant / news / weather"]
        AiApps["ai_apps.py (/api/ai-apps/{slug}/run)"]
        Dedicated["Dedicated Routers: plana/router.py · life_doc/router.py"]
        Reg["ai_modules/registry.py (SERVICE_HANDLERS: 24 handlers)"]
        AIWrap["core/openai_client.py (OpenAIClientWrapper)"]
        TTS["core/kokoro_tts.py (로컬 Kokoro TTS)"]
        DB["SQLite (app.db) + Per-Service DBs (backend/service_dbs/)"]
        SPA["SPA Fallback (frontend/dist)"]

        AiApps --> Reg
        Reg --> AIWrap
        Reg --> TTS
        Core --> DB
    end

    subgraph Ext["External APIs"]
        LLM["OpenAI / NVIDIA / Custom API"]
        Kakao["Kakao Local API"]
        Pub["공공데이터 API (관광/둘레길/자전거길)"]
        Dart["DART / 주가 API"]
        SSH["Remote SSH Server"]
    end

    Main -->|"HTTP /api/*"| Core
    AppReg -->|"POST /api/ai-apps/{slug}/run"| AiApps
    AppReg -->|"전용 REST"| Dedicated
    AIWrap --> LLM
    Reg --> Kakao
    Reg --> Pub
    Reg --> Dart
    Reg --> SSH
```

### 1.2 Main 화면 및 공통 라우팅 클래스 (`classDiagram`)

```mermaid
classDiagram
    class App {
        +AuthProvider
        +DataDirectoryProvider
        +BrowserRouter
    }
    class DashboardPage {
        +dashboard: personal_top3, global_top3, all_services, category_order
        +readinessMap: dict
        +prereqWarning: object
        +selectedCategory: string
        +fetchDashboard()
        +fetchReadiness()
        +handleSelectService(service)
        +proceedOpenService(service)
    }
    class Header {
        +NextBrandIcon
        +DataDirectorySettings
        +LocationSettingsModal
        +AiModelSettingsModal
        +ProfileModal
    }
    class RecommendBanner {
        +personal_top3: Service[]
        +global_top3: Service[]
    }
    class ServiceIconCard {
        +service: Service
        +hasWarning: boolean
        +getServiceImageUrl(slug)
    }
    class AssistantChatbot {
        +뉴스/날씨/추천 Q&A
    }
    class AppWorkspacePage {
        +slug: string
        +isTerminalPopup: boolean
        +useUsageTracker(slug, sessionId)
    }
    class ServiceErrorBoundary {
        +slug: string
        +onReset()
    }
    App --> DashboardPage : "/"
    App --> AppWorkspacePage : "/apps/:slug"
    DashboardPage --> Header
    DashboardPage --> RecommendBanner
    DashboardPage --> ServiceIconCard
    DashboardPage --> AssistantChatbot
    AppWorkspacePage --> Header
    AppWorkspacePage --> ServiceErrorBoundary
```

---

## 2. Portal 공통 실행 흐름 / 상태 / DB 모델

### 2.1 로그인 → Main 로드 → 사전 점검 → App 진입 (`sequenceDiagram`)

```mermaid
sequenceDiagram
    actor User as 사용자
    participant Main as DashboardPage
    participant API as FastAPI Core
    participant WS as AppWorkspacePage
    participant App as Lazy App

    User->>Main: 로그인 후 "/" 진입
    par 초기화
        Main->>API: GET /api/services/dashboard
        API-->>Main: personal_top3, global_top3, all_services
    and 준비 상태 점검
        Main->>API: GET /api/services/readiness
        API-->>Main: 서비스별 누락 API Key / 설정 목록
    end
    User->>Main: 서비스 카드 클릭
    Main->>Main: readinessMap + LOCAL_FOLDER_REQUIRED_SLUGS(app-09, app-10) 확인
    alt 설정 누락
        Main-->>User: 사전 설정 안내 모달 표시
    else 정상 실행 가능
        Main->>API: POST /api/usage/start {service_id}
        API-->>Main: session_id
        Main->>WS: navigate("/apps/{slug}?session={session_id}")
        WS->>App: resolveAppComponent(slug) Lazy Mount
        App->>API: POST /api/ai-apps/{slug}/run {action, ...}
        API-->>App: {status: "ok", slug, result}
        User->>WS: 홈 복귀
        WS->>API: POST /api/usage/end {session_id}
    end
```

### 2.2 Portal 상태 전이 (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated
    Unauthenticated --> Authenticated : 로그인 성공
    Unauthenticated --> Registering : 회원가입
    Registering --> Unauthenticated : 가입 완료
    state Authenticated {
        [*] --> MainDashboard
        MainDashboard --> CategoryFiltered : 카테고리 탭 전환
        CategoryFiltered --> MainDashboard : 전체 선택
        MainDashboard --> PrereqModal : API Key/폴더 누락
        PrereqModal --> MainDashboard : 닫기
        MainDashboard --> AppWorkspace : App 클릭
        MainDashboard --> AdminPanel : 관리자 메뉴
        AppWorkspace --> SshPopup : app-19 ?mode=terminal
        AppWorkspace --> MainDashboard : 복귀
        AdminPanel --> MainDashboard : 복귀
    }
    Authenticated --> Unauthenticated : 로그아웃
```

### 2.3 공통 DB ER 다이어그램 (`erDiagram`)

```mermaid
erDiagram
    USERS ||--o{ USAGE_SESSIONS : "이용"
    AI_SERVICES ||--o{ USAGE_SESSIONS : "대상"
    USERS ||--o| USER_AI_SETTINGS : "개인 AI 설정"
    USERS ||--o{ ASSISTANT_CHATS : "챗봇 이력"

    USERS {
        int id PK
        string username UK
        string name
        string email UK
        string role "ADMIN | USER"
        string name_en
        string gender
    }
    AI_SERVICES {
        int id PK
        string slug UK
        string name
        string route_path
        bool is_active
        int default_order
    }
    USAGE_SESSIONS {
        int id PK
        int user_id FK
        int service_id FK
        datetime started_at
        datetime ended_at
        int duration_seconds
    }
    USER_AI_SETTINGS {
        int id PK
        int user_id FK
        string provider
        string api_key_encrypted
        string default_model
        text service_models_json
    }
    ASSISTANT_CHATS {
        int id PK
        int user_id FK
        string role
        text content
    }
```

---

## 3. 그림 카테고리

### `app-01` 스토리북

```mermaid
classDiagram
    class StoryTreeApp {
        +DraftInputStep
        +AutoStoryStageView
        +StoryTreeView
        +NodeEditorPanel
        +SideBySideEditor
        +ReferenceInfoPanel
        +StoryExportModal
        +AiGenerationProgress
    }
    class story_tree_handler {
        +run_story_tree(payload, user_id)
        actions: create_project, list_projects, get_project, delete_project
        actions: auto_expand_story, apply_auto_expansion_to_base
        actions: split_text, expand_node, expand_all, modify_node, modify_and_expand_node
        actions: request_round_expand, commit_round, re_expand_round_item
        actions: regenerate_story_image, add_reference, toggle_reference, compile_story
    }
    class ai_engine {
        +auto_expand_story_stages()
        +expand_single_sentence_guarded()
        +generate_expanded_story()
        +generate_story_illustration()
        +sentence_similarity()
    }
    class story_tree_db {
        +get_story_tree_session()
    }
    StoryTreeApp ..> story_tree_handler : api.js
    story_tree_handler --> ai_engine
    story_tree_handler --> story_tree_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as StoryTreeApp
    participant H as story_tree/handler.py
    participant AI as ai_engine.py
    User->>UI: 초안 + 지역/시간/참고정보 입력
    UI->>H: create_project + auto_expand_story
    H->>AI: 3단계 자동 스토리 확장 & 중복 문장 검사
    AI-->>H: 확장 스토리 + 삽화 생성
    H-->>UI: 프로젝트 트리 & 이미지 반환
    User->>UI: 노드 개별 수정/재확장/참고자료 토글
    UI->>H: modify_and_expand_node / commit_round / compile_story
    H-->>UI: 최종 스토리 내보내기 데이터
```

---

### `app-02` 그림해설

```mermaid
classDiagram
    class ArtDocentApp {
        +갤러리 10선 카드
        +이미지 업로더
        +해설 뷰어
    }
    class art_docent_handler {
        +run_art_docent(payload, user_id)
        actions: list_artworks, explain_image
    }
    class catalog {
        +list_masterpieces()
        +get_masterpiece()
        +load_masterpiece_data_url()
    }
    class docent_engine {
        +explain_artwork_with_vision()
    }
    ArtDocentApp ..> art_docent_handler : api.js
    art_docent_handler --> catalog
    art_docent_handler --> docent_engine
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as ArtDocentApp
    participant H as art_docent/handler.py
    participant Cat as catalog.py
    participant Eng as docent_engine.py
    UI->>H: list_artworks
    H->>Cat: 명화 10선 목록 조회 (FRONTEND_DIST_DIR 우선 확인)
    Cat-->>UI: artworks[]
    User->>UI: 명화 클릭 또는 직접 이미지 업로드
    UI->>H: explain_image
    H->>Eng: Vision 모델 도슨트 해설 생성
    Eng-->>UI: 작품 배경·기법·감상 포인트 해설
```

---

### `app-09` 그림일기

> **로컬 폴더 필수** (`DataDirectoryContext`를 통해 내 PC에 암호화 저장)

```mermaid
classDiagram
    class PictureDiaryApp {
        +diaryLocalStore.js (로컬 폴더 I/O)
        +diaryCrypto.js (암호화/복호화)
        +오늘 날짜/날씨 자동 입력
        +실시간 과거 유사 일기 추천
    }
    class picture_diary_handler {
        +run_picture_diary(payload, user_id)
        actions: init, prepare_diary, embed_query, seed_test_diaries
    }
    class paragraphs {
        +normalize_entry_date()
        +split_diary_paragraphs()
    }
    PictureDiaryApp ..> picture_diary_handler : api.js
    picture_diary_handler --> paragraphs
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PictureDiaryApp
    participant Local as diaryLocalStore + diaryCrypto
    participant H as picture_diary/handler.py
    User->>UI: 일기 작성 (로컬 폴더 권한 확인)
    UI->>H: embed_query (문단 임베딩 요청)
    H-->>UI: 문단 벡터
    UI->>Local: 과거 일기 벡터 코사인 유사도 비교 & 추천
    User->>UI: 저장 및 그림 생성
    UI->>H: prepare_diary (그림 생성 + 요약)
    H-->>UI: 삽화 URL / 메타데이터
    UI->>Local: 암호화하여 내 PC 로컬 폴더에 저장
```

---

## 4. 게임 카테고리

### `app-07` 몬스터 디펜스

```mermaid
classDiagram
    class SquadDefenseApp {
        +index.jsx (Canvas 전투 루프)
        +sprites.js (총병/경화병/중화병/포병 스프라이트)
    }
    class squad_defense_handler {
        +run_squad_defense(payload, user_id)
        actions: init, generate_next_stage
    }
    class ai_generator {
        +generate_ai_battle_stage()
        +sanitize_stage_definition()
    }
    class stages {
        +get_initial_stage_1()
        +build_wave_stage()
        +compute_monster_radius()
    }
    SquadDefenseApp ..> squad_defense_handler : api.js
    squad_defense_handler --> ai_generator
    squad_defense_handler --> stages
    squad_defense_handler --> squad_defense_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as SquadDefenseApp
    participant H as squad_defense/handler.py
    participant Gen as ai_generator.py
    UI->>H: init
    H-->>UI: Stage 1 정의 및 유닛 스펙
    User->>UI: 웨이브 클리어
    UI->>H: generate_next_stage (전투 결과)
    H->>Gen: 난이도/장애물/몬스터 조합 AI 설계 및 검증
    Gen-->>UI: 다음 웨이브 스테이지 정의
```

---

### `app-08` 초원의 개구리

```mermaid
classDiagram
    class AquaQuestApp {
        +index.jsx (게임 보드 + 3초 임시 물길)
        +GameIcons.jsx
        +sprites.js
    }
    class aqua_quest_handler {
        +run_aqua_quest(payload, user_id)
        actions: get_preset_stage, record_result, generate_next_stage
    }
    class stages {
        +get_preset_stages()
        +is_stage_solvable()
        +validate_and_repair_stage()
        +build_procedural_stage()
    }
    class ai_generator {
        +compute_adaptation_plan()
        +generate_ai_next_stage()
    }
    AquaQuestApp ..> aqua_quest_handler : api.js
    aqua_quest_handler --> stages
    aqua_quest_handler --> ai_generator
    aqua_quest_handler --> aqua_quest_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as AquaQuestApp
    participant H as aqua_quest/handler.py
    participant St as stages.py
    UI->>H: get_preset_stage
    H-->>UI: 맵 / 먹이 / 순찰 코브라 배치
    User->>UI: 플레이 종료 (클리어/실패)
    UI->>H: record_result + generate_next_stage
    H->>St: 난이도 적응형 AI 생성 + 도달 가능성 검증/보정
    St-->>UI: 솔버블 보장 다음 스테이지
```

---

### `app-12` 역량 게임 연습장

```mermaid
classDiagram
    class BrainCheckApp {
        +NbackGame (기억 짝 찾기)
        +RuleGame (규칙 찾기)
        +StroopGame (색 글자 집중)
        +RotationGame (도형 회전)
        +HanoiGame (원판 옮기기)
        +DigitsGame (숫자 순서 기억)
        +Charts / ResultView / SetViews / LeaderboardViews / HabitViews / StandingViews
    }
    class brain_check_team {
        +team_entry.py (run_team)
        +handler.py
        +adaptive.py (난이도 조정)
        +prompt.py (AI 해설)
        +leaderboard.py / standing.py / habit.py / sets.py
        +games: nback, rotation, stroop, hanoi, digits
    }
    BrainCheckApp ..> brain_check_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as BrainCheckApp
    participant BE as brain_check/handler.py
    participant Adp as adaptive.py
    participant AI as prompt.py (LLM)
    User->>UI: 6종 게임 중 선택 또는 세트 도전
    UI->>BE: 시작 요청 (adaptive 난이도 산출)
    BE->>Adp: 최근 기록 기반 레벨 결정
    Adp-->>UI: 문제 세트
    User->>UI: 게임 완료 및 답안 제출
    UI->>BE: finish (정답률/반응시간/점수)
    BE->>AI: 인지능력 강·약점 AI 해설 생성
    BE-->>UI: ResultView + 리더보드 + 습관/성장 그래프
```

---

### `next-pickit` Pickit 취향 월드컵

```mermaid
classDiagram
    class PickitApp {
        +food.js / movie.js / book.js / travel.js (32강 후보 데이터)
        +logic.js (토너먼트 매칭/집계)
        +index.jsx (결과 이미지 저장)
    }
    class next_pickit_handler {
        +run_next_pickit(payload, user_id)
        actions: init, save_result, delete
    }
    class next_pickit_db {
        +get_next_pickit_session()
        +purge_user_data()
    }
    PickitApp ..> next_pickit_handler : api.js
    next_pickit_handler --> next_pickit_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PickitApp
    participant H as next_pickit/handler.py
    UI->>H: init (기존 결과 이력 로드)
    H-->>UI: 저장된 월드컵 기록
    User->>UI: 음식/영화/책/여행 32강 토너먼트 진행
    UI->>H: save_result (우승 항목/취향 통계)
    H-->>UI: 저장 완료
    User->>UI: 결과 카드 이미지 저장 또는 삭제(delete)
```

---

## 5. 주식 카테고리

### `app-03` 주식 정보 30초 체크

```mermaid
classDiagram
    class StockCheckApp {
        +CaptureUpload (이미지/텍스트 캡처)
        +CandleChart (볼린저/차트)
        +FigureTable (재무 수치 표)
        +SummaryCard / ResultCard
        +QuizPanel / ReportPanel / SimPanel
    }
    class stock_check_team {
        +team_entry.py (run_team)
        +handler.py
        +actions: extract_text, quiz_next, report, sim_start
        +capture.py (OCR/추출)
        +providers.py (DART/주가)
        +rules.py (주장 검증 규칙)
        +charting.py (bollinger/build_chart)
        +quiz.py / report.py / sim.py
    }
    StockCheckApp ..> stock_check_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as StockCheckApp
    participant BE as stock_check/handler.py
    participant Prov as providers.py (DART/주가)
    participant Rules as rules.py + AI
    User->>UI: 리딩방 메시지 붙여넣기 또는 캡처 업로드
    UI->>BE: extract_text
    BE->>Prov: 종목 재무·주가·CB/희석률 조회
    BE->>Rules: 주장별 사실 대조 & 위험 경고 생성
    BE-->>UI: SummaryCard + FigureTable + CandleChart
    User->>UI: 퀴즈(quiz_next) / 시뮬레이션(sim_start) / 리포트(report)
    BE-->>UI: 판단 훈련 결과
```

---

## 6. 일상생활 카테고리

### `app-05` 스케줄러

> 복합 카테고리: `일상생활`, `Tools`

```mermaid
classDiagram
    class SmartSchedulerApp {
        +일정 메모 입력 UI
        +달력/리스트 보드 (statusStyles.js)
        +설정 모달 (모델 정보)
        +중복/유사 일정 병합 확인
    }
    class smart_scheduler_handler {
        +run_smart_scheduler(payload, user_id)
        actions: list_items, create_from_memo, update_item, delete_item, merge_items, search_place
    }
    class analyzer {
        +analyze_memo_with_llm()
        +current_kst_now()
        +normalize_status()
    }
    class kakao_place {
        +extract_place_query()
        +lookup_best_kakao_place_with_status()
        +search_kakao_local_places_with_status()
    }
    SmartSchedulerApp ..> smart_scheduler_handler : api.js
    smart_scheduler_handler --> analyzer
    smart_scheduler_handler --> kakao_place
    smart_scheduler_handler --> smart_scheduler_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as SmartSchedulerApp
    participant H as smart_scheduler/handler.py
    participant LLM as analyzer.py
    participant Kakao as kakao_place.py
    User->>UI: 자연어 메모 입력 (예: 정초손만두 식사 24일 12시)
    UI->>H: create_from_memo
    H->>LLM: 목표 날짜/시각/상태/할일 추출 (KST 기준)
    opt Kakao REST Key 설정 시
        H->>Kakao: 장소명 추출 & 전화번호/지도 링크 조회
        Kakao-->>H: 전화번호, 카카오/네이버 링크 정보
    end
    H->>H: 기존 일정과 동일/유사 여부 확인
    H-->>UI: 등록 결과 또는 merge_items 병합 제안
```

---

### `app-06` 오늘의 쉼표

```mermaid
classDiagram
    class DailyPauseApp {
        +ZodiacTab (별자리)
        +SajuTab (사주)
        +TarotTab / TarotCard (타로)
        +WorkStyleTab / WorkStyleResult (성향테스트)
        +GardenTab / GardenArt / DecorShop / ShowcaseViews
        +PeriodViews / FortuneResult
    }
    class daily_pause_team {
        +team_entry.py (run_team)
        +handler.py
        +saju.py / period.py / fortune_seed.py / message_cache.py
        +garden.py / garden_db.py / decor.py / decor_db.py / showcase.py
        +prompt.py / mock.py
    }
    DailyPauseApp ..> daily_pause_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as DailyPauseApp
    participant BE as daily_pause/handler.py
    participant Cache as message_cache.py
    participant AI as prompt.py (LLM)
    User->>UI: 생년월일/별자리/타로 카드 또는 성향테스트 선택
    UI->>BE: 운세/성향 분석 요청
    BE->>Cache: 캐시 조회 (미스 시 AI 생성)
    BE->>AI: 사주·별자리·타로·성향 메시지 생성
    BE-->>UI: FortuneResult + 포인트/정원(Garden) 보상
```

---

### `next-greenways` GreenWays 둘레길·자전거길

```mermaid
classDiagram
    class GreenWaysApp {
        +Home / Detail / Jongju / MapTab / Record
        +leaflet.js (지도 렌더)
        +data.js / shared.jsx
    }
    class next_greenways_handler {
        +run_next_greenways(payload, user_id)
        actions: init, walks, bikes, route, shapes, photo, place_photo, weather, mark
    }
    class public_api {
        +call_api()
        +get_courses()
        +get_shape()
        +get_weather()
        +find_photo()
    }
    GreenWaysApp ..> next_greenways_handler : api.js
    next_greenways_handler --> public_api
    next_greenways_handler --> next_greenways_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as GreenWaysApp
    participant H as next_greenways/handler.py
    participant Pub as public_api.py (공공데이터/샘플)
    UI->>H: init / walks / bikes
    H->>Pub: 코리아둘레길·자전거길 목록 조회 (키 없으면 샘플 제공)
    Pub-->>UI: 코스 목록 + 지도 경로(shapes)
    User->>UI: 코스 상세 조회 및 완주 체크
    UI->>H: weather + photo + mark
    H-->>UI: 날씨·사진·국토종주 완주 기록 저장
```

---

### `next-buddytrip` BuddyTrip 반려동물 동반 여행

```mermaid
classDiagram
    class BuddyTripApp {
        +Home / Onboard / Region / Place / Course / MapTab / Record
        +leaflet.js (지도)
        +data.js / shared.jsx
    }
    class next_buddytrip_handler {
        +run_next_buddytrip(payload, user_id)
        actions: init, region, search, near, place, weather, profile, course_save, course_delete, list, memo, photo_add, photo_del
    }
    class public_api {
        +call_pet()
        +near()
        +region()
        +recommend()
    }
    BuddyTripApp ..> next_buddytrip_handler : api.js
    next_buddytrip_handler --> public_api
    next_buddytrip_handler --> next_buddytrip_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as BuddyTripApp
    participant H as next_buddytrip/handler.py
    participant Pub as public_api.py
    User->>UI: 지역/내 주변 반려동물 동반 장소 검색
    UI->>H: region / search / near
    H->>Pub: 관광지·식당·숙소 조회
    Pub-->>UI: 장소 리스트 + 지도 마커 + 날씨
    User->>UI: 여행 코스 저장 및 방문 사진/메모 기록
    UI->>H: course_save / memo / photo_add
    H-->>UI: 내 기록(Record) 저장 완료
```

---

## 7. 역량강화 카테고리

### `app-04` 기술 면접 모의 코치

```mermaid
classDiagram
    class InterviewCoachApp {
        +OutlinePanel (면접 개요)
        +QuestionPanel (질문/답변)
        +CodeView (코드 리뷰)
        +ScoreCard (채점표)
        +ReviewPanel / ReportPanel / SummaryPanel / WaitingPanel
    }
    class interview_coach_team {
        +team_entry.py (run_team)
        +handler.py
        +bank.py (질문 은행)
        +scoring.py (채점)
        +code_review.py / review_rules.py
        +outline.py / glossary.py / prompt.py
    }
    InterviewCoachApp ..> interview_coach_team : run_team
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as InterviewCoachApp
    participant BE as interview_coach/handler.py
    participant Score as scoring.py + code_review.py
    User->>UI: 직무/트랙 선택 및 면접 시작
    UI->>BE: 질문 세트 요청 (bank.py)
    BE-->>UI: 기술 면접 질문
    User->>UI: 답변 또는 코드 제출
    UI->>BE: 답변 평가 요청
    BE->>Score: 채점표 기준 누락 포인트 & 꼬리질문 생성
    Score-->>UI: ScoreCard + 꼬리질문 + 최종 ReportPanel
```

---

### `app-10` 독서 토론

> **로컬 폴더 필수** · **Kokoro TTS** 연동

```mermaid
classDiagram
    class ReadingClubApp {
        +localBookStore.js (내 PC 도서/벡터 저장)
        +ReadAloud.jsx (Kokoro TTS 재생)
        +챕터 선택 · 스포일러 방지 토론 창
    }
    class reading_club_handler {
        +run_reading_club(payload, user_id)
        actions: init, analyze_txt, generate_outline, start_chapter, send_message, translate_message, speak
    }
    class txt_splitter {
        +decode_txt_bytes()
        +analyze_and_split_txt()
        +split_text_by_30k_paragraphs()
        +build_current_chapter_context()
    }
    class storage {
        +cosine_similarity()
        +rank_same_book_related_memories()
    }
    ReadingClubApp ..> reading_club_handler : api.js
    reading_club_handler --> txt_splitter
    reading_club_handler --> storage
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as ReadingClubApp
    participant Local as localBookStore.js
    participant H as reading_club/handler.py
    participant Split as txt_splitter.py
    participant TTS as Kokoro TTS
    User->>UI: 도서명 입력 또는 txt 파일 업로드
    UI->>H: analyze_txt / generate_outline
    H->>Split: 목차 및 30KB 문단 단위 자동 분할
    H-->>UI: 챕터 목록 (로컬 저장)
    User->>UI: 특정 챕터 선택 & 토론 메시지 전송
    UI->>H: send_message (현재 챕터까지만 컨텍스트 제한)
    H-->>UI: 영어 기본 응답 (+ translate_message 한국어 번역)
    User->>UI: 음성 듣기 클릭
    UI->>H: speak
    H->>TTS: 음성 합성 반환
```

---

### `app-11` / `app-13` / `app-14` / `app-15` 외국어 공부 (영어·프랑스어·일본어·스페인어)

> 공통 엔진 `english_study/handler.py`의 `run_language_study()`를 4개 언어가 재사용하며, **Kokoro TTS**를 지원합니다.

```mermaid
classDiagram
    class EnglishStudyApp {
        +api.js
        +languages.js
        +index.jsx (13개 장소·상황·장면 그림·회화 교정·TTS)
    }
    class FrenchStudyApp { +index.jsx }
    class JapaneseStudyApp { +index.jsx }
    class SpanishStudyApp { +index.jsx }

    class english_study_handler {
        +run_english_study(payload, user_id)
        +run_language_study(payload, user_id, lang_code)
        actions: init, generate_situations, generate_scene_image
        actions: start_conversation, send_message, add_second_partner
        actions: apply_special_condition, translate_message, speak
        actions: get_review_items, delete_review_item
    }
    class french_study_handler { +run_french_study() }
    class japanese_study_handler { +run_japanese_study() }
    class spanish_study_handler { +run_spanish_study() }
    class shared_modules {
        +languages.py (언어별 프로필)
        +scenarios.py (장소/상황 로컬라이즈)
        +interruptions.py (돌발 상황)
        +db.py (복습 노트 저장)
    }

    FrenchStudyApp ..> EnglishStudyApp : reuses UI
    JapaneseStudyApp ..> EnglishStudyApp : reuses UI
    SpanishStudyApp ..> EnglishStudyApp : reuses UI
    EnglishStudyApp ..> english_study_handler : api.js
    french_study_handler --> english_study_handler : lang="fr"
    japanese_study_handler --> english_study_handler : lang="ja"
    spanish_study_handler --> english_study_handler : lang="es"
    english_study_handler --> shared_modules
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as LanguageStudyApp (EN/FR/JA/ES)
    participant H as run_language_study()
    participant DB as english_study/db.py
    participant TTS as Kokoro TTS
    User->>UI: 장소(공항/식당 등) 및 상황 선택
    UI->>H: generate_situations / generate_scene_image / start_conversation
    H-->>UI: 장면 그림 + 첫 회화 문장
    User->>UI: 학습자 문장 입력
    UI->>H: send_message
    H->>DB: 부자연스러운 표현 교정 시 복습 노트(save_review_note) 저장
    H-->>UI: 상대 답변 + 자연스러운 예시문 교정
    opt 번역 / 음성 / 돌발상황
        UI->>H: translate_message / speak(TTS) / apply_special_condition / add_second_partner
    end
```

---

### `next-careermate` CareerMate 직업 흥미 검사

```mermaid
classDiagram
    class CareerMateApp {
        +data.js (36개 질문 · 홀랜드 6유형 · 120개 직업)
        +logic.js (흥미 점수 계산 및 직업 매칭)
        +index.jsx (캐릭터 결과 화면)
    }
    class next_careermate_handler {
        +run_next_careermate(payload, user_id)
        actions: init, save_result, delete
    }
    CareerMateApp ..> next_careermate_handler : api.js
    next_careermate_handler --> next_careermate_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as CareerMateApp
    participant H as next_careermate/handler.py
    UI->>H: init (저장된 검사 기록 로드)
    User->>UI: 36개 문항 응답
    UI->>UI: logic.js로 홀랜드 6유형 점수 & 추천 직업 계산
    UI->>H: save_result
    H-->>UI: 결과 저장 및 이력 갱신
```

---

## 8. Tools 카테고리

### `app-16` PLANA

> 공통 핸들러 외에 **전용 REST Router (`plana/router.py`)** 제공

```mermaid
classDiagram
    class PlanaApp {
        +Home / ProjectBrowser / Planner / TopNav / TopicTiles
        +DocumentSheet / AnalysisSheet / ScheduleSheet / TeamSheet
        +TutorDrawer / PolishDrawer / PrintReport (PDF/Word)
    }
    class plana_router {
        +ROUTE: /, /{project_id}, /run, /generate, /polish
        +ROUTE: /assist, /chat, /chats, /chats/{chat_id}
        +ROUTE: /dismiss, /restore, /seen
    }
    class plana_backend {
        +handler.py (run_plana)
        +projects.py / models.py / schemas.py
        +tutor.py / tutor_analysis.py / tutor_assist.py
        +rag.py / ai_runtime.py / db.py
    }
    PlanaApp ..> plana_router : REST API
    plana_router --> plana_backend
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as PlanaApp
    participant R as plana/router.py
    participant Tutor as tutor.py + rag.py
    User->>UI: 기획서 프로젝트 생성 및 섹션 편집
    UI->>R: POST /generate 또는 /polish
    R->>Tutor: 기획서 초안 생성·윤문·현황분석
    Tutor-->>UI: DocumentSheet / ScheduleSheet / TeamSheet 갱신
    User->>UI: AI Tutor 질문 또는 PDF/Word 인쇄
    UI->>R: POST /chat
    R-->>UI: TutorDrawer 답변
```

---

### `app-17` 생활서류 비서

> 공통 핸들러 외에 **전용 REST Router (`life_doc/router.py`)** 제공

```mermaid
classDiagram
    class LifeDocApp {
        +UploadPanel / DocumentList
        +AnalysisView / DdayBadge
        +TaskBoard / TaskItem
        +ChatPanel (서류 챗봇)
    }
    class life_doc_router {
        +ROUTE: /health, /documents, /documents/{doc_id}
        +ROUTE: /documents/{doc_id}/chat, /documents/{doc_id}/messages
        +ROUTE: /tasks, /tasks/{task_id}
    }
    class life_doc_backend {
        +text_extractor.py (PDF/텍스트 추출)
        +document_analyzer.py / document_rules.py
        +document_search.py / money_plan.py
        +chat_service.py / ai_service.py / db.py
    }
    LifeDocApp ..> life_doc_router : REST API
    life_doc_router --> life_doc_backend
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as LifeDocApp
    participant R as life_doc/router.py
    participant Ext as text_extractor + document_analyzer
    User->>UI: 고지서/안내문 PDF 또는 텍스트 업로드
    UI->>R: POST /documents
    R->>Ext: 텍스트 추출 → 기한·금액·필요서류·할일 체크리스트 생성
    Ext-->>UI: AnalysisView + DdayBadge + TaskBoard
    User->>UI: 서류 내용 챗봇 질문
    UI->>R: POST /documents/{doc_id}/chat
    R-->>UI: 근거 기반 답변 (ChatPanel)
```

---

### `app-18` Formeter

```mermaid
classDiagram
    class FormeterApp {
        +수정 전·후 예시 입력기
        +AI 변환 프롬프트 편집기
        +파일 업로드 및 일괄 변환/다운로드
        +저장된 변환 규칙 목록
    }
    class formeter_handler {
        +run_formeter(payload, user_id)
        actions: list_rules, save_rule, delete_rule, generate_rule, test_rule, apply_files
    }
    class rule_engine {
        +generate_prompt_from_examples()
        +transform_text_with_prompt()
    }
    FormeterApp ..> formeter_handler : api.js
    formeter_handler --> rule_engine
    formeter_handler --> formeter_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as FormeterApp
    participant H as formeter/handler.py
    participant Eng as rule_engine.py
    User->>UI: 수정 전·후 예시 입력 후 규칙 생성
    UI->>H: generate_rule
    H->>Eng: AI 모델용 변환 프롬프트 생성
    Eng-->>UI: 변환 프롬프트 (저장 가능: save_rule)
    User->>UI: 텍스트 파일 선택 및 변환 실행
    UI->>H: apply_files
    H->>Eng: AI 모델로 파일 일괄 변환
    Eng-->>UI: 변환 결과 미리보기 및 다운로드
```

---

### `app-19` SSH 터미널

> 접속 시 **새 창(`/apps/app-19?mode=terminal`)**으로 분리되며, **서버 디스크 로그 저장 없이 내 PC `<폴더 설정>/sshlog/`에 1MB 줄 단위 분할 저장**

```mermaid
classDiagram
    class SshTerminalApp {
        +접속 설정 창 (/apps/app-19)
        +새 터미널 창 (?mode=terminal)
        +ansiRenderer.jsx (ANSI 색상/제어문자 렌더)
        +폰트(22px 기본)/창 크기 localStorage 저장
        +한줄 입력 / Single Key 모드
        +전체 보기 / Filter 보기 / 트리거 로깅(메모리)
    }
    class ssh_terminal_handler {
        +run_ssh_terminal(payload, user_id)
        actions: init, save_profile, delete_profile, generate_filter
        actions: term_connect, term_send, term_poll, term_clear, term_disconnect
        actions: update_logging, download_log
    }
    class session_mgr {
        +start_terminal() / stop_terminal()
        +send_terminal_input()
        +get_terminal_snapshot()
        +process_remote_data()
        +update_logging_config()
    }
    SshTerminalApp ..> ssh_terminal_handler : api.js
    ssh_terminal_handler --> session_mgr
    ssh_terminal_handler --> ssh_terminal_db
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant Setup as /apps/app-19
    participant Popup as /apps/app-19?mode=terminal
    participant H as ssh_terminal/handler.py
    participant SM as session_mgr.py
    participant Remote as Remote SSH
    participant LocalFS as 내 PC <폴더 설정>/sshlog/

    opt 자연어 필터 설정
        User->>Setup: 예: "#으로 시작하고 VISUAL 포함 라인만 출력"
        Setup->>H: generate_filter
        H-->>Setup: AI 생성 필터 명령어 반환
    end
    User->>Setup: 연결 클릭
    Setup->>H: term_connect
    H->>SM: start_terminal (xterm-256color)
    SM->>Remote: SSH 접속
    Setup->>Popup: window.open(?mode=terminal)
    loop 폴링 (term_poll)
        Remote-->>SM: 수신 데이터
        SM->>SM: 수신 스트림 Filter / 메모리 트리거 매칭 & 카운트 집계
        SM-->>Popup: 표시 라인(로그인쉘·입력 항상 포함) + 전체 로그 라인
        Popup->>LocalFS: 1MB 줄 단위 분할 저장 (_part001.log, _part002.log)
    end
```

---

### `app-20` EDA Tool

```mermaid
classDiagram
    class EdaToolApp {
        +datasets: DatasetSummary[]
        +activeTab: preview | analysis | ai_search | split
        +timeColumn / timeUnit (기본: s)
        +mainColumn / selectedElement / colValuesCacheRef
        +subColumn / subSelectedElement / valueColumn / bucketSize
        +aiSearchQuery / pythonCode / searchColorColumn
        +Charts.jsx (BarChartCard / LineChartCard)
        +EVENT_ROW_PALETTE (10색 EVENT 구분)
    }
    class eda_handler {
        -_USER_DATASETS: dict (최대 60개/유저)
        +run_eda_tool(payload, user_id)
        actions: init, load_files, get_preview, get_column_values
        actions: update_time_config, analyze
        actions: ai_analyze_search, python_search, ai_split
        actions: download_dataset, remove_dataset, clear_datasets
    }
    class parser {
        +parse_tabular_file()
        +rows_to_csv_text()
    }
    class time_detector {
        +DERIVED_TIME_SEC_COL: "time_sec"
        +detect_time_column_with_ai()
        +heuristic_detect_time_column()
        +apply_time_seconds()
    }
    class analyzer {
        +analyze_columns()
    }
    class python_search {
        +generate_python_search_with_ai()
        +execute_python_search()
        -_validate_safe_ast()
    }
    class splitter {
        +generate_and_apply_split()
        -_eval_rule()
    }
    EdaToolApp ..> eda_handler : api.js
    eda_handler --> parser
    eda_handler --> time_detector
    eda_handler --> analyzer
    eda_handler --> python_search
    eda_handler --> splitter
```

```mermaid
sequenceDiagram
    actor User as 사용자
    participant UI as EdaToolApp
    participant H as eda_tool/handler.py
    participant TD as time_detector.py
    participant AN as analyzer.py
    participant PS as python_search.py
    participant SP as splitter.py
    participant AI as AI Model API

    User->>UI: CSV/Excel 파일 또는 폴더 로드
    UI->>H: load_files
    H->>TD: 상위 100줄 AI Time 컬럼 감지 + 초(time_sec, 기본 단위 s) 자동 생성
    H-->>UI: datasets + preview (최대 100줄)

    User->>UI: 기준 Column 선택 (청크 5000행 집계 & 메모리 캐시)
    UI->>H: get_column_values
    H-->>UI: values (cached 플래그 포함)
    User->>UI: Element + Sub Column + Sub Filter + 집계 대상 Column 선택 후 Analysis
    UI->>H: analyze
    H->>AN: 1차/2차 필터 기반 Sub 통계, 시간(초)/행 구간 집계, 미리보기 100줄
    AN-->>UI: KPI + 그래프 + 필터 미리보기

    User->>UI: 자연어 검색 (예: ue_context_id별 RA_001~003 이후 RA_004 누락/FAIL)
    UI->>H: ai_analyze_search
    H->>PS: AI Python 코드 생성 (def search(rows))
    PS->>AI: 상위 15행 + 조건 전달
    PS->>PS: AST 검증 + 제한 샌드박스 실행
    PS-->>UI: 관련 로그 전체 + 요약 통계 (EVENT별 색상 구분 + 범례)

    User->>UI: CSV 분리 기준 입력
    UI->>H: ai_split
    H->>SP: group_by / rules 선언적 JSON 계획 실행
    SP-->>UI: 분리된 CSV 데이터셋 등록 (time_config 상속)
```

---

## 11. 테스트 케이스 현황 및 코드 커버리지 (App별 / Main 공통)

전체 자동화 테스트 케이스는 **총 962개**입니다 (`2026-12-21 14:10` 전체 실행 기준).

- **Backend UT (`pytest`) 실행 결과**: **837 Passed / 0 Failed (100% Pass)**
- **전체 코드 커버리지 (`app/`)**: **73.1%** (`27,409` stmts / `7,373` miss, 이전 `69.5%` → **+3.6%p**)
- 상세 HTML 리포트: `backend/htmlcov/index.html`

| 구분                              |     Backend UT (`pytest`) | Frontend E2E (`Playwright`) |            합계 |
| :-------------------------------- | --------------------------: | ----------------------------: | --------------: |
| **개별 Application (24개)** |           732개 (23개 파일) |              93개 (27개 파일) | **825개** |
| **Main / 공통 기능**        |           105개 (17개 파일) |              32개 (15개 파일) | **137개** |
| **전체 합계**               | **837개 (40개 파일)** |   **125개 (42개 파일)** | **962개** |

### 11.1 Application별 테스트 케이스 수 및 커버리지

|        슬롯        | 서비스명            | UT (`pytest`) | Pass / Fail |                          E2E (`Playwright`) | Backend Coverage | 비고                                       |
| :-----------------: | :------------------ | --------------: | :---------: | --------------------------------------------: | ---------------: | :----------------------------------------- |
|     `app-01`     | 스토리북            |               7 |    7 / 0    |           4 (`app-01` 1 + `story-tree` 3) |  **82.2%** |                                            |
|     `app-02`     | 그림해설            |               3 |    3 / 0    |                                             1 |  **97.4%** | 보강 완료 (이전 68.6%)                     |
|     `app-03`     | 주식 정보 30초 체크 |              79 |   79 / 0   |                                             8 |  **91.1%** |                                            |
|     `app-04`     | 기술 면접 모의 코치 |             113 |   113 / 0   |                                            25 |  **97.2%** | 이전 94.6% (24 Fail → 0)                  |
|     `app-05`     | 스케줄러            |               9 |    9 / 0    |                                             1 |  **84.9%** | 보강 완료 (이전 65.6%)                     |
|     `app-06`     | 오늘의 쉼표         |             283 |   283 / 0   |                                            13 |  **97.5%** | 이전 97.4% (6 Fail → 0)                   |
|     `app-07`     | 몬스터 디펜스       |               2 |    2 / 0    |        3 (`squad-defense` 1 + `result` 2) |  **88.4%** |                                            |
|     `app-08`     | 초원의 개구리       |               3 |    3 / 0    |           3 (`aqua-quest` 1 + `result` 2) |  **81.7%** |                                            |
|     `app-09`     | 그림일기            |              23 |   23 / 0   |                                             1 |  **84.1%** | `test_diary_image_size.py`(11) 공통 별도 |
|     `app-10`     | 독서 토론           |              19 |   19 / 0   |          2 (`reading-club` 1 + `multi` 1) |  **74.5%** | 보강 완료 (이전 70.0%)                     |
|     `app-11`     | 영어 공부           |              19 |   19 / 0   |  2 (`english-study` 1 + `custom-scene` 1) |  **76.6%** | 전체 스위트 기준                           |
|     `app-12`     | 역량 게임 연습장    |             115 |   115 / 0   |                                            17 |  **97.7%** |                                            |
|     `app-13`     | 프랑스어 공부       |            15\* |   15 / 0   |   2 (`french-study` 1 + `custom-scene` 1) | **100.0%** | 래퍼 모듈 (공용 엔진 검증)                 |
|     `app-14`     | 일본어 공부         |            15\* |   15 / 0   | 2 (`japanese-study` 1 + `custom-scene` 1) | **100.0%** | 래퍼 모듈 (공용 엔진 검증)                 |
|     `app-15`     | 스페인어 공부       |            15\* |   15 / 0   |  2 (`spanish-study` 1 + `custom-scene` 1) | **100.0%** | 래퍼 모듈 (공용 엔진 검증)                 |
|     `app-16`     | PLANA               |               1 |    1 / 0    |                                             0 |  **48.9%** |                                            |
|     `app-17`     | 생활서류 비서       |               1 |    1 / 0    |                                             0 |  **24.3%** |                                            |
|     `app-18`     | Formeter            |               4 |    4 / 0    |                                             1 |  **98.3%** | 보강 완료 (이전 68.0%)                     |
|     `app-19`     | SSH 터미널          |               9 |    9 / 0    |                                             1 |  **94.8%** | `test_safe_ssh.py`(1) 포함, 이전 61.9%   |
|     `app-20`     | EDA Tool            |               5 |    5 / 0    |                                             1 |  **85.6%** | 보강 완료 (이전 67.5%)                     |
|   `next-pickit`   | Pickit 취향 월드컵  |               6 |    6 / 0    |                                             1 |  **93.0%** |                                            |
| `next-greenways` | GreenWays           |               6 |    6 / 0    |                                             1 |  **48.9%** |                                            |
| `next-careermate` | CareerMate          |               4 |    4 / 0    |                                             1 |  **94.7%** |                                            |
| `next-buddytrip` | BuddyTrip           |               6 |    6 / 0    |                                             1 |  **80.1%** |                                            |

> \* `app-13` / `app-14` / `app-15`는 `test_language_study.py`(총 15개)를 공유하며, 위 합계(`732`)에서는 중복 없이 1회만 집계했습니다.

### 11.2 Main / 공통 기능 테스트 케이스 수 및 커버리지

#### Backend UT (`pytest`, 105개 — 전원 Pass)

| 파일                                | 케이스 수 | Pass / Fail | 대상 모듈 / Coverage                                                 |
| :---------------------------------- | --------: | :---------: | :------------------------------------------------------------------- |
| `test_kokoro_tts.py`              |        19 |   19 / 0   | Kokoro TTS (일본어 `pyopenjtalk-plus` G2P 호환 수정 완료)          |
| `test_user_profile_language.py`   |        12 |   12 / 0   | 사용자 영어 이름·성별 프로필                                        |
| `test_diary_image_size.py`        |        11 |   11 / 0   | 이미지 크기/생성 공용                                                |
| `test_nvidia_vision.py`           |         9 |    9 / 0    | `app/core` (**84.9%**)                                       |
| `test_three_way_conversation.py`  |         8 |    8 / 0    | 3자 대화 공용 (언어 공부 4종)                                        |
| `test_nvidia_image.py`            |         7 |    7 / 0    | NVIDIA 이미지 생성 공용                                              |
| `test_weather.py`                 |         7 |    7 / 0    | `app/services/weather.py` (**93.1%**, 이전 71.0%)            |
| `test_assistant.py`               |         6 |    6 / 0    | `app/services/assistant.py` (**100.0%**, 이전 66.1%)         |
| `test_portal_core.py`             |         6 |    6 / 0    | `app/routers` (**87.4%**), `app/main.py` (**80.5%**) |
| `test_usage_summary.py`           |         6 |    6 / 0    | `app/services/tracker.py` (**92.2%**)                        |
| `test_news_rss.py`                |         5 |    5 / 0    | `app/services/news_rss.py` (**88.0%**)                       |
| `test_ai_settings.py`             |         2 |    2 / 0    | AI 모델 전역 설정                                                    |
| `test_ai_settings_per_service.py` |         2 |    2 / 0    | 서비스별 다중 모델 설정                                              |
| `test_db_seed_and_cache.py`       |         2 |    2 / 0    | `app/db` (**98.5%**, 이전 77.1%)                             |
| `test_ai_error_alert.py`          |         1 |    1 / 0    | 전역 AI 실패 Alert                                                   |
| `test_services_readiness.py`      |         1 |    1 / 0    | 사전 설정 누락 검사                                                  |
| `apps/test_isolation.py`          |         1 |    1 / 0    | 서비스 간 격리 검증                                                  |

#### Frontend E2E (`Playwright`, 32개)

| 파일                                                                                                                                                                                                                                       | 케이스 수 |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------: |
| `model-api-fail-alerts.spec.ts`                                                                                                                                                                                                          |        11 |
| `assistant-chatbot.spec.ts`                                                                                                                                                                                                              |         3 |
| `auth-guard.spec.ts`                                                                                                                                                                                                                     |         2 |
| `auto-logout.spec.ts`                                                                                                                                                                                                                    |         2 |
| `profile-english-name.spec.ts`                                                                                                                                                                                                           |         2 |
| `recommendation.spec.ts`                                                                                                                                                                                                                 |         2 |
| `weather.spec.ts`                                                                                                                                                                                                                        |         2 |
| `admin-management.spec.ts`, `ai-apps-routing.spec.ts`, `ai-error-alert.spec.ts`, `ai-model-settings.spec.ts`, `main-dashboard.spec.ts`, `news-rss.spec.ts`, `service-isolation.spec.ts`, `usage-tracking.spec.ts` (각 1개) |         8 |
