# MechaNova SmartShelf v3.0 — Lanzador Unificado (Backend FastAPI :8000 + Frontend Vite 3D :5173)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Iniciando Backend FastAPI + SQLite WAL en http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"

Start-Sleep -Seconds 2

Write-Host "Iniciando Frontend 3D Vite en http://localhost:5173 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"

Write-Host "Listo. Abre http://localhost:5173 en tu navegador." -ForegroundColor Yellow
