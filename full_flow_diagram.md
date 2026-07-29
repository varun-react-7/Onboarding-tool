# Syntrix — Full System Flow Diagram

> Last updated: 2026-05-30  
> Covers: New Project Wizard flow + Existing Project upload flow + Impact Analysis + Generation Pipeline internals

---

## Table of Contents

1. [New Project Wizard Flow](#1-new-project-wizard-flow)
2. [Existing Project — Document Upload Flow](#2-existing-project--document-upload-flow)
3. [Generation Pipeline (Internal)](#3-generation-pipeline-internal)
4. [Impact Analysis Flow](#4-impact-analysis-flow)
5. [Retrieval Router (Internal)](#5-retrieval-router-internal)
6. [Background Job Queue](#6-background-job-queue)
7. [Database Tables Reference](#7-database-tables-reference)
8. [Key Differences: New vs Existing Project](#8-key-differences-new-vs-existing-project)

---

## 1. New Project Wizard Flow

Used when onboarding a **brand-new client project** through the 6-step wizard.

```
USER
 │
 ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 1 — Client Details                                         │
│  • Select existing client OR create new client record           │
│  • Writes to: clients table                                     │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 2 — Project Details                                        │
│  • Project name, description, pricing model, start/end dates    │
│  • Writes to: projects table                                    │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 3 — Data Upload                                            │
│  • Upload transcript files (PDF / DOCX / TXT)                   │
│  • POST /api/projects/{id}/upload-document                      │
│  • File saved to Docker volume: /app/uploads/documents/...      │
│  • Row inserted into: documents table (category = call type)    │
│  • AI auto-detects call type via input_detection agent          │
│  • Transcript text extracted + indexed into document_nodes      │
│    (linked to document_id, NOT artifact_id)                     │
│  • Background job enqueued: embed_document_nodes                │
│                                                                 │
│  NOTE: At this stage NO generate_artifact job is enqueued.      │
│        The wizard triggers generation explicitly in Step 5.     │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 4 — Transcript Analysis                                    │
│  • POST /api/call_types/analysis/run                            │
│  • AI reads transcript → produces structured JSON:              │
│    {what_you_did, key_requirements, next_steps, priority_items, │
│     technical_scope, constraints, business_goals, ...}          │
│  • Written to: transcript_analysis table                        │
│  • Displayed in UI: score/10, call type badge, analysis cards   │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 4b — Impact Analysis Panel (shown if artifacts exist)      │
│  • Reads latest transcript_analysis result                      │
│  • Builds BM25 query from structured fields                     │
│  • Queries generated_artifacts WHERE is_indexed=true            │
│  • If no existing artifacts → shows "No docs to compare"        │
│  • If artifacts exist → runs AI comparison per document type    │
│  • User reviews predicted changes → confirms or rejects         │
│  • Decision written to: regeneration_impact_analysis table      │
│  • Confirmed impact context injected into generation in Step 5  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 5 — Document Generation                                    │
│  • User selects document types (BRD, TRD, SOW, etc.)           │
│  • POST /api/artifacts/generate                                 │
│  • Enqueues generate_artifact background job per doc type       │
│  → See Section 3: Generation Pipeline (Internal)                │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ STEP 6 — AI Validation                                          │
│  • Runs validation audit against generated artifacts            │
│  • Checks completeness, consistency, format rules               │
│  • Issues flagged → user can trigger surgical re-generation     │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Existing Project — Document Upload Flow

Used when a project already exists and a user uploads an existing document
(e.g. a BRD the client sent, a pre-written SOW, etc.) via the
**"Upload Document"** button on the Project Details page.

**This is the flow that was broken and was fixed on 2026-05-30.**

```
USER clicks "Upload Document" on Project Details page
 │
 │  POST /api/projects/{project_id}/upload-document
 │  Body: document_type = "BRD", file = GarageSquares_BRD.txt
 │
 ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 1 — FILE STORAGE                                          │
│                                                                 │
│  1. Resolve project + client from DB                            │
│  2. Save raw file to Docker volume:                             │
│     /app/uploads/documents/{client}/{project}/{filename}        │
│  3. Insert row into documents table:                            │
│     { client_id, project_id, name, file_type,                  │
│       storage_path, category = document_type }                  │
│  → document_id assigned (e.g. 98fb177f-...)                    │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 2 — TEXT EXTRACTION                                       │
│                                                                 │
│  Extracts raw text from file based on extension:                │
│  • .txt / .md   → UTF-8 decode                                 │
│  • .pdf         → PyPDF2 page extraction                        │
│  • .docx        → python-docx paragraph extraction             │
│                                                                 │
│  Result: text_content (raw string, may be unstructured)        │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 3 — DOCUMENT RESTRUCTURING (AI Call #1)                   │
│                                                                 │
│  Purpose: convert raw text → clean structured markdown          │
│           so the node parser produces meaningful sections       │
│           instead of one flat blob                              │
│                                                                 │
│  Agent: document template's assigned agent (e.g. BRD agent)    │
│         fallback → indexing agent                               │
│  Purpose tag: "document_regeneration"                           │
│  Function: regenerate_document_for_indexing()                   │
│                                                                 │
│  Input:  raw text_content                                       │
│  Output: structured_text (markdown with # ## ### headings)     │
│                                                                 │
│  ⚠ This output is ONLY used for the node parser.               │
│    It is NOT saved as an artifact. It is NOT shown in UI.       │
│    It is discarded after parsing.                               │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 4 — NODE PARSING & INDEXING                               │
│                                                                 │
│  parse_markdown_to_nodes(structured_text)                       │
│  → splits on # / ## / ### headings                              │
│  → produces N nodes [{path, level, heading, content}]           │
│  → paths rewritten to:                                          │
│    p_{project_id}.sources.{safe_filename}.{section}            │
│                                                                 │
│  Fallback: if 0 nodes (no headings), creates 1 flat node        │
│                                                                 │
│  AI Summarization (optional, per node):                         │
│  • Indexing agent generates summary + feature_tags per node     │
│  • Circuit breaker: trips after 3 consecutive failures          │
│  • Fallback: heading used as both summary and tag               │
│                                                                 │
│  INSERT INTO document_nodes:                                    │
│  { document_id, project_id, path, level, heading,              │
│    content, summary, feature_tags, document_type }              │
│                                                                 │
│  NOTE: artifact_id is NULL on these rows — they are SOURCE      │
│        document nodes, not generated artifact nodes.            │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 5 — BACKGROUND JOBS ENQUEUED                              │
│                                                                 │
│  Job A: embed_document_nodes                                    │
│  → generates pgvector embeddings for all N source nodes         │
│  → writes to document_nodes.embedding (vector 1536)            │
│  → non-critical: trigram + ltree still work without it         │
│                                                                 │
│  Job B: generate_artifact  ◄── THIS IS THE BUG FIX             │
│  → only enqueued if document_template exists for document_type  │
│  → payload: { document_type, client_id, project_id,            │
│               manual_notes: "Regenerate from uploaded source"} │
│  → runs the FULL generation pipeline (Section 3 below)         │
│  → produces: generated_artifacts row + file on Docker volume   │
│                                                                 │
│  API returns 200 to frontend immediately (Jobs run async)       │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼ (Job B completes, ~30-90 seconds)
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 6 — ARTIFACT CREATED (via Generation Pipeline)            │
│                                                                 │
│  After Job B completes:                                         │
│                                                                 │
│  ✓ File saved to Docker volume:                                 │
│    /app/uploads/artifacts/{client}/{project}/{type}/{type}.txt │
│                                                                 │
│  ✓ Row inserted into generated_artifacts:                       │
│    { id, project_id, client_id, artifact_type,                 │
│      storage_path, is_indexed=true, is_regeneration=false }    │
│                                                                 │
│  ✓ 28 artifact nodes inserted into document_nodes:             │
│    { artifact_id, project_id, path, heading, content, ... }    │
│                                                                 │
│  ✓ Job C enqueued: embed_artifact_nodes                        │
│    → pgvector embeddings for all artifact nodes                 │
│                                                                 │
│  User refreshes Project Details page:                           │
│  → GET /api/artifacts/project/{id} now returns the BRD ✓       │
│  → "AI Artifacts" section shows the generated document ✓        │
│                                                                 │
│  Next time impact analysis runs:                                │
│  → SELECT DISTINCT artifact_type FROM generated_artifacts       │
│    WHERE project_id = $1 AND is_indexed = true                  │
│  → Returns ["BRD"] ✓                                           │
│  → BRD is available as a baseline for comparison ✓             │
└─────────────────────────────────────────────────────────────────┘
```

### What Broke Before the Fix

```
BEFORE FIX                         AFTER FIX
──────────────────────────────     ──────────────────────────────
Phase 1: File saved ✓              Phase 1: File saved ✓
Phase 2: Text extracted ✓          Phase 2: Text extracted ✓
Phase 3: AI restructure ✓          Phase 3: AI restructure ✓
Phase 4: Nodes indexed ✓           Phase 4: Nodes indexed ✓
Phase 5: embed job ✓               Phase 5: embed job ✓
Phase 5: generate job ✗ MISSING    Phase 5: generate job ✓ ADDED
Phase 6: ✗ NO artifact row         Phase 6: ✓ artifact row created
         ✗ Nothing in Docker vol            ✓ File in Docker vol
         ✗ UI shows nothing                 ✓ UI shows BRD
         ✗ Impact analysis blind            ✓ Impact analysis works
```

---

## 3. Generation Pipeline (Internal)

Triggered by:
- Wizard Step 5 (new project)
- Impact-confirmed regeneration
- Validation-triggered regeneration
- **Existing project document upload (Job B — the fix)**

```
generate_artifact job picked up by worker
 │
 │  payload: { document_type, project_id, client_id,
 │             manual_notes, force_scratch }
 │
 ▼
┌─────────────────────────────────────────────────────────────────┐
│ NODE 1 — RETRIEVAL (retrieve_context_node)                      │
│                                                                 │
│  STEP 1: Draft recovery                                         │
│  → Check if existing artifact exists for this doc type         │
│  → If yes: load it as base (regeneration mode)                 │
│  → If no: fresh generation mode                                 │
│                                                                 │
│  STEP 2: Fetch hierarchical maps from DB                        │
│  → generated_artifacts WHERE is_indexed=true (last 5)          │
│  → document_nodes WHERE project_id (source doc nodes)          │
│                                                                 │
│  STEP 3: Build unified map (artifact nodes + source nodes)      │
│  → skips nodes belonging to the current doc_type artifact       │
│    (to avoid self-referential context)                          │
│                                                                 │
│  STEP 4: Assemble query from manual_notes                       │
│  → manual_notes saved to manual_notes table                     │
│  → query = manual_notes text (trimmed to 250 chars)            │
│                                                                 │
│  STEP 5: Load router settings from system_settings              │
│  → router_confidence_threshold (default: 0.50)                 │
│  → router_max_local_nodes (default: 10)                        │
│                                                                 │
│  STEP 6: Trigram BM25 search (PostgreSQL pg_trgm)               │
│  → similarity(heading, query) + similarity(content, query)     │
│  → returns N nodes above threshold                             │
│                                                                 │
│  STEP 6.5: Semantic Router (if trigram score < threshold)       │
│  → 6.5a: pgvector cosine search (if embeddings exist)          │
│  → 6.5b: Zero-shot LLM router (if vector search fails)         │
│  → Returns list of ltree paths                                  │
│                                                                 │
│  STEP 7: ltree Cohort Expansion                                 │
│  → For each matched path: fetch parents + siblings             │
│  → Adds topological context around matched sections            │
│                                                                 │
│  STEP 8: Fetch raw source document nodes                        │
│  → All document_nodes WHERE document_id IN project docs        │
│  → Full source content always included regardless of route     │
│                                                                 │
│  STEP 9: Impact analysis context injection                      │
│  → If confirmed impact analysis exists for this project:       │
│    inject as "=== NEW REQUIREMENTS FROM LATEST TRANSCRIPT"     │
│  → Forces WHOLE DOCUMENT MODE in generation node               │
│                                                                 │
│  STEP 10: Validation context injection                          │
│  → If is_validation_regeneration=True: inject validation issues│
│                                                                 │
│  Output: context_chunks list (10-31 blocks)                    │
│  Route summary logged: A (bypass) / B (LLM nav) / C (zero-shot)│
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ NODE 2 — GENERATION (generate_document_node)                    │
│                                                                 │
│  Fetch document_template for this doc type:                     │
│  → agent_id, prompt, description                               │
│                                                                 │
│  Determine generation mode:                                     │
│                                                                 │
│  MODE A — FRESH GENERATION (no existing artifact)               │
│  → system_prompt: base_wrapper + template prompt                │
│  → user_message: fresh_generation template with context_chunks │
│  → Produces full document from scratch                          │
│                                                                 │
│  MODE B — SURGICAL EDIT (existing artifact + targeted notes)    │
│  → fast_llm extracts keywords + section headers from notes     │
│  → Queries document_nodes for matching sections                 │
│  → If < 25 nodes match: surgical JSON diff mode                 │
│  → Returns JSON array of {path, content} updates               │
│                                                                 │
│  MODE C — WHOLE DOCUMENT MODE (global change or impact context) │
│  → Triggered by: impact_context_block present, global styling  │
│    words in notes, or surgical match returned 0 nodes          │
│  → Regenerates entire document with all context                 │
│                                                                 │
│  LLM: OpenRouter via ChatOpenAI                                 │
│  Timeout: 300s per attempt, 600s total (5 retries)             │
│  Retry: invoke_llm_with_retry with Retry-After header parsing   │
│                                                                 │
│  Output: generated_content (markdown string)                   │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ NODE 3 — CRITIC (critic_node)                                   │
│                                                                 │
│  Skipped if: manual_notes present (user knows what they want)   │
│                                                                 │
│  If enabled:                                                    │
│  → Audits generated_content for consistency issues             │
│  → Returns CONSISTENCY ERROR tags (non-fatal warnings)         │
│  → Does NOT block the pipeline                                  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ NODE 4 — SAVE ARTIFACT (save_artifact_node)                     │
│                                                                 │
│  STEP 0: Surgical merge (if Mode B was used)                    │
│  → Merges JSON path updates back into full document text        │
│                                                                 │
│  STEP 1: Verify project still exists (FK guard)                 │
│                                                                 │
│  STEP 2: Save file to Docker volume                             │
│  → /app/uploads/artifacts/{client}/{project}/{type}/{type}.txt │
│  → storage_path stored as relative path from STORAGE_PATH root │
│                                                                 │
│  STEP 3: Collect stale artifact IDs (OLD artifacts to purge)    │
│  → SELECT id FROM generated_artifacts WHERE project_id + type  │
│    ORDER BY created_at DESC (captured BEFORE new insert)       │
│                                                                 │
│  STEP 3b: Snapshot old nodes for change diff                    │
│  → heading → content map of previous artifact's nodes          │
│                                                                 │
│  STEP 4: INSERT INTO generated_artifacts                        │
│  → { client_id, project_id, agent_id, artifact_type,           │
│      storage_path, is_indexed=false initially,                  │
│      is_regeneration, trace_id, tokens, ... }                   │
│  → artifact_id assigned                                         │
│                                                                 │
│  STEP 5: Hierarchical indexing of generated content             │
│  → parse_markdown_to_nodes(generated_content)                   │
│  → AI summarization per node (with circuit breaker)            │
│  → INSERT INTO document_nodes                                   │
│    { artifact_id, project_id, path, level, heading,            │
│      content, summary, feature_tags, document_type }           │
│                                                                 │
│  STEP 5b: Enqueue embed_artifact_nodes job                      │
│  → pgvector embeddings for new artifact nodes                   │
│                                                                 │
│  STEP 5c: Build change summary (diff old vs new nodes)          │
│  → added / modified / removed sections                          │
│                                                                 │
│  STEP 6: Purge stale artifact nodes                             │
│  → DELETE FROM document_nodes WHERE artifact_id IN stale_ids   │
│    AND artifact_id != new artifact_id                           │
│                                                                 │
│  STEP 7: Update artifact record                                 │
│  → UPDATE generated_artifacts SET is_indexed=true,             │
│    hierarchical_map = <JSON of all nodes>                       │
│                                                                 │
│  Output: { artifact_id, storage_path, change_summary }         │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Impact Analysis Flow

Triggered from the wizard Step 4b panel after a transcript is analysed.

```
User clicks "Analyze Regeneration Impact"
 │
 │  POST /api/impact-analysis/run
 │  Body: { project_id, client_id, trigger_type="transcript",
 │           selected_document_types: ["BRD", "TRD"] }
 │
 ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 1 — BUILD COMPARISON QUERY                                │
│                                                                 │
│  Read latest transcript_analysis row for this project:          │
│  SELECT analysis_result FROM transcript_analysis                │
│  WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1        │
│                                                                 │
│  _build_query_from_analysis(result) extracts:                   │
│  → what_you_did, key_requirements, next_steps,                  │
│     priority_items, needs_identified, technical_scope,          │
│     constraints, business_goals                                 │
│  → concatenated into BM25 search query (max 2000 chars)        │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 2 — DISCOVER EXISTING DOCUMENT TYPES                      │
│                                                                 │
│  SELECT DISTINCT artifact_type FROM generated_artifacts         │
│  WHERE project_id = $1 AND is_indexed = true                   │
│                                                                 │
│  ⚠ ROOT CAUSE OF BUG 2 (now fixed):                            │
│    Before the fix, uploading a BRD for an existing project      │
│    never created a generated_artifacts row. This query          │
│    returned zero rows → "No existing documents found"           │
│    → Impact analysis had nothing to compare against.            │
│                                                                 │
│  After the fix: generate_artifact job creates the row.          │
│  This query now returns ["BRD"] → comparison proceeds. ✓       │
│                                                                 │
│  Apply user's selected_document_types filter if provided        │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 3 — BM25 + LTREE RETRIEVAL (per document type)           │
│                                                                 │
│  For each doc_type in ["BRD", "TRD", ...]:                     │
│                                                                 │
│  STEP A: BM25 Trigram Match (pure PostgreSQL, zero LLM)         │
│  SELECT dn.path, dn.heading, dn.content,                        │
│    GREATEST(similarity(heading, query),                         │
│             similarity(content, query)) AS score                │
│  FROM document_nodes dn                                         │
│  JOIN generated_artifacts ga ON dn.artifact_id = ga.id         │
│  WHERE dn.project_id = $1                                       │
│    AND ga.artifact_type ILIKE $2 (doc_type)                    │
│  ORDER BY score DESC LIMIT 10                                   │
│                                                                 │
│  STEP B: ltree Cohort Expansion                                 │
│  → For matched paths: fetch parents + siblings via @> and <@   │
│  → Adds structural context around matched sections             │
│                                                                 │
│  Result: list of {path, heading, content} nodes for this type  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 4 — AI COMPARISON (per document type)                     │
│                                                                 │
│  _compare_with_llm(doc_type, nodes, new_content, agent)         │
│                                                                 │
│  Builds sections_text from pre-fetched nodes (no DB calls)     │
│  Fetches prompt from system_prompts WHERE purpose='impact_analysis'│
│  Injects: {document_type}, {new_content}, {existing_sections}  │
│                                                                 │
│  LLM returns JSON:                                              │
│  {                                                              │
│    affected_document: "BRD",                                    │
│    severity: "high" | "medium" | "low",                        │
│    summary: "...",                                              │
│    major_changes: [                                             │
│      { section, impact_level, current_content_preview,         │
│        predicted_change }                                       │
│    ],                                                           │
│    total_sections_analyzed: N,                                  │
│    unchanged_sections_count: M                                  │
│  }                                                              │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 5 — STORE & RETURN RESULTS                                │
│                                                                 │
│  INSERT INTO regeneration_impact_analysis:                      │
│  { project_id, client_id, document_id, trigger_type,           │
│    trigger_content, impact_results (JSONB), model_used,        │
│    trace_id, status="completed" }                               │
│                                                                 │
│  Response to frontend:                                          │
│  { analysis_id, impact_results: [...], trace_id }              │
│                                                                 │
│  UI shows: per-document impact cards with before/after diff     │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ PHASE 6 — USER DECISION                                         │
│                                                                 │
│  User reviews all impact cards                                  │
│  → Checks "I approve document regeneration"                     │
│  → POST /api/impact-analysis/{id}/decide                        │
│     { decision: "confirmed" | "rejected" }                      │
│                                                                 │
│  UPDATE regeneration_impact_analysis                            │
│  SET user_decision=$1, status="user_confirmed", decided_at=NOW()│
│                                                                 │
│  When generation runs next (Step 5 of wizard):                  │
│  → retrieval node fetches confirmed analysis via STEP 9         │
│  → injects as impact_context_block into generation prompt      │
│  → forces WHOLE DOCUMENT MODE to apply all new requirements     │
└─────────────────────────────────────────────────────────────────┘
```

---

## 5. Retrieval Router (Internal)

The routing decision tree inside `retrieve_context_node`:

```
                    Query built from manual_notes
                              │
                              ▼
                   pg_trgm trigram search
                              │
               ┌──────────────┴──────────────┐
               │                             │
        score >= 0.50                  score < 0.50
               │                             │
               ▼                             ▼
         ROUTE A                    SEMANTIC ROUTER
      (DB Bypass)                         │
      High confidence             ┌───────┴────────┐
      trigram match               │                │
               │            pgvector          pgvector
               │            embeddings        NOT available
               │            available              │
               │                 │                 ▼
               │                 ▼           ZERO-SHOT LLM
               │          cosine similarity    Router
               │          search               │
               │                 │             │
               └────────┬────────┘─────────────┘
                        │
                        ▼
               Selected ltree paths
                        │
                        ▼
              ltree Cohort Expansion
              (parents + siblings)
                        │
                        ▼
               context_chunks assembled
               + raw source doc nodes
               + impact context (if confirmed)
               + validation context (if applicable)
                        │
                        ▼
               passed to Generation LLM
```

| Route | Trigger | Description |
|---|---|---|
| **A — DB Bypass** | trigram score ≥ threshold | Direct path selection from trigram results. Fast, no LLM. |
| **B — pgvector** | trigram score < threshold, embeddings exist | Cosine similarity search on `document_nodes.embedding` |
| **C — Zero-Shot LLM** | trigram score < threshold, no embeddings | Fast LLM router classifies unified map to select paths |

---

## 6. Background Job Queue

All heavy async work runs via the PostgreSQL-backed job queue.

```
Job Types:
┌──────────────────────────┬─────────────────────────────────────────┐
│ Task Type                │ What it does                            │
├──────────────────────────┼─────────────────────────────────────────┤
│ generate_artifact        │ Full generation pipeline for one doc    │
│                          │ type. Retrieval → LLM → Save → Index   │
├──────────────────────────┼─────────────────────────────────────────┤
│ embed_document_nodes     │ pgvector embeddings for source doc      │
│                          │ nodes (uploaded files, document_id key) │
├──────────────────────────┼─────────────────────────────────────────┤
│ embed_artifact_nodes     │ pgvector embeddings for generated       │
│                          │ artifact nodes (artifact_id key)        │
├──────────────────────────┼─────────────────────────────────────────┤
│ run_validation_audit     │ Validation pipeline for a project       │
└──────────────────────────┴─────────────────────────────────────────┘

Job Lifecycle:
  pending → running → completed
                   → failed (retried up to max_attempts)
                   → failed_permanent (non-retryable errors)

Non-retryable patterns (marked failed_permanent immediately):
  • "violates foreign key constraint"
  • "is not present in table"
  • "no handler registered"
  • "invalid input syntax for type uuid"
```

---

## 7. Database Tables Reference

Key tables involved in the existing project upload flow:

```
documents
  id, client_id, project_id, name, file_type,
  storage_path, category (= document_type), created_at
  → Source files uploaded by users
  → One row per uploaded file

document_nodes
  id, document_id (nullable), artifact_id (nullable),
  project_id, path (ltree), level, heading, content,
  summary, feature_tags, document_type, embedding (vector)
  → SOURCE nodes:    document_id set, artifact_id NULL
  → ARTIFACT nodes:  artifact_id set, document_id NULL
  → Searched by:     trigram, ltree cohort, pgvector

generated_artifacts
  id, project_id, client_id, agent_id, artifact_type,
  storage_path, status, is_indexed, is_regeneration,
  hierarchical_map (JSONB), trace_id, tokens, created_at
  → One row per generated document version
  → is_indexed=true means nodes are in document_nodes
  → is_regeneration=true means a previous version existed
  → This table drives: Project Details AI Artifacts section
                       Impact Analysis baseline discovery

regeneration_impact_analysis
  id, project_id, client_id, document_id, trigger_type,
  trigger_content, impact_results (JSONB), model_used,
  user_decision, status, decided_at, trace_id, created_at
  → One row per impact analysis run
  → user_decision: confirmed | rejected
  → Confirmed rows are injected into next generation run

transcript_analysis
  id, project_id, analysis_result (JSONB), created_at
  → Output of AI transcript analysis
  → analysis_result feeds _build_query_from_analysis()
  → Used as the "new content" in impact analysis comparison
```

---

## 8. Key Differences: New vs Existing Project

| Aspect | New Project (Wizard) | Existing Project (Upload) |
|---|---|---|
| **Entry point** | 6-step wizard | "Upload Document" button on Project Details |
| **API endpoint** | Same: POST /api/projects/{id}/upload-document | Same endpoint |
| **Phase 3 AI call** | `document_regeneration` — reformats for indexing | Same |
| **Phase 4 indexing** | Nodes stored with `document_id` | Same |
| **generate_artifact job** | **NOT enqueued during upload** — wizard triggers it explicitly in Step 5 | **Enqueued automatically after indexing** (the fix) |
| **When generation runs** | User-triggered via wizard Step 5 UI | Automatically in background after upload |
| **Impact analysis context** | Injected if wizard Step 4b was confirmed | Same, on next upload/generation cycle |
| **Project Details — AI Artifacts** | Appears after wizard Step 5 completes | Appears ~30-90s after upload (job async) |
| **Impact analysis baseline** | Available after Step 5 | Available ~30-90s after upload |

### Timeline comparison for Existing Project Upload

```
T+0s    User uploads BRD → API returns 200
T+0s    Job A enqueued: embed_document_nodes
T+0s    Job B enqueued: generate_artifact  ← the fix

T+1s    Job A starts: embed 20 source nodes
T+1s    Job B starts: retrieval node
T+3s    Job A complete: 20 nodes have pgvector embeddings

T+5s    Job B: retrieval complete (31 context blocks)
T+30s   Job B: LLM generates full BRD (varies by model)
T+31s   Job B: save_artifact_node saves file to Docker volume
T+31s   Job B: generated_artifacts row inserted (is_indexed=true)
T+31s   Job B: 28 artifact nodes indexed in document_nodes
T+31s   Job C enqueued: embed_artifact_nodes

T+32s   User refreshes Project Details → BRD now visible ✓
T+32s   Impact analysis can now find the BRD as baseline ✓

T+35s   Job C complete: 28 artifact nodes have pgvector embeddings
```

---

*This document reflects the codebase state as of 2026-05-30 after the existing project upload bug fix.*  
*File: `full_flow_diagram.md` — update this whenever the pipeline architecture changes.*
