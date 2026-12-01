import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.db_models import CodingProfileSnapshot
from app.models.schemas import (
    CodingPlatform,
    CodingProfileSnapshotResponse,
    TrackerRequest,
    TrackerResponse,
)
from app.sdk.ark_tools import (
    get_codechef_stats,
    get_github_stats,
    get_hackerrank_stats,
    get_leetcode_stats,
)
from app.agents.orchestrator import run_agent

router = APIRouter(prefix="/tracker", tags=["Progress Tracker"])


@router.get("/profiles/{platform}/{username}", response_model=CodingProfileSnapshotResponse)
async def get_profile_snapshot(
    platform: CodingPlatform,
    username: str,
    db: AsyncSession = Depends(get_db),
):
    snapshot = await db.scalar(
        select(CodingProfileSnapshot).where(
            CodingProfileSnapshot.platform == platform,
            CodingProfileSnapshot.username == username,
        )
    )
    if snapshot is None:
        raise HTTPException(status_code=404, detail="Profile stats not found")

    return CodingProfileSnapshotResponse(
        platform=snapshot.platform,
        username=snapshot.username,
        stats=json.loads(snapshot.stats_json),
        fetched_at=snapshot.fetched_at,
    )


@router.post("/progress", response_model=TrackerResponse)
async def check_progress(req: TrackerRequest, db: AsyncSession = Depends(get_db)):
    profiles = {}
    snapshots_saved = False
    providers = (
        ("github", req.github_username, get_github_stats),
        ("leetcode", req.leetcode_username, get_leetcode_stats),
        ("codechef", req.codechef_username, get_codechef_stats),
        ("hackerrank", req.hackerrank_username, get_hackerrank_stats),
    )

    for platform, requested_username, fetch_stats in providers:
        username = (requested_username or "").strip()
        if not username:
            profiles[platform] = None
            continue

        stats = fetch_stats(username)
        profiles[platform] = stats
        if not isinstance(stats, dict) or stats.get("error"):
            continue

        fetched_at = datetime.now(timezone.utc)
        statement = sqlite_insert(CodingProfileSnapshot).values(
            platform=platform,
            username=username,
            stats_json=json.dumps(stats),
            fetched_at=fetched_at,
        )
        statement = statement.on_conflict_do_update(
            index_elements=[
                CodingProfileSnapshot.platform,
                CodingProfileSnapshot.username,
            ],
            set_={
                "stats_json": statement.excluded.stats_json,
                "fetched_at": statement.excluded.fetched_at,
            },
        )
        await db.execute(statement)
        snapshots_saved = True

    if snapshots_saved:
        await db.commit()

    gh = profiles["github"]
    lc = profiles["leetcode"]
    cc = profiles["codechef"]
    hr = profiles["hackerrank"]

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
