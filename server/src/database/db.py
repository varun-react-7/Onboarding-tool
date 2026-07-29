import os
import asyncio
import logging
from typing import Dict, Any, List, Optional
from dotenv import load_dotenv
import asyncpg
from pathlib import Path

# Load env variables from .env file
load_dotenv()

# Database configuration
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

# Storage configuration
# Always read STORAGE_PATH at call-time via _storage_root() so that
# environment overrides applied after module import (e.g. Docker compose
# env vars) are always honoured.
_STORAGE_PATH_DEFAULT = "./uploads"

def _storage_root() -> Path:
    """Return the configured storage root as an absolute Path."""
    return Path(os.getenv("STORAGE_PATH", _STORAGE_PATH_DEFAULT)).resolve()


def get_max_upload_bytes() -> int:
    """
    Return the maximum allowed upload size in bytes.

    Reads MAX_UPLOAD_SIZE_MB from the environment (default: 10 MB).
    Set MAX_UPLOAD_SIZE_MB in server/.env to change the limit everywhere
    without touching any route or service code.
    """
    try:
        mb = float(os.getenv("MAX_UPLOAD_SIZE_MB", "10"))
    except ValueError:
        mb = 10.0
    return int(mb * 1024 * 1024)

# Ensure the root directory exists at startup
Path(os.getenv("STORAGE_PATH", _STORAGE_PATH_DEFAULT)).mkdir(parents=True, exist_ok=True)

# Initialize logger
logger = logging.getLogger("onboarding_db")

# Connection pool
_pool: Optional[asyncpg.Pool] = None


def resolve_storage_path(stored_path: str) -> Path:
    """
    Convert any storage_path value from the database into an absolute Path.

    The DB stores paths in one of three formats:
      • Relative (current): "artifacts/ClientName/ProjectName/BRD/BRD_20260523.txt"
      • Absolute Unix (legacy): "/app/uploads/artifacts/ClientName/..."
      • Absolute Windows (legacy cross-platform): "C:\\Users\\...\\uploads\\artifacts\\..."

    In all cases we want to resolve to:
      <STORAGE_PATH>/artifacts/ClientName/...

    Strategy:
      1. If the stored path is a relative path (no drive letter, no leading /),
         join directly with STORAGE_ROOT.
      2. If the stored path is absolute on the current platform AND under
         STORAGE_ROOT, use it as-is.
      3. If the stored path is absolute but NOT under STORAGE_ROOT (legacy),
         extract the relative suffix and join with STORAGE_ROOT.
      4. If the stored path contains Windows-style separators (backslashes),
         normalize to forward slashes before processing.
    """
    root = _storage_root()
    
    # Normalize Windows paths to forward slashes for cross-platform compatibility
    normalized_path = stored_path.replace("\\", "/") if stored_path else ""
    p = Path(normalized_path)
    
    # Check if path is absolute on current platform
    if p.is_absolute():
        try:
            # Case 1: absolute path already under STORAGE_ROOT — use it directly
            p.relative_to(root)
            return p
        except ValueError:
            # Case 2: absolute path from a different root (legacy) — re-anchor
            # Strip the leading "/" (or drive letter if Windows path was converted)
            relative_part = Path(*p.parts[1:]) if p.parts else Path(".")
            return root / relative_part
    else:
        # Case 3: relative path — join with STORAGE_ROOT
        return root / p


async def get_pool():
    global _pool
    if _pool is None:
        retries = 5
        while retries > 0:
            try:
                _pool = await asyncpg.create_pool(DATABASE_URL)
                break
            except Exception as e:
                logger.warning(f"Database not ready, retrying... ({retries} left)")
                await asyncio.sleep(2)
                retries -= 1
        if _pool is None:
            raise Exception("Could not connect to database after multiple retries")
    return _pool

# Column allowlists — insert_record and callers only accept these columns.
# Any column name not in this set raises ValueError before touching the DB.
_ALLOWED_COLUMNS: Dict[str, frozenset] = {
    "clients": frozenset({
        "name", "email", "phone", "address", "company_website",
        "industry", "company_size", "country",
    }),
    "projects": frozenset({
        "client_id", "name", "description", "pricing_model_id",
        "start_date", "end_date",
    }),
    "documents": frozenset({
        "client_id", "project_id", "name", "file_type",
        "storage_path", "category", "call_type_id",
    }),
    "generated_artifacts": frozenset({
        "client_id", "project_id", "agent_id", "user_id", "model",
        "artifact_type", "content", "storage_path", "status",
        "tokens_used", "prompt_tokens", "completion_tokens", "total_tokens",
        "trace_id", "is_regeneration",
    }),
    "ai_agents": frozenset({
        "name", "model", "api_key",
        "input_token_cost_per_million", "output_token_cost_per_million",
    }),
    "document_templates": frozenset({
        "name", "description", "prompt", "agent_id",
    }),
    "roles": frozenset({"name", "description"}),
    "manual_notes": frozenset({"project_id", "client_id", "note_text"}),
    "contracts": frozenset({
        "project_id", "client_id", "pricing_model_id", "created_by",
        "contract_reference", "status",
        "contract_config", "pricing_snapshot", "client_snapshot", "company_snapshot",
        "ai_model_used", "prompt_tokens", "completion_tokens", "file_path",
    }),
    "contract_clauses": frozenset({
        "category", "title", "body", "is_required", "display_order", "created_by",
    }),
    "pricing_models": frozenset({
        "name", "model_type", "currency",
        "total_amount", "payment_schedule",
        "hourly_rate", "monthly_retainer", "overage_rate",
        "tax_label", "tax_rate", "late_payment_penalty_percent",
        "is_default", "created_by",
    }),
    "users": frozenset({
        "email", "password_hash",
    }),
    "validation_configs": frozenset({
        "name", "prompt", "agent_id", "is_active",
    }),
}

# Tables whose column names come from controlled internal code only
# (never from user input) — skip allowlist check for these.
_INTERNAL_ONLY_TABLES: frozenset = frozenset({
    "transcript_analysis",
    "validation_results",
    "regeneration_impact_analysis",
})


def _validate_columns(table: str, columns: List[str]) -> None:
    """
    Raises ValueError if any column name is not in the allowlist for the
    given table. This prevents SQL injection via dict-key column interpolation.
    Skip check for internal-only tables whose callers are all trusted code.
    """
    if table in _INTERNAL_ONLY_TABLES:
        return
    allowed = _ALLOWED_COLUMNS.get(table)
    if allowed is None:
        raise ValueError(
            f"insert_record: table '{table}' has no column allowlist defined. "
            "Add it to _ALLOWED_COLUMNS in db.py before inserting."
        )
    bad = [c for c in columns if c not in allowed]
    if bad:
        raise ValueError(
            f"insert_record: rejected column(s) {bad} for table '{table}'. "
            "Column names must be in the _ALLOWED_COLUMNS allowlist."
        )


async def insert_record(table: str, data: Dict[str, Any]) -> Dict[str, Any]:
    columns = list(data.keys())
    _validate_columns(table, columns)

    # Quote every identifier with asyncpg so reserved words and
    # any remaining characters are always safe.
    pool = await get_pool()
    quoted_cols = ", ".join(f'"{c}"' for c in columns)
    placeholders = ", ".join(f"${i+1}" for i in range(len(columns)))
    query = f'INSERT INTO {table} ({quoted_cols}) VALUES ({placeholders}) RETURNING *'

    async with pool.acquire() as conn:
        row = await conn.fetchrow(query, *data.values())
        return dict(row) if row else {}

async def get_records(table: str) -> List[Dict[str, Any]]:
    pool = await get_pool()
    query = f"SELECT * FROM {table}"
    
    async with pool.acquire() as conn:
        rows = await conn.fetch(query)
        result = [dict(row) for row in rows]
        if table == "ai_agents":
            from src.utils.security import decrypt_api_key
            for r in result:
                if "api_key" in r:
                    r["api_key"] = decrypt_api_key(r["api_key"])
        return result

async def get_record_by_id(table: str, record_id: str) -> Optional[Dict[str, Any]]:
    pool = await get_pool()
    query = f"SELECT * FROM {table} WHERE id = $1"
    
    async with pool.acquire() as conn:
        row = await conn.fetchrow(query, record_id)
        if row:
            res = dict(row)
            if table == "ai_agents" and "api_key" in res:
                from src.utils.security import decrypt_api_key
                res["api_key"] = decrypt_api_key(res["api_key"])
            return res
        return None

async def delete_record(table: str, record_id: str):
    pool = await get_pool()
    query = f"DELETE FROM {table} WHERE id = $1"
    
    async with pool.acquire() as conn:
        await conn.execute(query, record_id)

async def query_one(query: str, *args):
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(query, *args)
        return dict(row) if row else None

async def execute(query: str, *args):
    pool = await get_pool()
    async with pool.acquire() as conn:
        return await conn.execute(query, *args)

def _sanitize_filename(filename: str) -> str:
    """
    Sanitize an untrusted filename to prevent path traversal attacks.

    Steps:
      1. Extract only the final component (strips any leading path separators,
         '../', '..\\', absolute prefixes like '/etc/' or 'C:\\Windows\\').
      2. Replace any remaining path-separator characters just in case.
      3. Prefix with a UUID4 so that two uploads with the same original filename
         never collide and an attacker cannot predict the final storage name.

    Examples:
      '../../server/src/main.py'  →  '<uuid>_main.py'
      '../../../etc/passwd'       →  '<uuid>_passwd'
      'report.pdf'                →  '<uuid>_report.pdf'
    """
    import uuid as _uuid

    # Use pathlib to extract the final name component only — this strips all
    # directory traversal regardless of slash style (/, \\, mixed).
    safe_name = Path(filename.replace("\\", "/")).name

    # Belt-and-suspenders: remove any remaining separator characters.
    safe_name = safe_name.replace("/", "").replace("\\", "")

    # Fall back to a generic name if the result is empty (e.g. filename was "/").
    if not safe_name:
        safe_name = "upload"

    # Prefix with UUID to prevent collisions and predictable filenames.
    return f"{_uuid.uuid4().hex}_{safe_name}"


async def upload_to_storage(
    bucket: str,
    path: str,
    file_content: bytes,
    content_type: str = "text/plain",
    client_id: str = None,
    client_name: str = None,
    project_id: str = None,
    project_name: str = None,
) -> Dict[str, Any]:
    """
    Upload a file to local storage organised by bucket → client → project.

    Returns {"path": "<absolute_path>", "status": "success"}.
    The caller in save_artifact.py converts this absolute path to a relative
    path (relative to STORAGE_PATH) before storing it in the database.

    Security: the ``path`` parameter comes directly from ``file.filename`` which
    is user-controlled. It is sanitized via ``_sanitize_filename()`` before being
    used in any filesystem operation, preventing path-traversal attacks such as
    ``../../server/src/main.py`` or ``../../../etc/passwd``.
    """
    root      = _storage_root()
    base_path = root / bucket

    if client_id and str(client_id).strip():
        client_folder = client_name if client_name else str(client_id)
        base_path = base_path / client_folder

        if project_id and str(project_id).strip():
            project_folder = project_name if project_name else str(project_id)
            base_path = base_path / project_folder

    # ── PATH-TRAVERSAL FIX ───────────────────────────────────────────────────
    # Previously: full_path = base_path / path
    # A filename like '../../server/src/main.py' would escape the storage root
    # and overwrite arbitrary files depending on the Docker volume mount.
    #
    # Fix: sanitize the filename down to its final component only, then prefix
    # with a UUID. Verify the resolved path is still under STORAGE_PATH before
    # writing — this is the definitive guard against any edge-case bypass.
    # ────────────────────────────────────────────────────────────────────────
    safe_name = _sanitize_filename(path)
    full_path = (base_path / safe_name).resolve()

    # Absolute guarantee: resolved path must be inside the storage root.
    try:
        full_path.relative_to(root)
    except ValueError:
        raise ValueError(
            f"upload_to_storage: resolved path '{full_path}' escapes "
            f"STORAGE_PATH '{root}'. Upload rejected."
        )

    full_path.parent.mkdir(parents=True, exist_ok=True)

    with open(full_path, "wb") as f:
        f.write(file_content)

    logger.info(f"upload_to_storage: saved {len(file_content)} bytes → {full_path} (original filename: {path!r})")
    return {"path": str(full_path), "status": "success"}


async def download_from_storage(
    bucket: str,
    path: str,
    client_id: str = None,
    client_name: str = None,
    project_id: str = None,
    project_name: str = None,
) -> Optional[bytes]:
    """Downloads a file from local storage."""
    root      = _storage_root()
    base_path = root / bucket

    if client_id and str(client_id).strip():
        client_folder = client_name if client_name else str(client_id)
        base_path = base_path / client_folder

        if project_id and str(project_id).strip():
            project_folder = project_name if project_name else str(project_id)
            base_path = base_path / project_folder

    full_path = base_path / path

    if full_path.exists():
        with open(full_path, "rb") as f:
            return f.read()
    return None


async def read_text_file(path: str) -> Optional[str]:
    """
    Read a text file whose path was loaded from the database.

    Uses resolve_storage_path() to correctly handle both relative paths
    (current format) and legacy absolute paths stored before the path
    normalisation fix was applied.
    """
    try:
        full_path = resolve_storage_path(path)
        logger.debug(f"read_text_file: '{path}' → '{full_path}'")

        if full_path.exists():
            with open(full_path, "r", encoding="utf-8") as f:
                return f.read()
        else:
            logger.error(f"read_text_file: file not found at resolved path '{full_path}'")
    except Exception as e:
        logger.error(f"read_text_file error for path '{path}': {e}")
    return None


async def delete_physical_storage(
    client_id: Optional[str] = None,
    project_id: Optional[str] = None,
) -> None:
    """
    Physically delete all storage files associated with a client or project.
    Recursively removes matching folders inside 'documents' and 'artifacts' buckets.
    """
    import shutil

    pool = await get_pool()
    client_folders: set = set()
    project_folders: set = set()

    if client_id:
        client_folders.add(str(client_id))
    if project_id:
        project_folders.add(str(project_id))

    try:
        async with pool.acquire() as conn:
            if client_id:
                c_row = await conn.fetchrow(
                    "SELECT name FROM clients WHERE id = $1::uuid", client_id
                )
                if c_row and c_row["name"]:
                    client_folders.add(c_row["name"].replace(" ", "_"))

            if project_id:
                p_row = await conn.fetchrow(
                    """
                    SELECT p.name AS p_name, c.name AS c_name, c.id AS c_id
                    FROM projects p
                    JOIN clients c ON p.client_id = c.id
                    WHERE p.id = $1::uuid
                    """,
                    project_id,
                )
                if p_row:
                    project_folders.add(p_row["p_name"].replace(" ", "_"))
                    project_folders.add(str(project_id))
                    client_folders.add(p_row["c_name"].replace(" ", "_"))
                    client_folders.add(str(p_row["c_id"]))
            elif client_id:
                p_rows = await conn.fetch(
                    "SELECT id, name FROM projects WHERE client_id = $1::uuid", client_id
                )
                for pr in p_rows:
                    project_folders.add(str(pr["id"]))
                    project_folders.add(pr["name"].replace(" ", "_"))
    except Exception as e:
        logger.warning(f"delete_physical_storage: failed to query names: {e}")

    root = _storage_root()

    for bucket in ("documents", "artifacts"):
        bucket_dir = root / bucket
        if not bucket_dir.exists():
            continue

        for client_fol in client_folders:
            client_dir = bucket_dir / client_fol
            if not client_dir.exists():
                continue

            if project_id:
                for proj_fol in project_folders:
                    proj_dir = client_dir / proj_fol
                    if proj_dir.exists() and proj_dir.is_dir():
                        try:
                            shutil.rmtree(proj_dir)
                            logger.info(f"[CLEANUP] Deleted project storage: {proj_dir}")
                        except Exception as err:
                            logger.error(f"[CLEANUP] Failed to delete {proj_dir}: {err}")
            else:
                try:
                    shutil.rmtree(client_dir)
                    logger.info(f"[CLEANUP] Deleted client storage: {client_dir}")
                except Exception as err:
                    logger.error(f"[CLEANUP] Failed to delete {client_dir}: {err}")


async def init_jobs_table():
    """
    Ensures that the background queue jobs table, its optimal indices, and
    the pgvector extension/embedding columns exist in the database.
    Runs automatically on startup to maintain a self-healing infrastructure schema.

    retry_after: controls exponential backoff — jobs are only re-claimed once
                 NOW() >= retry_after, so failed retries don't immediately re-enter
                 the queue.
    started_at:  set when the handler actually begins executing (not at claim time),
                 enabling queue-wait vs handler-latency to be measured separately.
    """
    logger.info("Initializing jobs table and pgvector database self-healing checks...")
    
    pool = await get_pool()
    async with pool.acquire() as conn:
        # Create table
        create_query = """
        CREATE TABLE IF NOT EXISTS public.jobs (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            task_type TEXT NOT NULL,
            payload JSONB NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            result JSONB,
            error TEXT,
            attempts INTEGER DEFAULT 0,
            max_attempts INTEGER DEFAULT 3,
            locked_at TIMESTAMP WITH TIME ZONE,
            started_at TIMESTAMP WITH TIME ZONE,
            completed_at TIMESTAMP WITH TIME ZONE,
            retry_after TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        """
        
        try:
            await conn.execute(create_query)
            logger.info("Jobs table created or already exists.")
        except Exception as e:
            logger.debug(f"Jobs table creation (may already exist): {e}")
        
        # Migration: Add missing retry_after column if it doesn't exist
        try:
            await conn.execute("""
                ALTER TABLE public.jobs
                ADD COLUMN IF NOT EXISTS retry_after TIMESTAMP WITH TIME ZONE DEFAULT NOW();
            """)
            logger.info("Migrated: Added retry_after column to jobs table.")
        except Exception as e:
            logger.debug(f"Migration: retry_after column (may already exist): {e}")
        
        # Create indices
        indices_query = """
        CREATE INDEX IF NOT EXISTS idx_jobs_status_created
            ON public.jobs (status, created_at)
            WHERE status = 'pending';

        CREATE INDEX IF NOT EXISTS idx_jobs_pending_retry
            ON public.jobs (retry_after)
            WHERE status = 'pending';
        """
        
        try:
            await conn.execute(indices_query)
            logger.info("Jobs table indices created or already exist.")
        except Exception as e:
            logger.debug(f"Jobs indices creation (may already exist): {e}")
        
        # Self-healing pgvector extension & column checks
        try:
            logger.info("Running self-healing checks for pgvector extension...")
            await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
            logger.info("Running self-healing checks for document_nodes.embedding column...")
            await conn.execute("ALTER TABLE public.document_nodes ADD COLUMN IF NOT EXISTS embedding vector(1536);")
            logger.info("Database self-healing: 'jobs' table and pgvector schema initialized successfully.")
        except Exception as e:
            logger.error(f"Failed to run self-healing initialization for database schema: {e}")
    
    logger.info("Jobs table initialization complete.")
