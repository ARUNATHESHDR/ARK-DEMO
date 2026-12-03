from fastapi import APIRouter

from app.agents.orchestrator import TOKEN_USAGE_LOG

router = APIRouter(prefix="/api/metrics", tags=["metrics"])


@router.get("/tokens")
async def get_token_metrics():
    return {
        "history": TOKEN_USAGE_LOG[-30:],
        "summary": {
            "run_count": len(TOKEN_USAGE_LOG),
            "avg_tokens": (
                round(
                    sum(row["total_tokens"] for row in TOKEN_USAGE_LOG)
                    / len(TOKEN_USAGE_LOG),
                    1,
                )
                if TOKEN_USAGE_LOG
                else 0
            ),
            "avg_latency_ms": (
                round(
                    sum(row.get("latency_ms", 0) for row in TOKEN_USAGE_LOG)
                    / len(TOKEN_USAGE_LOG),
                    1,
                )
                if TOKEN_USAGE_LOG
                else 0
            ),
        },
    }
