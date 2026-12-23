@echo off
chcp 65001 >nul
rem Kokoro local TTS setup: installs backend packages and downloads the model files (~350MB).
rem No API key is needed. Files go to backend\models\kokoro\ (ignored by git).

cd /d "%~dp0backend"

set "PY=python.exe"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"

echo [1/2] Installing local Kokoro TTS packages (requirements-local.txt ...)
"%PY%" -m pip install -r requirements-local.txt
if errorlevel 1 (
    echo Package install failed.
    pause
    exit /b 1
)

echo.
echo [2/2] Downloading Kokoro model files
"%PY%" scripts\download_kokoro_models.py
set "RESULT=%ERRORLEVEL%"

echo.
pause
exit /b %RESULT%
