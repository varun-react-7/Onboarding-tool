import os
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from src.api.clients.routes import router as clients_router
from src.api.auth.routes import router as auth_router
from src.api.agents.routes import router as agents_router
from src.api.artifacts.routes import router as artifacts_router
from src.api.document_templates.routes import router as document_templates_router
from src.api.rbac.routes import router as rbac_router
from src.api.validation.routes import router as validation_router
from src.api.projects.routes import router as projects_router
from src.api.features.routes import router as features_router
from src.api.system.routes import router as system_router
from src.api.system_prompts.routes import router as system_prompts_router
from src.api.call_types.routes import router as call_types_router
from src.api.impact_analysis.routes import router as impact_analysis_router
from src.api.contracts.router import router as contracts_router
from src.api.jobs.routes import router as jobs_router
from src.api.ws.job_status import router as ws_router


from src.database.db import get_pool
from src.middlewares.logging_middleware import LoggingMiddleware

app = FastAPI(title="Syntrix API")

# ── Global Auth Middleware ────────────────────────────────────────────────────
# Second line of defense: enforces a valid Bearer JWT on EVERY route except
# the whitelist below. Even if a developer adds a route without Depends(),
# this middleware will block unauthenticated requests with HTTP 401.
#
# Whitelist: only truly public endpoints that must work without a token.
WHITELIST_PATHS = {
    "/",                   # health check
    "/api/auth/login",     # login endpoint — this IS the auth entry point
    "/docs",               # OpenAPI docs
    "/openapi.json",       # OpenAPI schema
    "/redoc",              # ReDoc UI
}

@app.middleware("http")
async def global_auth_middleware(request: Request, call_next):
    # Allow OPTIONS preflight requests (CORS)
    if request.method == "OPTIONS":
        return await call_next(request)

    # Allow whitelisted public paths
    path = request.url.path
    if path in WHITELIST_PATHS or path.startswith("/docs") or path.startswith("/redoc") or path.startswith("/api/ws/"):
        return await call_next(request)

    # All other requests MUST have a valid Bearer token
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return JSONResponse(
            status_code=401,
            content={"detail": "Authentication required. Please provide a valid Bearer token."}
        )

    # Validate the token (reuse the same JWT logic as AuthService)
    try:
        from jose import JWTError, jwt as jose_jwt
        import os
        token = auth_header.split(" ", 1)[1]
        jose_jwt.decode(token, os.getenv("JWT_SECRET"), algorithms=["HS256"])
    except Exception:
        return JSONResponse(
            status_code=401,
            content={"detail": "Invalid or expired token. Please log in again."}
        )

    return await call_next(request)
# ─────────────────────────────────────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    await get_pool()
    
    # Initialize background jobs database table
    from src.database.db import init_jobs_table
    await init_jobs_table()
    
    # Register all background handlers
    from src.utils.job_handlers import register_all_handlers
    register_all_handlers()
    
    # Start the background job worker
    from src.utils.job_queue import worker
    worker.start()
    
    # Ensure Docker volume directories exist for persistent asset storage
    import os
    from pathlib import Path
    storage_root = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
    (storage_root / "contracts").mkdir(parents=True, exist_ok=True)
    contracts_path = Path(os.environ.get("CONTRACTS_PATH", "/contracts"))
    contracts_path.mkdir(parents=True, exist_ok=True)

@app.on_event("shutdown")
async def shutdown():
    # Stop background worker loops
    from src.utils.job_queue import worker
    try:
        await worker.stop()
    except Exception as e:
        print(f"Error stopping worker during shutdown: {e}")
        
    from src.database.db import _pool
    if _pool:
        await _pool.close()


app.add_middleware(LoggingMiddleware)

# ── CORS ─────────────────────────────────────────────────────────────────────
# allow_origins=["*"] + allow_credentials=True is a browser security violation
# (browsers block credentialed requests to wildcard origins) and an attack
# vector (any site can make authenticated requests on behalf of a logged-in user).
#
# Instead: read an explicit list from ALLOWED_ORIGINS env var.
# Set it in server/.env or docker-compose.yml:
#   ALLOWED_ORIGINS=http://localhost:5173,https://yourdomain.com
#
# Falls back to localhost only when the var is missing (local dev safety net).
_raw_origins = os.getenv("ALLOWED_ORIGINS", "")
if not _raw_origins:
    import warnings
    warnings.warn(
        "ALLOWED_ORIGINS env var is not set. CORS will block all cross-origin requests. "
        "Set it in server/.env: ALLOWED_ORIGINS=http://localhost:5173"
    )
_ALLOWED_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With"],
)

app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])
app.include_router(rbac_router, prefix="/api/rbac", tags=["RBAC"])
app.include_router(clients_router, prefix="/api/clients", tags=["Clients"])
app.include_router(agents_router, prefix="/api/agents", tags=["Agents"])
app.include_router(artifacts_router, prefix="/api/artifacts", tags=["Artifacts"])
app.include_router(document_templates_router, prefix="/api/document_templates", tags=["Document Templates"])
app.include_router(validation_router, prefix="/api/validation", tags=["Validation"])
app.include_router(projects_router, prefix="/api/projects", tags=["projects"])
app.include_router(features_router, prefix="/api/features", tags=["Feature Flags"])
app.include_router(system_router, prefix="/api/system", tags=["System Settings"])
app.include_router(system_prompts_router, prefix="/api/system_prompts", tags=["System Prompts"])
app.include_router(call_types_router, prefix="/api/call_types", tags=["Call Types"])
app.include_router(impact_analysis_router, prefix="/api/impact-analysis", tags=["Impact Analysis"])
app.include_router(contracts_router, prefix="/api/contracts", tags=["Contracts"])
app.include_router(jobs_router, prefix="/api/jobs", tags=["Background Jobs"])
app.include_router(ws_router, prefix="/api/ws", tags=["WebSocket"])


@app.get("/")
def health_check():
    return {"status": "ok", "message": "Server is running"}
