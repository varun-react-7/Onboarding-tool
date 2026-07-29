import json
import logging
from typing import List, Dict, Any, Optional
from fastapi import HTTPException
from src.database.db import get_pool

logger = logging.getLogger("onboarding_impact_analysis_service")


class ImpactAnalysisService:

    @staticmethod
    async def run_analysis(
        project_id: str,
        client_id: str,
        trigger_type: str = "transcript",
        document_id: str = None,
        content_override: str = None,
        selected_document_types: List[str] = None
    ) -> Dict[str, Any]:
        """
        Runs impact analysis by:
        1. Building the query from transcript analysis output (or content override)
        2. Calling the impact analysis agent (BM25 retrieval + AI comparison)
        """
        from src.agents.nodes.impact_analysis import (
            analyze_regeneration_impact,
            _build_query_from_analysis
        )

        # Build the comparison query from the latest transcript analysis output
        if content_override:
            query_content = content_override
        else:
            pool = await get_pool()
            async with pool.acquire() as conn:
                # Fetch the latest transcript analysis for this project
                analysis_row = await conn.fetchrow("""
                    SELECT analysis_result FROM transcript_analysis
                    WHERE project_id = $1::uuid
                    ORDER BY created_at DESC LIMIT 1
                """, project_id)

            if analysis_row and analysis_row['analysis_result']:
                result = analysis_row['analysis_result']
                if isinstance(result, str):
                    result = json.loads(result)
                query_content = _build_query_from_analysis(result)
            else:
                raise HTTPException(
                    status_code=400,
                    detail="No transcript analysis found for this project. Upload and analyze a document first."
                )

        if not query_content or len(query_content.strip()) < 10:
            raise HTTPException(
                status_code=400,
                detail="Insufficient content to perform impact analysis."
            )

        # Run the analysis
        result = await analyze_regeneration_impact(
            project_id=project_id,
            client_id=client_id,
            new_content=query_content,
            trigger_type=trigger_type,
            document_id=document_id,
            selected_document_types=selected_document_types
        )

        if result.get("error"):
            raise HTTPException(status_code=503, detail=result["error"])

        return result

    @staticmethod
    async def get_project_document_types(project_id: str) -> List[str]:
        """Returns distinct artifact_types for a project that are indexed."""
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("""
                SELECT DISTINCT artifact_type FROM generated_artifacts
                WHERE project_id = $1::uuid AND is_indexed = true
            """, project_id)
        return [r['artifact_type'] for r in rows]

    @staticmethod
    async def get_analyses_for_project(project_id: str) -> List[Dict[str, Any]]:
        """Returns all impact analyses for a project, most recent first."""
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("""
                SELECT ria.*,
                       d.name AS document_name
                FROM regeneration_impact_analysis ria
                LEFT JOIN documents d ON ria.document_id = d.id
                WHERE ria.project_id = $1::uuid
                ORDER BY ria.created_at DESC
            """, project_id)
        
        results = []
        for r in rows:
            d_row = dict(r)
            if isinstance(d_row.get("impact_results"), str):
                try:
                    d_row["impact_results"] = json.loads(d_row["impact_results"])
                except Exception as e:
                    logger.error(f"Failed to parse impact_results: {e}")
                    d_row["impact_results"] = []
            results.append(d_row)
        return results

    @staticmethod
    async def get_latest_analysis(project_id: str) -> Optional[Dict[str, Any]]:
        """Returns the most recent impact analysis for a project."""
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                SELECT ria.*,
                       d.name AS document_name
                FROM regeneration_impact_analysis ria
                LEFT JOIN documents d ON ria.document_id = d.id
                WHERE ria.project_id = $1::uuid
                ORDER BY ria.created_at DESC LIMIT 1
            """, project_id)
        
        if not row:
            return None
        
        d_row = dict(row)
        if isinstance(d_row.get("impact_results"), str):
            try:
                d_row["impact_results"] = json.loads(d_row["impact_results"])
            except Exception as e:
                logger.error(f"Failed to parse impact_results: {e}")
                d_row["impact_results"] = []
        return d_row

    @staticmethod
    async def update_decision(analysis_id: str, decision: str) -> Dict[str, Any]:
        """Records the user's decision (confirmed/rejected) on an impact analysis."""
        if decision not in ('confirmed', 'rejected'):
            raise HTTPException(
                status_code=400,
                detail="Decision must be 'confirmed' or 'rejected'."
            )

        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                UPDATE regeneration_impact_analysis
                SET user_decision = $1,
                    status = $2,
                    decided_at = NOW()
                WHERE id = $3::uuid
                RETURNING *
            """, decision,
                 f"user_{decision}",
                 analysis_id)

        if not row:
            raise HTTPException(status_code=404, detail="Impact analysis not found.")

        d_row = dict(row)
        if isinstance(d_row.get("impact_results"), str):
            try:
                d_row["impact_results"] = json.loads(d_row["impact_results"])
            except Exception as e:
                logger.error(f"Failed to parse impact_results: {e}")
                d_row["impact_results"] = []
        return d_row
