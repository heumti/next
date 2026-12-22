@echo off
setlocal

set "ROOT_DIR=%~dp0"
if "%E2E_BACKEND_PORT%"=="" set "E2E_BACKEND_PORT=8123"
if "%E2E_FRONTEND_PORT%"=="" set "E2E_FRONTEND_PORT=5273"
set "OPENAI_MOCK_MODE=true"
set "EXTERNAL_DATA_MOCK_MODE=true"

echo [E2E] Backend Port=%E2E_BACKEND_PORT% / Frontend Port=%E2E_FRONTEND_PORT%
echo [E2E] OPENAI_MOCK_MODE=true / EXTERNAL_DATA_MOCK_MODE=true

pushd "%ROOT_DIR%e2e"
if "%~1"=="" (
    call npx.cmd playwright test
) else (
    call npx.cmd playwright test %*
)
set "EXIT_CODE=%ERRORLEVEL%"
popd

endlocal & exit /b %EXIT_CODE%
