# SSH 터미널 (`app-19`)

## 1. 서비스 개요
외부 리눅스/원격 서버에 웹에서 직접 SSH 접속하고 명령을 실행하며, **IP·Port·ID·비밀번호 정보로 AI 모델이 자동 접속 스크립트를 생성**해 주고, **Logging Enable 시 원격 수신 데이터를 출력 전에 실시간 필터링해 일치 항목만 화면에 표시하고 나머지는 별도 로그 파일로 저장**하는 도구입니다.

## 실제 화면

![SSH 터미널 실제 화면](./screenshots/app-19.png)

---

## 2. 구조
- **Backend**: `backend/app/ai_modules/ssh_terminal/`
  - `db.py`: 독립 SQLite DB (`service_dbs/ssh_terminal.db`) 및 사용자별 로그 디렉터리 (`service_dbs/ssh_terminal_logs/user_{id}/`)
  - `session_mgr.py`: `paramiko` 기반 실시간 SSH 셸 세션 관리, 원격 수신 스트림 사전 필터링(`process_remote_data`), 로그 파일 기록·조회
  - `handler.py`: `POST /api/ai-apps/app-19/run` 액션 처리 (`init`, `save_profile`, `delete_profile`, `term_connect`, `term_send`, `term_disconnect`, `term_poll`, `term_clear`, `update_logging`, `download_log`, `generate_auto_script`)
- **Frontend**: `frontend/src/ai_apps/SshTerminalApp/`
  - `api.js`, `index.jsx`: 접속 프로필 관리, SSH 터미널·원격 수신 필터 로깅 UI, AI 자동 접속 스크립트 생성 UI
- **아이콘**: `frontend/public/service-icons/app-19.svg`

## 3. 필요한 env 설정 및 기타 설정
- **Python 패키지**: `paramiko>=3.4.0` (`backend/requirements.txt`)
- **AI 모델 설정**: 포털 상단 **`Model 설정`**(OpenAI / NVIDIA / Custom)의 `app-19` 텍스트 슬롯을 사용합니다. (`OPENAI_API_KEY` 등 활성 공급자 키 필요)
- **보안 주의**:
  - 비밀번호는 DB에 저장되지 않으며 세션 메모리에만 유지됩니다.
  - AI 자동 접속 스크립트 생성 시 실제 IP/비밀번호는 외부 AI API로 전송하지 않고 자리표시자(`{{SSH_HOST}}`, `{{SSH_PASSWORD}}` 등)로 생성한 뒤 로컬 서버에서 치환합니다.

## 4. 주요 구현 내용
1. **기본 SSH 터미널 접속 및 화면 출력**: `paramiko` 기반 양방향 셸 접속, `18px` 대형 폰트·`800px` 높이 터미널 출력창, 명령 전송 및 `Ctrl+C` 지원, 최초 접속 서버용 `최초 접속 호스트 키 허용` 옵션.
2. **AI 자동 접속 스크립트 생성**: 입력한 `IP`, `Port`, `ID`, `Password`와 실행 환경(`Python paramiko`, `Bash sshpass`, `PowerShell`, `Windows CMD`)에 맞춰 자동 로그인 스크립트를 생성·복사·다운로드.
3. **Logging Enable & 원격 수신 데이터 실시간 필터 로깅**:
   - **전체 보기**: 원격 수신 데이터를 모두 화면에 출력하면서 `session_all_*.log` 파일에 동시 기록.
   - **Filter 보기**: 화면 출력 전 백엔드 수신 단계(`channel.recv`)에서 정규식/키워드 필터를 적용해 **일치하는 줄만 화면에 표시**하고, **일치하지 않는 나머지 데이터는 화면에 출력하지 않고 `filtered_out_*.log` 파일에 별도 저장** (명령 입력 방식은 동일).
   - 접속 중에도 로깅 ON/OFF, 보기 모드 전환, 필터 정규식 변경을 즉시 적용 가능.

## 5. 실행 방법 및 주의할 점
- 백엔드 테스트: `Set-Location backend; ..\.venv\Scripts\python.exe -m pytest tests/test_ssh_terminal.py -v`
- 호스트 칸에는 `user@`나 `:22` 없이 순수 IP 또는 도메인만 입력하고 포트는 별도 칸에 입력합니다.
- 처음 접속하는 서버는 **`최초 접속 호스트 키 허용`**을 체크한 뒤 접속하세요.
