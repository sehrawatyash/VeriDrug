# VeriDrug Deployment Guide

## 1. Local Native Production Run (PostgreSQL 16 + FastAPI + Next.js)

### Prerequisites
- PostgreSQL 16 running on `localhost:5432` with databases `veridrug` and `veridrug_test`
- Python 3.11 virtual environment (`backend/.venv`) with `backend/requirements.txt`
- Node.js 22+ / npm (`frontend/node_modules`)
- `.env` copied from `.env.example` with a strong `SECRET_KEY`

### Backend Setup & Migration
```bash
cd backend
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend Production Build & Start
```bash
cd frontend
npm run build
npm run start
```

### One-Click Demo Initialization
Once both services are running, visit `http://localhost:3000/demo` and click **Initialize Complete Demo** (or call `POST http://localhost:8000/api/v1/demo/initialize`) to populate baseline diseases, targets, ML model evaluations, DTI predictions, Historical TB cutoff benchmarks, and research reports.

## 2. Docker Compose Deployment
```bash
cp .env.example .env
# Edit .env to set a strong SECRET_KEY
docker compose up --build -d
```

- Frontend: `http://localhost:3000`
- Backend OpenAPI Docs: `http://localhost:8000/docs`
- Health Check: `GET http://localhost:8000/api/v1/health`
- DB Readiness Check: `GET http://localhost:8000/api/v1/health/ready`
