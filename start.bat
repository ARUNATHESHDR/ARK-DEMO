@echo off
setlocal enabledelayedexpansion

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "BACKEND_DIR=%ROOT_DIR%\backend"
set "FRONTEND_DIR=%ROOT_DIR%\frontend"
set "VENV_DIR=%BACKEND_DIR%\.venv"
set "REQ_FILE=%BACKEND_DIR%\requirements.txt"

where python >nul 2>&1
if errorlevel 1 (
    echo Error: 'python' is required but was not found on your PATH.
    exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
    echo Error: 'node' is required but was not found on your PATH.
    exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
    echo Error: 'npm' is required but was not found on your PATH.
    exit /b 1
)

echo ==^> Checking Python backend environment...
if not exist "%VENV_DIR%\Scripts\python.exe" (
    echo Creating virtual environment in backend\.venv...
    python -m venv "%VENV_DIR%"
    if errorlevel 1 exit /b 1
)

echo Installing/verifying backend dependencies...
"%VENV_DIR%\Scripts\python.exe" -m pip install -r "%REQ_FILE%"
if errorlevel 1 exit /b 1

if not exist "%BACKEND_DIR%\.env" (
    if not exist "%BACKEND_DIR%\.env.example" (
        echo Error: backend\.env.example was not found.
        exit /b 1
    )
    copy "%BACKEND_DIR%\.env.example" "%BACKEND_DIR%\.env" >nul
    if errorlevel 1 exit /b 1
    echo Created backend\.env from .env.example.
    echo Reminder: add your GEMINI_API_KEY and ELEVENLABS_API_KEY in backend\.env.
)

findstr /C:"your_gemini_api_key" "%BACKEND_DIR%\.env" >nul 2>&1
if not errorlevel 1 (
    echo Warning: GEMINI_API_KEY in backend\.env still has the placeholder value.
)

findstr /C:"your_elevenlabs_api_key_here" "%BACKEND_DIR%\.env" >nul 2>&1
if not errorlevel 1 (
    echo Warning: ELEVENLABS_API_KEY in backend\.env still has the placeholder value.
)

echo ==^> Checking frontend dependencies...
pushd "%FRONTEND_DIR%"
call npm install
if errorlevel 1 (
    popd
    exit /b 1
)
popd

echo ==^> Starting FastAPI backend on http://localhost:8000 ...
start "ARK Backend (FastAPI)" /D "%BACKEND_DIR%" cmd /k ""%VENV_DIR%\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000"

echo ==^> Starting Vite frontend on http://localhost:5173 ...
start "ARK Frontend (Vite)" /D "%FRONTEND_DIR%" cmd /k "npm run dev -- --port 5173"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ARK is starting in two windows:
echo   Frontend: http://localhost:5173
echo   Backend:  http://localhost:8000 (docs at http://localhost:8000/docs)
echo.
endlocal
