@echo off
setlocal

set "ROOT_DIR=%~dp0"
set "PYTHON_EXE=%ROOT_DIR%.venv\Scripts\python.exe"
if not exist "%PYTHON_EXE%" set "PYTHON_EXE=python.exe"

set "OPENAI_MOCK_MODE=true"
set "EXTERNAL_DATA_MOCK_MODE=true"

echo [PYTEST] OPENAI_MOCK_MODE=true / EXTERNAL_DATA_MOCK_MODE=true
pushd "%ROOT_DIR%backend"
if "%~1"=="" (
    "%PYTHON_EXE%" -m pytest tests -v
) else (
    "%PYTHON_EXE%" -m pytest %*
)
set "EXIT_CODE=%ERRORLEVEL%"
popd

endlocal & exit /b %EXIT_CODE%
