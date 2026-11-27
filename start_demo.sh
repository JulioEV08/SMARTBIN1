#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "============================================================================"
echo "  MechaNova SmartShelf v3.0 — Gemelo Digital Ciberfísico (FrED Factory NL)"
echo "============================================================================"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo ""
  echo "Deteniendo servidores MechaNova SmartShelf v3.0..."
  if [[ -n "${BACKEND_PID}" ]] && kill -0 "${BACKEND_PID}" 2>/dev/null; then
    kill "${BACKEND_PID}" 2>/dev/null || true
  fi
  if [[ -n "${FRONTEND_PID}" ]] && kill -0 "${FRONTEND_PID}" 2>/dev/null; then
    kill "${FRONTEND_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

# 1. Preparar entorno Python del Backend
if [[ -x "${ROOT_DIR}/backend/.venv/bin/python" ]]; then
  PY_BIN="${ROOT_DIR}/backend/.venv/bin/python"
else
  echo "[Prep] Creando entorno virtual Python en backend/.venv ..."
  python3 -m venv "${ROOT_DIR}/backend/.venv"
  PY_BIN="${ROOT_DIR}/backend/.venv/bin/python"
  "${PY_BIN}" -m pip install -r "${ROOT_DIR}/backend/requirements.txt"
fi

# 2. Preparar dependencias del Frontend
if [[ ! -d "${ROOT_DIR}/frontend/node_modules" ]]; then
  echo "[Prep] Instalando dependencias npm en frontend ..."
  (cd "${ROOT_DIR}/frontend" && npm install)
fi

echo "[1/3] Iniciando Backend FastAPI + SQLite WAL en http://127.0.0.1:8000 ..."
(
  cd "${ROOT_DIR}/backend"
  "${PY_BIN}" -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
) &
BACKEND_PID=$!

echo "[2/3] Iniciando Frontend 3D Vite en http://localhost:5173 ..."
(
  cd "${ROOT_DIR}/frontend"
  npm run dev -- --port 5173
) &
FRONTEND_PID=$!

echo "[3/3] Esperando disponibilidad en http://localhost:5173 ..."
for _ in {1..30}; do
  if curl -fsS "http://127.0.0.1:8000/api/health" >/dev/null 2>&1 && \
     curl -fsS "http://localhost:5173" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if command -v open >/dev/null 2>&1; then
  open "http://localhost:5173"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:5173" >/dev/null 2>&1 || true
fi

echo ""
echo "Listo para presentar: http://localhost:5173"
echo "Presiona Ctrl+C para detener ambos servidores."
wait
