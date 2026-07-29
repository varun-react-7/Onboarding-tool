import json
import os
import logging
from typing import List, Dict, Any, Optional
from fastapi import HTTPException, UploadFile
from pathlib import Path
from src.database.db import get_pool, insert_record

logger = logging.getLogger("contracts_config_service")

# Assets (logo, signature) are stored exclusively in the persistent Docker volume.
# STORAGE_PATH is set to /app/uploads in docker-compose, backed by the named volume `uploads_data`.
# Files in this volume survive container rebuilds and are never served from the source tree.
_STORAGE_ROOT = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
ASSETS_PATH = _STORAGE_ROOT / "contracts"
ASSETS_PATH.mkdir(parents=True, exist_ok=True)


# ── Company Config ────────────────────────────────────────────────────────────

CONFIG_KEYS = [
    "contract_company_name",
    "contract_company_email",
    "contract_company_phone",
    "contract_company_address",
    "contract_company_website",
    "contract_ceo_name",
    "active_contract_agent_id",
]

MAX_IMAGE_BYTES = 2 * 1024 * 1024
ALLOWED_IMAGE_CONTENT_TYPES = {"image/png", "image/jpeg", "image/jpg"}


async def _read_upload_image(file: UploadFile):
    from PIL import Image, UnidentifiedImageError
    import io

    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Only PNG and JPG images are supported.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be under 2MB.")

    try:
        img = Image.open(io.BytesIO(content))
        img.verify()
        img = Image.open(io.BytesIO(content))
        return img.convert("RGBA")
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid PNG or JPG image.")
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Image upload processing failed: %s", exc, exc_info=True)
        raise HTTPException(status_code=400, detail="Could not process uploaded image.")


async def get_company_config() -> Dict[str, str]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT key, value FROM system_settings WHERE key = ANY($1::text[])",
            CONFIG_KEYS
        )
    return {r["key"]: r["value"] for r in rows}


async def update_company_config(updates: Dict[str, str]) -> Dict[str, str]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        for key, value in updates.items():
            if key not in CONFIG_KEYS:
                continue
            await conn.execute(
                "UPDATE system_settings SET value = $1, updated_at = NOW() WHERE key = $2",
                value, key
            )
    return await get_company_config()


# ── Logo & Signature Uploads ──────────────────────────────────────────────────

async def save_company_logo(file: UploadFile) -> str:
    ASSETS_PATH.mkdir(parents=True, exist_ok=True)
    img = await _read_upload_image(file)
    img.thumbnail((400, 200))
    logo_path = ASSETS_PATH / "company_logo.png"
    img.save(str(logo_path), "PNG")
    return str(logo_path)


async def save_ceo_signature(file: UploadFile) -> str:
    ASSETS_PATH.mkdir(parents=True, exist_ok=True)
    img = await _read_upload_image(file)
    img.thumbnail((400, 150))
    sig_path = ASSETS_PATH / "ceo_signature.png"
    img.save(str(sig_path), "PNG")
    return str(sig_path)


async def generate_ceo_signature_from_name(ceo_name: str) -> str:
    """Auto-generate handwriting signature image and return base64."""
    from src.utils.signature_generator import generate_signature_from_name
    import base64
    sig_path = generate_signature_from_name(ceo_name)
    with open(sig_path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode()
    return b64


async def get_signature_preview() -> Optional[str]:
    """Return current CEO signature as base64, or None if not generated yet."""
    import base64
    sig_path = ASSETS_PATH / "ceo_signature.png"
    if not sig_path.exists():
        return None
    with open(sig_path, "rb") as f:
        return base64.b64encode(f.read()).decode()


async def get_logo_preview() -> Optional[str]:
    """Return current company logo as base64, or None if not uploaded yet."""
    import base64
    logo_path = ASSETS_PATH / "company_logo.png"
    if not logo_path.exists():
        return None
    with open(logo_path, "rb") as f:
        return base64.b64encode(f.read()).decode()


# ── Letterhead ────────────────────────────────────────────────────────────────

LETTERHEAD_DIR = _STORAGE_ROOT / "letterheads"
_LETTERHEAD_META = ASSETS_PATH / "letterhead_meta.json"


def _load_letterhead_meta() -> Optional[dict]:
    if _LETTERHEAD_META.exists():
        try:
            import json as _json
            return _json.loads(_LETTERHEAD_META.read_text())
        except Exception:
            pass
    return None


def _save_letterhead_meta(meta: Optional[dict]) -> None:
    import json as _json
    ASSETS_PATH.mkdir(parents=True, exist_ok=True)
    if meta is None:
        _LETTERHEAD_META.unlink(missing_ok=True)
    else:
        _LETTERHEAD_META.write_text(_json.dumps(meta))


async def save_global_letterhead(file_bytes: bytes, original_filename: str) -> dict:
    """Persist the company-wide letterhead and return its metadata."""
    import shutil
    LETTERHEAD_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any previous global letterhead files
    for old in LETTERHEAD_DIR.glob("global_letterhead.*"):
        old.unlink(missing_ok=True)
    for old in LETTERHEAD_DIR.glob("global_letterhead_bg.*"):
        old.unlink(missing_ok=True)

    ext = Path(original_filename).suffix.lower()
    dest = LETTERHEAD_DIR / f"global_letterhead{ext}"
    dest.write_bytes(file_bytes)

    meta = {"filename": original_filename, "size_bytes": len(file_bytes), "path": str(dest)}
    _save_letterhead_meta(meta)
    logger.info(f"Global letterhead saved: {dest}")
    return meta


def get_global_letterhead_path() -> Optional[Path]:
    """Return the saved global letterhead path, or None if not configured."""
    meta = _load_letterhead_meta()
    if not meta:
        return None
    p = Path(meta["path"])
    return p if p.exists() else None


def get_global_letterhead_status() -> Optional[dict]:
    """Return metadata dict for the currently saved letterhead, or None."""
    meta = _load_letterhead_meta()
    if not meta:
        return None
    if not Path(meta["path"]).exists():
        _save_letterhead_meta(None)  # stale — clean up
        return None
    return {"filename": meta["filename"], "size_bytes": meta["size_bytes"]}


def delete_global_letterhead() -> None:
    """Remove the global letterhead file and its cached PNG."""
    meta = _load_letterhead_meta()
    if meta:
        for old in LETTERHEAD_DIR.glob("global_letterhead.*"):
            old.unlink(missing_ok=True)
        for old in LETTERHEAD_DIR.glob("global_letterhead_bg.*"):
            old.unlink(missing_ok=True)
    _save_letterhead_meta(None)


# ── Contract Clauses ──────────────────────────────────────────────────────────

async def list_clauses(category: Optional[str] = None, is_required: Optional[bool] = None) -> List[Dict]:
    pool = await get_pool()
    conditions = ["is_active = true"]
    params: list = []
    if category:
        params.append(category)
        conditions.append(f"category = ${len(params)}")
    if is_required is not None:
        params.append(is_required)
        conditions.append(f"is_required = ${len(params)}")
    where = " AND ".join(conditions)
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"SELECT * FROM contract_clauses WHERE {where} ORDER BY display_order ASC, created_at ASC",
            *params
        )
    return [dict(r) for r in rows]


async def create_clause(data: Dict[str, Any], user_id: str) -> Dict:
    return await insert_record("contract_clauses", {
        "category":      data["category"],
        "title":         data["title"],
        "body":          data["body"],
        "is_required":   data.get("is_required", False),
        "display_order": data.get("display_order", 0),
        "created_by":    user_id,
    })


async def update_clause(clause_id: str, data: Dict[str, Any]) -> Dict:
    pool = await get_pool()
    fields = {k: v for k, v in data.items() if v is not None}
    if not fields:
        raise HTTPException(status_code=400, detail="No fields to update")
    set_clause = ", ".join(f"{k} = ${i+2}" for i, k in enumerate(fields))
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            f"UPDATE contract_clauses SET {set_clause}, updated_at = NOW() WHERE id = $1 RETURNING *",
            clause_id, *list(fields.values())
        )
    if not row:
        raise HTTPException(status_code=404, detail="Clause not found")
    return dict(row)


async def delete_clause(clause_id: str) -> Dict:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE contract_clauses SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING id",
            clause_id
        )
    if not row:
        raise HTTPException(status_code=404, detail="Clause not found")
    return {"status": "deleted", "id": clause_id}


# ── Pricing Models ────────────────────────────────────────────────────────────

async def list_pricing_models() -> List[Dict]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM pricing_models WHERE is_active = true ORDER BY is_default DESC, created_at DESC"
        )
    return [dict(r) for r in rows]


async def create_pricing_model(data: Dict[str, Any], user_id: str) -> Dict:
    import json as _json
    return await insert_record("pricing_models", {
        "name":                         data["name"],
        "model_type":                   data["model_type"],
        "currency":                     data.get("currency", "INR"),
        "total_amount":                 data.get("total_amount"),
        "payment_schedule":             _json.dumps(data.get("payment_schedule", [])),
        "hourly_rate":                  data.get("hourly_rate"),
        "monthly_retainer":             data.get("monthly_retainer"),
        "overage_rate":                 data.get("overage_rate"),
        "tax_label":                    data.get("tax_label", "GST"),
        "tax_rate":                     data.get("tax_rate", 18.0),
        "late_payment_penalty_percent": data.get("late_payment_penalty_percent", 2.0),
        "is_default":                   data.get("is_default", False),
        "created_by":                   user_id,
    })


async def update_pricing_model(model_id: str, data: Dict[str, Any]) -> Dict:
    pool = await get_pool()
    fields = {k: v for k, v in data.items() if v is not None}
    if not fields:
        raise HTTPException(status_code=400, detail="No fields to update")
    set_clause = ", ".join(f"{k} = ${i+2}" for i, k in enumerate(fields))
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            f"UPDATE pricing_models SET {set_clause}, updated_at = NOW() WHERE id = $1 RETURNING *",
            model_id, *list(fields.values())
        )
    if not row:
        raise HTTPException(status_code=404, detail="Pricing model not found")
    return dict(row)


async def set_default_pricing_model(model_id: str) -> Dict:
    pool = await get_pool()
    async with pool.acquire() as conn:
        await conn.execute("UPDATE pricing_models SET is_default = false, updated_at = NOW()")
        row = await conn.fetchrow(
            "UPDATE pricing_models SET is_default = true, updated_at = NOW() WHERE id = $1 RETURNING *",
            model_id
        )
    if not row:
        raise HTTPException(status_code=404, detail="Pricing model not found")
    return dict(row)


async def delete_pricing_model(model_id: str) -> Dict:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE pricing_models SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING id",
            model_id
        )
    if not row:
        raise HTTPException(status_code=404, detail="Pricing model not found")
    return {"status": "deleted", "id": model_id}
