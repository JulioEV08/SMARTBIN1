@echo off
setlocal EnableExtensions
title MechaNova SmartShelf v3.0 - Compartir Demo Publica (Cloudflare HTTPS)

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "PY_EXE=%ROOT%\backend\.venv\Scripts\python.exe"

echo ============================================================================
echo   MechaNova SmartShelf v3.0 - Enlace Publico Estable (Cloudflare HTTPS)
echo ============================================================================
echo.

REM 1. Asegurar compilacion del frontend 3D en frontend\dist
if not exist "%ROOT%\frontend\dist\index.html" (
    echo [1/3] Compilando visor 3D de produccion...
    pushd "%ROOT%\frontend"
    call npm run build
    popd
)

REM 2. Levantar servidor unificado FastAPI (sirve 3D en / y Swagger API en /docs)
echo [2/3] Iniciando servidor unificado (3D + API + SQLite WAL) en puerto 8000...
start "MechaNova Unified Server :8000" cmd /k "cd /d "%ROOT%\backend" && "%PY_EXE%" -m uvicorn main:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul

REM 3. Abrir tunel publico HTTPS estable con cloudflared (no rota dominio)
set "CF_EXE=%ROOT%\tools\cloudflared.exe"
if not exist "%CF_EXE%" set "CF_EXE=cloudflared"

echo [3/3] Abriendo tunel publico Cloudflare HTTPS (copia la URL *.trycloudflare.com)...
echo.
echo   - Demo 3D:       https://^<TU-URL^>.trycloudflare.com
echo   - API / Datos:   https://^<TU-URL^>.trycloudflare.com/docs
echo.
"%CF_EXE%" tunnel --protocol http2 --no-autoupdate --url http://127.0.0.1:8000
endlocal
