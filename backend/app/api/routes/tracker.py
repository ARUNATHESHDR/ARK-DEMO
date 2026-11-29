from fastapi import APIRouter
from app.models.schemas import TrackerRequest, TrackerResponse
from app.sdk.ark_tools import (
    get_codechef_stats,
    get_github_stats,
    get_hackerrank_stats,
    get_leetcode_stats,
)
from app.agents.orchestrator import run_agent

router = APIRouter(prefix="/tracker", tags=["Progress Tracker"])


@router.post("/progress", response_model=TrackerResponse)
async def check_progress(req: TrackerRequest):
    # Directly invoke live SDK fetchers
    gh = get_github_stats(req.github_username) if req.github_username else None
    lc = get_leetcode_stats(req.leetcode_username) if req.leetcode_username else None
    cc = get_codechef_stats(req.codechef_username) if req.codechef_username else None
    hr = get_hackerrank_stats(req.hackerrank_username) if req.hackerrank_username else None

    # Run AI evaluation on real stats
    prompt = f"""
Analyze the candidate's real engineering activity across platforms:
- GitHub: {gh}
- LeetCode: {lc}
- HackerRank: {hr}
- CodeChef: {cc}

Provide a crisp 3-4 sentence professional assessment:
1. Highlight their strengths (e.g. repo activity, problem-solving volume).
2. Point out specific gaps (e.g. more hard algorithms, more open-source PRs).
3. Recommend their next 2 weekly study priorities.
"""
    ai_report = run_agent(prompt=prompt, skills=["researcher"], use_code_mode=False)

    return TrackerResponse(
        github=gh,
        leetcode=lc,
        codechef=cc,
        hackerrank=hr,
        ai_analysis=ai_report,
    )
