# VeriDrug System Architecture

## Overview
VeriDrug is organized into three decoupled layers:

1. **Frontend (`frontend/`)**: Next.js App Router (TypeScript + Tailwind CSS + Recharts + TanStack Query) providing 22 dedicated pharmaceutical research pages plus Presentation Mode (`/demo`).
2. **Backend (`backend/app/`)**: FastAPI async server with SQLAlchemy 2.0, Pydantic v2, Argon2 + JWT RBAC, sliding-window rate limiting, RDKit cheminformatics, XGBoost/RF/PyTorch DTI inference, ReportLab PDF export, and resilient external scientific connectors.
3. **Database (PostgreSQL 16)**: 25 normalized tables managed by Alembic (`backend/alembic/versions/8ba83c68d878_initial_veridrug_schema.py`), keeping raw downloaded payloads, processed ML datasets, and isolated historical TB corpora separated.

## Provenance & Evidence Categories
Every scientific claim, knowledge graph edge, and workflow panel classifies information into one of five categories:
1. `experimental_evidence`
2. `literature_supported`
3. `computational_prediction`
4. `ai_hypothesis`
5. `insufficient_evidence`

## Historical TB Isolation
The Historical Tuberculosis Evaluation module enforces `publication_date <= 1999-12-31` at ingestion (`ingest_historical_tb_corpus`) and SQL query (`query_historical_tb`), storing post-1999 records in quarantine and keeping hidden benchmark answer keys isolated server-side (`historical_answer_keys`).
