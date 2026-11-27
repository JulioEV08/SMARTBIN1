@echo off
setlocal EnableExtensions
title MechaNova SmartShelf v3.0 - Lanzador Demo 1 Clic

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ============================================================================
echo   MechaNova SmartShelf v3.0 - Gemelo Digital Ciberfisico (FrED Factory NL)
echo ============================================================================
echo.

REM 1. Detectar Python del entorno virtual o sistema
set "PY_EXE=%ROOT%\backend\.venv\Scripts\python.exe"
if not exist "%PY_EXE%" (
    echo [1/4] Creando entorno virtual Python en backend\.venv ...
    python -m venv "%ROOT%\backend\.venv"
    "%PY_EXE%" -m pip install -r "%ROOT%\backend\requirements.txt"
)

REM 2. Verificar dependencias de Node en frontend
if not exist "%ROOT%\frontend\node_modules" (
    echo [2/4] Instalando dependencias del frontend Vite ...
    pushd "%ROOT%\frontend"
    call npm install
    popd
)

echo [1/3] Iniciando Backend FastAPI + SQLite WAL en http://127.0.0.1:8000 ...
start "MechaNova Backend FastAPI :8000" cmd /k "cd /d "%ROOT%\backend" && "%PY_EXE%" -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"

echo [2/3] Iniciando Frontend 3D Vite en http://localhost:5173 ...
start "MechaNova Frontend Vite :5173" cmd /k "cd /d "%ROOT%\frontend" && npm run dev -- --port 5173"

echo [3/3] Esperando a que los servidores esten en linea para abrir el navegador...
powershell -NoProfile -Command ^
  "for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 500 }"

start "" "http://localhost:5173"

echo.
echo Listo para presentar: http://localhost:5173
echo Backend API Docs:     http://127.0.0.1:8000/docs
echo.
endlocal
