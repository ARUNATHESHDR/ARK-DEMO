import httpx
from fastapi import APIRouter
from pydantic import BaseModel

from app.agents.orchestrator import (
    TOKEN_USAGE_LOG,
    get_code_mode_enabled,
    run_agent_with_metrics,
    set_code_mode_enabled,
)
from app.core.config import settings
from app.sdk.ark_tools import get_github_stats, get_leetcode_stats, web_search

router = APIRouter(prefix="/api/metrics", tags=["metrics"])


class BenchmarkRequest(BaseModel):
    github_username: str = "torvalds"
    leetcode_username: str = "neal_wu"
    query: str = "Python backend developer jobs"


class SingleTestRequest(BenchmarkRequest):
    use_code_mode: bool = True


class ToggleRequest(BaseModel):
    enabled: bool


@router.post("/toggle")
async def toggle_code_mode(req: ToggleRequest):
    return {"code_mode_enabled": set_code_mode_enabled(req.enabled)}


@router.get("/tokens")
async def get_token_metrics():
    with_cm = [r for r in TOKEN_USAGE_LOG if r["code_mode"]]
    without_cm = [r for r in TOKEN_USAGE_LOG if not r["code_mode"]]

    avg_with = round(sum(r["total_tokens"] for r in with_cm) / len(with_cm), 1) if with_cm else 0
    avg_without = round(sum(r["total_tokens"] for r in without_cm) / len(without_cm), 1) if without_cm else 0
    avg_calls_with = round(sum(r.get("llm_requests", 1) for r in with_cm) / len(with_cm), 1) if with_cm else 0
    avg_calls_without = round(sum(r.get("llm_requests", 1) for r in without_cm) / len(without_cm), 1) if without_cm else 0

    return {
        "history": TOKEN_USAGE_LOG[-30:],
        "executor": "Cloudflare Worker" if settings.CLOUDFLARE_CODEMODE_URL else "Local Python subprocess",
        "comparison_note": "Historical averages combine different agent tasks and are not an apples-to-apples comparison.",
        "summary": {
            "runs_with_code_mode": len(with_cm),
            "runs_without_code_mode": len(without_cm),
            "avg_tokens_with_code_mode": avg_with,
            "avg_tokens_without_code_mode": avg_without,
            "avg_requests_with_code_mode": avg_calls_with,
            "avg_requests_without_code_mode": avg_calls_without,
        },
    }


@router.post("/benchmark")
async def run_codemode_benchmark(req: BenchmarkRequest):
    gh_raw = get_github_stats(req.github_username)
    lc_raw = get_leetcode_stats(req.leetcode_username)

    if settings.CLOUDFLARE_CODEMODE_URL:
        benchmark_scope = "GitHub and LeetCode"
        raw_prompt = (
            "Summarize the following raw developer data into 3 concise bullet points.\n\n"
            f"GitHub: {gh_raw}\n\nLeetCode: {lc_raw}"
        )
        cm_prompt = (
            f"Use execute_code to fetch GitHub stats for '{req.github_username}' and "
            f"LeetCode stats for '{req.leetcode_username}'. Print only a 3-bullet summary."
        )
    else:
        jobs_raw = web_search(req.query, max_results=6)
        benchmark_scope = "GitHub, LeetCode, and job search"
        raw_prompt = (
            f"Summarize the following raw developer data and job results into 3 concise bullet points.\n\n"
            f"GitHub: {gh_raw}\n\nLeetCode: {lc_raw}\n\nJobs: {jobs_raw}"
        )
        cm_prompt = (
            f"Use execute_code to fetch GitHub stats for '{req.github_username}', "
            f"LeetCode stats for '{req.leetcode_username}', and search '{req.query}' (max 6). "
            "Print only a 3-bullet summary."
        )

    without_res = run_agent_with_metrics(
        prompt=raw_prompt,
        skills=["researcher"],
        use_code_mode=False,
        label="benchmark_without_codemode",
    )

    with_res = run_agent_with_metrics(
        prompt=cm_prompt,
        skills=["researcher"],
        use_code_mode=True,
        label="benchmark_with_codemode",
    )

    t_without = without_res["usage"]["total_tokens"]
    t_with = with_res["usage"]["total_tokens"]
    completed = (
        without_res["usage"].get("completed", True)
        and with_res["usage"].get("completed", True)
    )
    savings_pct = round(((t_without - t_with) / t_without) * 100, 1) if completed and t_without > 0 else None

    return {
        "without_code_mode": without_res["usage"],
        "with_code_mode": with_res["usage"],
        "executor": "Cloudflare Worker" if settings.CLOUDFLARE_CODEMODE_URL else "Local Python subprocess",
        "benchmark_scope": benchmark_scope,
        "completed": completed,
        "stop_reasons": {
            "without_code_mode": without_res["usage"].get("stop_reason"),
            "with_code_mode": with_res["usage"].get("stop_reason"),
        },
        "token_reduction_percent": savings_pct,
        "savings_percent": savings_pct,
    }


@router.post("/test")
async def run_single_test(req: SingleTestRequest):
    if req.use_code_mode:
        if settings.CLOUDFLARE_CODEMODE_URL:
            prompt = (
                f"Use execute_code to fetch GitHub stats for '{req.github_username}' and "
                f"LeetCode stats for '{req.leetcode_username}'. Print only a 3-bullet summary."
            )
        else:
            prompt = (
                f"Use execute_code to fetch GitHub stats for '{req.github_username}', "
                f"LeetCode stats for '{req.leetcode_username}', and search '{req.query}' (max 6). "
                "Print only a 3-bullet summary."
            )
        res = run_agent_with_metrics(
            prompt=prompt,
            skills=["researcher"],
            use_code_mode=True,
            label="frontend_test_with_codemode",
        )
    else:
        gh_raw = get_github_stats(req.github_username)
        lc_raw = get_leetcode_stats(req.leetcode_username)
        jobs_raw = web_search(req.query, max_results=6)
        prompt = (
            f"Summarize the following raw developer data and job results into 3 concise bullet points.\n\n"
            f"GitHub: {gh_raw}\n\nLeetCode: {lc_raw}\n\nJobs: {jobs_raw}"
        )
        res = run_agent_with_metrics(
            prompt=prompt,
            skills=["researcher"],
            use_code_mode=False,
            label="frontend_test_without_codemode",
        )
    return res
