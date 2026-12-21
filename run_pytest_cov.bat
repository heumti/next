@echo off
setlocal

set "ROOT_DIR=%~dp0"
set "PYTHON_EXE=%ROOT_DIR%.venv\Scripts\python.exe"
if not exist "%PYTHON_EXE%" set "PYTHON_EXE=python.exe"

set "OPENAI_MOCK_MODE=true"
set "EXTERNAL_DATA_MOCK_MODE=true"

"%PYTHON_EXE%" -c "import pytest_cov" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] pytest-cov is not installed.
    echo Install: "%PYTHON_EXE%" -m pip install pytest-cov
    endlocal & exit /b 1
)

echo [PYTEST + COVERAGE] OPENAI_MOCK_MODE=true / EXTERNAL_DATA_MOCK_MODE=true
pushd "%ROOT_DIR%backend"
if "%~1"=="" (
    "%PYTHON_EXE%" -m pytest tests --cov=app --cov-report=term-missing --cov-report=html:htmlcov -q
) else (
    "%PYTHON_EXE%" -m pytest %* --cov=app --cov-report=term-missing --cov-report=html:htmlcov
)
set "EXIT_CODE=%ERRORLEVEL%"
popd

if "%EXIT_CODE%"=="0" (
    echo [INFO] HTML coverage report: %ROOT_DIR%backend\htmlcov\index.html
)
endlocal & exit /b %EXIT_CODE%
