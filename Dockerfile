# Lightweight 15-second Dockerfile for Hugging Face Spaces (port 7860), Render, Railway, Fly.io
# Uses pre-built frontend/dist + Python FastAPI + SQLite WAL (< 80 MB RAM, zero Node OOM!)
FROM python:3.11-slim
WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ ./backend/
COPY frontend/dist/ ./frontend/dist/

WORKDIR /app/backend
ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
