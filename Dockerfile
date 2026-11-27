# Multi-stage Dockerfile for 24/7 Cloud Deployment (Render, Hugging Face Spaces, Railway, Fly.io)
# Serves BOTH the 3D Simulator at / AND FastAPI Swagger Docs at /docs on a single port!

# Stage 1: Build Frontend 3D Production Bundle
FROM node:20-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python FastAPI + SQLite WAL Runtime
FROM python:3.11-slim
WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ ./backend/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

WORKDIR /app/backend
ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
