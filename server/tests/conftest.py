import os
import sys
from unittest.mock import AsyncMock, MagicMock

# Ensure the server directory is in the python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# 1. Set up environment variables before importing app
os.environ["DATABASE_URL"] = "postgresql://mock_user:mock_pass@localhost:5432/mock_db"
os.environ["JWT_SECRET"] = "test-secret-key-123-test-secret-key-123-test-secret"
os.environ["STORAGE_PATH"] = "./test_uploads"
os.environ["CONTRACTS_PATH"] = "./test_contracts"
os.environ["ALLOWED_ORIGINS"] = "http://localhost:5173,http://localhost:3000"

import pytest
from fastapi.testclient import TestClient

@pytest.fixture(autouse=True)
def mock_external_services(monkeypatch):
    """
    Globally mocks asyncpg database pool, jobs initialization, and background workers
    before FastAPI startup events are triggered. This allows running unit tests in
    complete isolation in any environment (including GitHub Actions runners).
    """
    # Mock pool and connection
    mock_pool = MagicMock()
    mock_conn = AsyncMock()
    
    # Make pool.acquire() context manager return our mock connection
    mock_conn_context = MagicMock()
    mock_conn_context.__aenter__ = AsyncMock(return_value=mock_conn)
    mock_conn_context.__aexit__ = AsyncMock(return_value=None)
    mock_pool.acquire.return_value = mock_conn_context
    
    # Stub connection methods
    mock_conn.execute = AsyncMock(return_value="CREATE TABLE")
    mock_conn.fetch = AsyncMock(return_value=[])
    
    async def mock_fetchrow(query, *args):
        # Return a mock user record when retrieving user data so dependency injection resolves
        if "users" in query:
            return {
                "id": args[0] if args else "mock-user-uuid",
                "email": "test@syntrix.com",
                "password_hash": "mock-password-hash"
            }
        return None
    mock_conn.fetchrow = AsyncMock(side_effect=mock_fetchrow)
    
    # Mock db.get_pool and db.init_jobs_table
    monkeypatch.setattr("src.database.db.get_pool", AsyncMock(return_value=mock_pool))
    monkeypatch.setattr("src.database.db.init_jobs_table", AsyncMock())
    
    # Mock background worker
    mock_worker = MagicMock()
    mock_worker.start = MagicMock()
    mock_worker.stop = AsyncMock()
    monkeypatch.setattr("src.utils.job_queue.worker", mock_worker)
    
    # Mock SQLAlchemy ORM dependency get_db
    from src.main import app
    from src.database.orm import get_db
    
    async def override_get_db():
        mock_session = AsyncMock()
        mock_result = MagicMock()
        mock_scalars = MagicMock()
        mock_scalars.all.return_value = []
        mock_scalars.first.return_value = None
        mock_result.scalars.return_value = mock_scalars
        
        mock_session.execute = AsyncMock(return_value=mock_result)
        yield mock_session
        
    app.dependency_overrides[get_db] = override_get_db
    
    return {
        "pool": mock_pool,
        "conn": mock_conn,
        "worker": mock_worker
    }

@pytest.fixture
def client():
    """Provides a synchronous FastAPI TestClient for simple routing tests."""
    from src.main import app
    with TestClient(app) as test_client:
        yield test_client
