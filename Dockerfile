# Multi-stage Dockerfile: single Render Web Service serving both Frontend (Vite dist) and Backend (FastAPI)

# 1. Build React + Vite Frontend
FROM node:20-slim AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Empty VITE_API_BASE_URL makes frontend call same-origin /api/*
ENV VITE_API_BASE_URL=""
RUN npm run build

# 2. Run FastAPI Backend + Serve Built Frontend SPA
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FRONTEND_DIST_DIR=/app/frontend/dist

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend/ /app/backend/
COPY eda*.csv /app/
COPY --from=frontend-builder /build/frontend/dist /app/frontend/dist

WORKDIR /app/backend
EXPOSE 8000

# Single worker (--workers 1) is required for SQLite and in-memory SSH sessions
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
