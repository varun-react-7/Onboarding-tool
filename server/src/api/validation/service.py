import json
import logging
from typing import List, Dict, Any, Optional
from src.database.db import get_pool, get_records, insert_record
from fastapi import HTTPException

logger = logging.getLogger("validation_service")


class ValidationService:

    # ── Configs ───────────────────────────────────────────────────────────────

    @staticmethod
    async def get_validation_configs() -> List[Dict[str, Any]]:
        return await get_records("validation_configs")

    @staticmethod
    async def create_validation_config(data: Dict[str, Any]) -> Dict[str, Any]:
        pool = await get_pool()
        # If new config is being set active, deactivate all others first
        if data.get("is_active"):
            async with pool.acquire() as conn:
                await conn.execute("UPDATE validation_configs SET is_active = false")
        return await insert_record("validation_configs", data)

    @staticmethod
    async def update_validation_config(config_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        _VALIDATION_CONFIG_ALLOWED = frozenset({
            "name", "description", "rules", "is_active", "agent_id",
        })
        pool = await get_pool()
        if data.get("is_active"):
            async with pool.acquire() as conn:
                await conn.execute(
                    "UPDATE validation_configs SET is_active = false WHERE id != $1", config_id
                )

        bad = [k for k in data if k not in _VALIDATION_CONFIG_ALLOWED]
        if bad:
            raise HTTPException(status_code=400, detail=f"Invalid field(s): {bad}")

        sets = []
        vals = []
        for i, (k, v) in enumerate(data.items(), start=1):
            sets.append(f'"{k}" = ${i}')
            vals.append(v)
        sets.append(f"updated_at = NOW()")
        vals.append(config_id)
        query = f'UPDATE validation_configs SET {", ".join(sets)} WHERE id = ${len(vals)} RETURNING *'
        async with pool.acquire() as conn:
            row = await conn.fetchrow(query, *vals)
        if not row:
            raise HTTPException(status_code=404, detail="Validation config not found.")
        return dict(row)

    @staticmethod
    async def delete_validation_config(config_id: str) -> Dict[str, Any]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            await conn.execute("DELETE FROM validation_configs WHERE id = $1", config_id)
        return {"status": "deleted", "id": config_id}

    # ── Run audit ─────────────────────────────────────────────────────────────

    @staticmethod
    async def run_project_audit(project_id: str) -> Dict[str, Any]:
        from src.agents.validation.validation_pipeline import run_validation_audit

        pool = await get_pool()

        # Feature flag check
        async with pool.acquire() as conn:
            flag = await conn.fetchrow(
                "SELECT is_enabled FROM feature_flags WHERE key = 'ai_validation_audit'"
            )
        if flag and not flag["is_enabled"]:
            raise HTTPException(status_code=403, detail="AI Validation Audit feature is disabled.")

        # Concurrency and duplicate run guard are handled at the API/Job queue layer in ValidationController.run_project_audit.
        # This prevents duplicate enqueuing and allows immediate retries if a previous background run failed.

        results = await run_validation_audit(project_id)

        # Compute overall rating
        scores = [r["score"] for r in results if r.get("score") is not None]
        overall = round(sum(scores) / len(scores), 2) if scores else 0.0

        return {
            "status": "success",
            "project_id": project_id,
            "overall_rating": overall,
            "results": results,
        }

    # ── Results ───────────────────────────────────────────────────────────────

    @staticmethod
    async def get_project_results(project_id: str, latest_only: bool = False) -> Dict[str, Any]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            if latest_only:
                # Latest run: all rows sharing the most recent created_at timestamp
                latest_ts = await conn.fetchval(
                    """
                    SELECT created_at FROM validation_results
                    WHERE project_id = $1
                    ORDER BY created_at DESC LIMIT 1
                    """,
                    project_id
                )
                if not latest_ts:
                    return {"project_id": project_id, "runs": []}

                rows = await conn.fetch(
                    """
                    SELECT vr.*, ag.name AS agent_name
                    FROM validation_results vr
                    LEFT JOIN ai_agents ag ON vr.agent_id = ag.id
                    WHERE vr.project_id = $1
                      AND vr.created_at = $2
                    ORDER BY vr.artifact_type ASC
                    """,
                    project_id, latest_ts
                )
                run_results = []
                for r in rows:
                    d = dict(r)
                    if isinstance(d.get("report"), str):
                        try: d["report"] = json.loads(d["report"])
                        except: pass
                    run_results.append(d)

                scores = [r["score"] for r in run_results if r.get("score") is not None]
                overall = round(sum(scores) / len(scores), 2) if scores else 0.0
                return {
                    "project_id": project_id,
                    "runs": [{"run_at": str(latest_ts), "overall_rating": overall, "artifacts": run_results}],
                }
            else:
                # All runs grouped by created_at
                run_timestamps = await conn.fetch(
                    """
                    SELECT DISTINCT created_at
                    FROM validation_results
                    WHERE project_id = $1
                    ORDER BY created_at DESC
                    """,
                    project_id
                )
                runs = []
                for ts_row in run_timestamps:
                    ts = ts_row["created_at"]
                    rows = await conn.fetch(
                        """
                        SELECT vr.*, ag.name AS agent_name
                        FROM validation_results vr
                        LEFT JOIN ai_agents ag ON vr.agent_id = ag.id
                        WHERE vr.project_id = $1 AND vr.created_at = $2
                        ORDER BY vr.artifact_type ASC
                        """,
                        project_id, ts
                    )
                    artifacts = []
                    for r in rows:
                        d = dict(r)
                        if isinstance(d.get("report"), str):
                            try: d["report"] = json.loads(d["report"])
                            except: pass
                        artifacts.append(d)

                    scores = [a["score"] for a in artifacts if a.get("score") is not None]
                    overall = round(sum(scores) / len(scores), 2) if scores else 0.0
                    runs.append({
                        "run_at": str(ts),
                        "overall_rating": overall,
                        "artifacts": artifacts,
                    })

                return {"project_id": project_id, "runs": runs}

    @staticmethod
    async def get_all_results() -> List[Dict[str, Any]]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT vr.*, c.name AS client_name, ag.name AS agent_name, p.name AS project_name
                FROM validation_results vr
                LEFT JOIN clients c  ON vr.client_id  = c.id
                LEFT JOIN projects p ON vr.project_id = p.id
                LEFT JOIN ai_agents ag ON vr.agent_id = ag.id
                ORDER BY vr.created_at DESC
                """
            )
        results = []
        for r in rows:
            d = dict(r)
            if isinstance(d.get("report"), str):
                try: d["report"] = json.loads(d["report"])
                except: pass
            results.append(d)
        return results
