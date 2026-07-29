# 🚀 Syntrix

An **Enterprise AI Pipeline Management** system that streamlines client onboarding through AI-powered document generation, transcript analysis, call coaching, and multi-role access control.

---

## 📋 Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Features](#features)
- [Prerequisites](#prerequisites)
- [Getting Started (Docker — Recommended)](#getting-started-docker--recommended)
- [Getting Started (Local Dev)](#getting-started-local-dev)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Key Concepts](#key-concepts)
- [Observability](#observability)
- [Troubleshooting](#troubleshooting)

---

## Overview

The Syntrix platform is a full-stack web application built for enterprise teams to manage the end-to-end client onboarding lifecycle. It combines a React frontend with a FastAPI backend, PostgreSQL database, and AI integrations (via OpenRouter/OpenAI) to automate document generation, call transcript evaluation, and coaching insights.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Framer Motion, Zustand |
| **Backend** | FastAPI (Python), asyncpg, SQLAlchemy, LangChain, LangGraph |
| **Database** | PostgreSQL 15 with pgvector extension |
| **Auth** | Local JWT authentication (passlib + python-jose) |
| **AI** | OpenRouter API (OpenAI-compatible), LangChain agents |
| **Containerisation** | Docker, Docker Compose |
| **Observability** | Grafana, Loki, Promtail (log aggregation + dashboards) |
| **DB Management** | pgAdmin 4 |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Docker Network                        │
│                                                             │
│  ┌──────────────┐     ┌──────────────┐     ┌────────────┐  │
│  │   Frontend   │────▶│   Backend    │────▶│ PostgreSQL │  │
│  │  React/Vite  │     │   FastAPI    │     │ + pgvector │  │
│  │  Port: 5173  │     │  Port: 8000  │     │ Port: 5432 │  │
│  └──────────────┘     └──────────────┘     └────────────┘  │
│                              │                              │
│                    ┌─────────┴────────┐                     │
│                    │                  │                     │
│             ┌──────▼─────┐    ┌───────▼──────┐             │
│             │  OpenRouter │    │   pgAdmin 4  │             │
│             │   AI API    │    │  Port: 5050  │             │
│             └────────────┘    └──────────────┘             │
│                                                             │
│  ┌──────────────┐     ┌──────────────┐     ┌────────────┐  │
│  │   Promtail   │────▶│     Loki     │────▶│  Grafana   │  │
│  │  Log Shipper │     │  Log Store   │     │ Port: 3000 │  │
│  └──────────────┘     └──────────────┘     └────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
client-onboarding/
├── client/                          # React frontend
│   ├── src/
│   │   ├── features/                # Feature-based modules
│   │   │   ├── auth/                # Login / session management
│   │   │   ├── dashboard/           # Main dashboard
│   │   │   ├── clients/             # Client management
│   │   │   ├── projects/            # Project management & wizard
│   │   │   ├── call-types/          # Call type definitions & parameters
│   │   │   ├── system-prompts/      # AI system prompt management
│   │   │   ├── access-control/      # Roles, permissions, user assignment
│   │   │   ├── validation/          # Validation config
│   │   │   ├── observability/       # Grafana embedded dashboards
│   │   │   └── admin/               # Admin panel
│   │   ├── components/              # Shared UI components
│   │   │   ├── layout/              # Sidebar, PageHeader, AppShell
│   │   │   └── ui/                  # Modal, Dropdown, etc.
│   │   ├── stores/                  # Zustand global state (auth, etc.)
│   │   ├── lib/                     # API client (fetch wrapper)
│   │   ├── hooks/                   # Custom React hooks
│   │   └── types/                   # Shared TypeScript types
│   ├── .env                         # Frontend env vars
│   ├── vite.config.ts
│   └── package.json
│
├── server/                          # FastAPI backend
│   ├── src/
│   │   ├── api/                     # Route handlers (one dir per domain)
│   │   │   ├── auth/                # JWT login/register
│   │   │   ├── clients/             # Client CRUD
│   │   │   ├── projects/            # Project CRUD
│   │   │   ├── call_types/          # Call type + parameter management
│   │   │   ├── agents/              # LangChain AI agents
│   │   │   ├── artifacts/           # Generated document artifacts
│   │   │   ├── document_templates/  # Document template management
│   │   │   ├── system_prompts/      # System prompt CRUD
│   │   │   ├── rbac/                # Role-based access control
│   │   │   ├── features/            # Feature flag management
│   │   │   ├── validation/          # Validation config
│   │   │   ├── impact_analysis/     # AI impact analysis
│   │   │   └── system/              # System settings
│   │   ├── database/                # DB connection pool (asyncpg)
│   │   ├── middlewares/             # Logging middleware
│   │   ├── agents/                  # LangGraph agent definitions
│   │   ├── workers/                 # Background task workers
│   │   └── main.py                  # FastAPI app entry point
│   ├── .env                         # Backend env vars
│   ├── requirements.txt
│   └── Dockerfile
│
├── database/
│   └── database_schema.sql          # Full DB schema (auto-applied on first run)
│
├── grafana/                         # Grafana provisioning configs
├── loki-config.yaml                 # Loki log aggregation config
├── promtail-config.yml              # Promtail log shipper config
├── docker-compose.yml               # Main Docker Compose (all services)
└── docker-compose.local.yml         # Local dev overrides
```

---

## Features

### 👥 Client & Project Management
- Create and manage clients with full contact details
- Multi-step project wizard: client details → project setup → data upload → transcript analysis → document generation → AI validation
- Project status tracking across the onboarding pipeline

### 📞 Call Types & AI Coaching
- Define custom call categories (Discovery Call, Sales Call, Kickoff Meeting, etc.)
- Attach AI evaluation parameters to each call type
- Upload transcripts → AI auto-identifies call type → generates coaching analysis
- View coaching history per project: strengths, mistakes, avoid-next-time, actionable checklists, and parameter scorecards

### 📄 Document Generation
- AI-powered document generation from templates
- Template management with variable injection
- Artifact preview and download

### 🤖 AI System Prompts
- Manage system prompts that drive AI behaviour across the platform
- Version and activate/deactivate prompts per feature area

### 🔐 Access Control (RBAC)
- Role-based access control with custom roles and permissions
- User assignment to roles and projects
- Feature flags to enable/disable platform capabilities per environment

### ⚙️ System Settings
- Validation configuration for onboarding pipeline steps
- Generation config for AI document output
- AI agent configuration

### 📊 Observability
- Embedded Grafana dashboards for AI pipeline monitoring
- Structured server logs shipped via Promtail → Loki → Grafana

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop) (includes Docker Compose)
- Git

For local dev without Docker you also need:
- Node.js 20+
- Python 3.11+

---

## Getting Started (Docker — Recommended)

This is the fastest way to run the full stack. Everything — frontend, backend, database, and observability — starts with one command.

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd client-onboarding
```

### 2. Configure environment variables

The defaults work out of the box for local Docker. To use AI features, add your OpenRouter API key to `server/.env`:

```env
# server/.env
DATABASE_URL=postgresql://postgres:postgres@db:5432/client_onboarding
STORAGE_PATH=/app/uploads
JWT_SECRET=local-development-secret-key-123
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_API_KEY=sk-or-your-key-here        # ← Add this
```

> **Note:** Without an `OPENROUTER_API_KEY`, the app runs fine but AI document generation and transcript analysis will not work.

### 3. Start all services

```bash
docker compose up --build
```

The first run takes 2–5 minutes as it installs dependencies and applies the database schema.

### 4. Access the platform

| Service | URL | Credentials |
|---|---|---|
| **Frontend** | http://localhost:5173 | Register via UI |
| **Backend API** | http://localhost:8000 | — |
| **API Docs (Swagger)** | http://localhost:8000/docs | — |
| **pgAdmin** | http://localhost:5050 | `admin@admin.com` / `admin` |
| **Grafana** | http://localhost:3000 | Anonymous viewer |

### 5. Connect pgAdmin to the database (first time only)

1. Open http://localhost:5050 and log in
2. Right-click **Servers** → **Register → Server**
3. Use these connection details:

| Field | Value |
|---|---|
| Host | `db` |
| Port | `5432` |
| Database | `client_onboarding` |
| Username | `postgres` |
| Password | `postgres` |

### 6. Stop all services

```bash
docker compose down
```

To also delete all data volumes (full reset):

```bash
docker compose down -v
```

---

## Getting Started (Local Dev)

Use this if you want faster hot-reload without Docker overhead. You still need Docker running for the database.

### 1. Start only the database

```bash
docker compose up db -d
```

### 2. Backend

```bash
cd server
python -m venv venv

# Windows
.\venv\Scripts\activate
# macOS/Linux
source venv/bin/activate

pip install -r requirements.txt
```

Update `server/.env` to point to localhost:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/client_onboarding
STORAGE_PATH=./uploads
JWT_SECRET=local-development-secret-key-123
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_API_KEY=sk-or-your-key-here
```

```bash
uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Frontend

```bash
cd client
npm install
npm run dev
```

Frontend runs at http://localhost:5173 and proxies API calls to http://localhost:8000.

---

## Environment Variables

### `server/.env`

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | `postgresql://postgres:postgres@db:5432/client_onboarding` | PostgreSQL connection string |
| `STORAGE_PATH` | ✅ | `/app/uploads` | Path where uploaded files are stored |
| `JWT_SECRET` | ✅ | `local-development-secret-key-123` | Secret key for signing JWT tokens — **change in production** |
| `OPENROUTER_BASE_URL` | ✅ | `https://openrouter.ai/api/v1` | Base URL for AI API (OpenAI-compatible) |
| `OPENROUTER_API_KEY` | ⚠️ | — | Required for AI features (document gen, transcript analysis) |

### `client/.env`

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_BASE_URL` | ✅ | `http://localhost:8000/api` | Backend API base URL used by the frontend |

---

## API Reference

The backend auto-generates interactive API documentation. Once the server is running:

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

### Key API Route Groups

| Prefix | Description |
|---|---|
| `/api/auth` | Register, login, token refresh |
| `/api/clients` | Client CRUD |
| `/api/projects` | Project management |
| `/api/call_types` | Call type definitions and parameters |
| `/api/call_types/analysis` | Transcript AI analysis per project |
| `/api/agents` | LangChain AI agent invocation |
| `/api/artifacts` | Generated document artifacts |
| `/api/document_templates` | Template management |
| `/api/system_prompts` | AI system prompt management |
| `/api/rbac` | Roles, permissions, user assignment |
| `/api/features` | Feature flag management |
| `/api/system` | System-wide settings |
| `/api/validation` | Validation pipeline config |
| `/api/impact-analysis` | AI impact analysis |

---

## Key Concepts

### Call Types & Parameters
Call types define categories of client calls (e.g. *Discovery Call*, *Sales Call*). Each call type has **AI Parameters** — criteria the AI uses when evaluating a transcript. When a transcript is uploaded to a project, the AI identifies its call type and generates a coaching report scoring each parameter.

### Onboarding Wizard
Projects follow a multi-step wizard:
1. **Client Details** — associate the project with a client
2. **Project Details** — name, description, metadata
3. **Data Upload** — upload transcripts, documents, notes
4. **Transcript Analysis** — AI analyses uploaded transcripts
5. **Document Generation** — AI generates onboarding documents from templates
6. **AI Validation** — validate generated output against business rules

### RBAC
Roles are fully custom — admins define roles, assign permissions per feature area, then assign users to roles. Feature flags can gate entire sections of the UI per environment.

---

## Observability

The stack ships with a pre-configured observability pipeline:

- **Promtail** collects structured logs from the FastAPI server (`server/logs/`)
- **Loki** stores and indexes the logs
- **Grafana** visualises them at http://localhost:3000 with a pre-provisioned AI observability dashboard

No setup needed — it starts automatically with `docker compose up`.

---

## Troubleshooting

### Frontend shows `ERR_MODULE_NOT_FOUND` for `@tailwindcss/vite`
The client `node_modules` are missing. The Docker setup handles this automatically via the startup command. If running locally:
```bash
cd client && npm install
```

### API calls return 401 Unauthorized
Your JWT token has expired or is missing. Log out and log back in via the UI.

### Database tables are missing
The schema is applied automatically from `database/database_schema.sql` on first container start. If you wiped volumes, restart with:
```bash
docker compose down -v && docker compose up --build
```

### AI features not working (document generation, transcript analysis)
Add your `OPENROUTER_API_KEY` to `server/.env` and restart the server container:
```bash
docker compose restart server
```

### Port already in use
Stop any locally running services on ports `5173`, `8000`, `5432`, `5050`, or `3000`, then retry.

### Containers keep restarting
Check logs for the failing service:
```bash
docker compose logs server
docker compose logs client
docker compose logs db
```

---

## Contributing

1. Create a feature branch from `main`: `git checkout -b feature/your-feature`
2. Make your changes
3. Test with `docker compose up --build`
4. Open a pull request with a clear description of what changed and why

---

*Built with FastAPI, React, and LangChain. Powered by OpenRouter AI.*
