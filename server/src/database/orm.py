import os
import logging
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import declarative_base, sessionmaker

logger = logging.getLogger("syntrix_orm")

def _resolve_db_url(url: str) -> str:
    if not url:
        return url
    import socket
    try:
        # Check if 'db' is a resolvable hostname (Docker container environment)
        socket.gethostbyname("db")
    except socket.gaierror:
        # Replace docker database hostname 'db' with 'localhost' if running on host
        if "@db:" in url:
            url = url.replace("@db:", "@localhost:", 1)
        elif "://db:" in url:
            url = url.replace("://db:", "://localhost:", 1)
    return url

DATABASE_URL = _resolve_db_url(os.getenv("DATABASE_URL"))
if not DATABASE_URL:
    raise ValueError("DATABASE_URL environment variable is not set")

# Force SQLAlchemy to use the asyncpg driver
if DATABASE_URL.startswith("postgresql://"):
    ASYNC_DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)
else:
    ASYNC_DATABASE_URL = DATABASE_URL

logger.info(f"Initializing SQLAlchemy AsyncEngine with DB host")

# 1. Create SQLAlchemy AsyncEngine
engine = create_async_engine(
    ASYNC_DATABASE_URL,
    echo=False,  # Set to True for debugging/logging SQL queries
    future=True,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20
)

# 2. Setup Async Session Local
AsyncSessionLocal = sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)

# 3. Create Declarative Base
Base = declarative_base()

# 4. FastAPI Dependency for Database Sessions
async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI dependency that provides an asynchronous database session.
    Automatically commits transactions on success or rolls back on exception,
    and ensures clean session cleanup.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception as e:
            await session.rollback()
            logger.error(f"ORM Transaction rollback due to exception: {e}")
            raise
