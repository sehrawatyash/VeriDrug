# VeriDrug — Molecule Intelligence AI

**VeriDrug** is a full-stack pharmaceutical research intelligence and computational drug-discovery platform connecting:

`Disease → Pathophysiology → Biochemistry → Target Discovery → Target Validation → Pharmacology → Medicinal Chemistry → Virtual Screening → Drug–Target Prediction → Molecular Optimisation → ADMET & Toxicity → Candidate Ranking → Research Report`

> **Scientific Disclaimer**: VeriDrug is a computational research-support platform for exploratory drug discovery. It is **not** a clinical diagnostic, prescribing, or regulatory decision system.

## Key Capabilities

- **22 Research Pages + Presentation Mode (`/demo`)**: Complete Next.js TypeScript + Tailwind + Recharts + TanStack Query UI covering disease intelligence, unfamiliar disease lookup, pathways, targets, pharmacology, RDKit molecular analytics, virtual screening, DTI prediction, analogue optimisation, ADMET alerts, candidate ranking, interactive knowledge graph, historical TB evaluation, ML benchmarks, report generation, source management, and RBAC audit settings.
- **PostgreSQL 16 + FastAPI Backend**: 25 normalized SQLAlchemy tables managed with Alembic, Argon2 + JWT RBAC, sliding-window rate limiting, and ReportLab PDF export.
- **Real ChEMBL-Trained DTI Pipeline**: RDKit 1,036-dim compound features + 28-dim protein sequence features trained on 1,816 deduplicated experimental ChEMBL bioactivities across 9 targets, comparing Random Forest, Platt-calibrated XGBoost, PyTorch Dual-Encoder MLP, and XGBoost pChEMBL regressor across disjoint Bemis–Murcko scaffold, external holdout, and protein-cluster splits.
- **Strict Historical TB Cutoff (`1999-12-31`)**: Enforced at ingestion and SQL query layers with isolated server-side hidden answer keys.

## Running Tests
```bash
# Backend test suite (PostgreSQL veridrug_test)
cd backend && .venv/bin/pytest -v

# Frontend tests & typecheck
cd frontend && npm test && npx tsc --noEmit
```

See [`docs/deployment.md`](docs/deployment.md), [`docs/architecture.md`](docs/architecture.md), and [`docs/ml_methodology.md`](docs/ml_methodology.md).
