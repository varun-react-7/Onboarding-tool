# Syntrix - Docker Setup

This project has been migrated from Supabase to a fully local Docker-based setup with PostgreSQL and local file storage.

## Components
- **Frontend**: React (Vite) running on port `5173`
- **Backend**: FastAPI running on port `8000`
- **Database**: PostgreSQL 15 running on port `5432`
- **Management**: pgAdmin 4 running on port `5050`
- **Storage**: Local filesystem volumes for uploads and generated documents.

## Prerequisites
- [Docker](https://www.docker.com/products/docker-desktop) and Docker Compose installed.

## Getting Started

1.  **Start the services**:
    ```bash
    docker-compose up --build
    ```

2.  **Access the applications**:
    - **Frontend**: [http://localhost:5173](http://localhost:5173)
    - **Backend API**: [http://localhost:8000](http://localhost:8000)
    - **pgAdmin**: [http://localhost:5050](http://localhost:5050)
        - Email: `admin@admin.com`
        - Password: `admin`

3.  **Database Connection in pgAdmin**:
    - Host name/address: `db`
    - Port: `5432`
    - Maintenance database: `client_onboarding`
    - Username: `postgres`
    - Password: `postgres`

## Migration Details
- **Auth**: Now uses local JWT authentication. You can sign up/login via the UI.
- **Database**: All Supabase specific dependencies have been removed. Schema is applied automatically on first run.
- **Storage**: Files are stored in the `uploads_data` Docker volume, mapped to `/app/uploads` in the server container.

## 🧪 Testing & CI/CD Pipelines

### Running Tests Locally
To maintain type-safety and ensure business rules are followed, the following testing commands can be run:

#### Backend Unit Tests (`pytest`)
The backend tests run in complete isolation with mocked databases. To run:
```bash
cd server
# Activate environment (Windows)
.\.venv\Scripts\activate
# Activate environment (macOS/Linux)
source .venv/bin/activate

# Install dev dependencies
pip install -r requirements-dev.txt

# Run pytest
pytest -v
```

#### Frontend Type Checking & Compilation
To verify the React client compiles correctly:
```bash
cd client
# Run TypeScript compilation check
npx tsc --noEmit

# Run Vite production build check
npm run build
```

### 🚀 CI/CD Automation (GitHub Actions)
The repository contains automated pipelines configured under `.github/workflows/`:

1. **Continuous Integration (`ci.yml`)**:
   - Triggered on push or pull request to the `main` branch.
   - **Frontend Job**: Verifies typescript compilation and bundles the Vite app.
   - **Backend Job**: Sets up python, installs dependencies, and runs `pytest` unit tests.
   - **Docker Job**: Verifies backend and frontend Dockerfiles by performing cached dry-run builds, and validates `docker-compose` configs.

2. **Continuous Delivery (`cd.yml`)**:
   - Triggered on push to the `main` branch.
   - **Publish Job**: Compiles, tags, and publishes frontend/backend Docker images to **GitHub Container Registry (GHCR)** using built-in `GITHUB_TOKEN` security credentials.
   - **Deploy Job (SSH Scaffolding)**: Provides clean staging/production deployment automation blueprints to dynamically pull and restart the updated containers via SSH.

