from langgraph.graph import StateGraph, END
import logging
from src.agents.state import AgentState
from src.agents.nodes import retrieve_context_node, generate_document_node, save_artifact_node, critic_node

logger = logging.getLogger("onboarding_agents_graph")

def should_continue_retrieval(state: AgentState):
    """Determines if the workflow should continue to generation."""
    if state.get("errors"): return END
    return "generate"

def should_continue_generation(state: AgentState):
    """Determines if the generated document needs auditing or if it has fatal errors."""
    if state.get("errors"): return END
    return "audit"

def should_finalize(state: AgentState):
    """Determines if the audit passed or if we need a correction loop."""
    # Disable the critic retry loop entirely — triggering a full second generation
    # pass on every consistency error doubles the total pipeline time (easily
    # +5–10 minutes on a rate-limited model).  The critic already skips when
    # manual_notes are present, so the retry loop only fires on automated
    # regenerations where the extra latency is especially painful.
    # Instead: log the inconsistency, save the document anyway, and let the
    # user decide whether to regenerate with manual corrections.
    max_retries = 0
    current_retries = state.get("retry_count", 0)

    if state.get("errors") and "CONSISTENCY ERROR" in state["errors"][0]:
        if current_retries < max_retries:
            logger.warning(f"--- CONSISTENCY ERROR DETECTED. RETRYING ({current_retries}/{max_retries}) ---")
            return "refine"
        else:
            logger.warning("--- CONSISTENCY ERROR DETECTED. Saving despite critique (retry loop disabled for speed) ---")
            return "save"
    elif state.get("errors"):
        return END
    return "save"

def create_generation_graph():
    workflow = StateGraph(AgentState)

    workflow.add_node("retrieve_context", retrieve_context_node)
    workflow.add_node("generate_document", generate_document_node)
    workflow.add_node("audit_document", critic_node)
    workflow.add_node("save_artifact", save_artifact_node)

    workflow.set_entry_point("retrieve_context")
    
    workflow.add_conditional_edges(
        "retrieve_context",
        should_continue_retrieval,
        {
            "generate": "generate_document",
            END: END
        }
    )

    workflow.add_conditional_edges(
        "generate_document",
        should_continue_generation,
        {
            "audit": "audit_document",
            END: END
        }
    )

    workflow.add_conditional_edges(
        "audit_document",
        should_finalize,
        {
            "refine": "generate_document",
            "save": "save_artifact",
            END: END
        }
    )

    workflow.add_edge("save_artifact", END)

    return workflow.compile()

# Singleton instance
generation_graph = create_generation_graph()
