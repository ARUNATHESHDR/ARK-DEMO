import json
from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.orchestrator import run_agent
from app.core.database import get_db
from app.models.db_models import CodingProfileSnapshot, JobApplication
from app.models.schemas import (
    CodingPlatform,
    CodingProfileSnapshotResponse,
    JobApplicationCreate,
    JobApplicationUpdate,
    TrackerRequest,
    TrackerResponse,
)
from app.services.codechef import get_codechef_stats
from app.services.github import get_github_stats
from app.services.hackerrank import get_hackerrank_stats
from app.services.leetcode import get_leetcode_stats
from app.services.job_service import is_valid_job_url

router = APIRouter(prefix="/tracker", tags=["Progress & Application Tracker"])

APPLICATION_STATUSES = (
    "Saved",
    "Applied",
    "Interview",
    "Assessment",
    "Offer",
    "Rejected",
    "Withdrawn",
)


def _normalize_url(url: str) -> str:
    return (url or "").strip().rstrip("/").lower()


def _serialize_application(row: JobApplication) -> dict:
    return {
        "id": row.id,
        "job_title": row.job_title,
        "company": row.company,
        "job_url": row.job_url,
        "source": row.source,
        "location": row.location,
        "description": row.description,
        "status": row.status,
        "date_saved": row.date_saved.isoformat() if row.date_saved else None,
        "date_applied": row.date_applied,
        "notes": row.notes or "",
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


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
            index_elements=[CodingProfileSnapshot.platform, CodingProfileSnapshot.username],
            set_={"stats_json": statement.excluded.stats_json, "fetched_at": statement.excluded.fetched_at},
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
    ai_report = run_agent(prompt=prompt, skills=["researcher"])

    return TrackerResponse(
        github=gh,
        leetcode=lc,
        codechef=cc,
        hackerrank=hr,
        ai_analysis=ai_report,
    )


@router.get("/applications")
async def list_applications(
    status: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(JobApplication).order_by(JobApplication.date_saved.desc()))
    all_rows = result.scalars().all()

    counts = {s: 0 for s in APPLICATION_STATUSES}
    for row in all_rows:
        if row.status in counts:
            counts[row.status] += 1

    filtered = all_rows
    if status and status != "All":
        if status not in APPLICATION_STATUSES:
            raise HTTPException(status_code=400, detail=f"Invalid status filter: {status}")
        filtered = [r for r in filtered if r.status == status]

    query_text = (q or "").strip().lower()
    if query_text:
        filtered = [
            r for r in filtered
            if query_text in (
                f"{r.job_title} {r.company} {r.location} {r.source} {r.notes}"
            ).lower()
        ]

    return {
        "applications": [_serialize_application(r) for r in filtered],
        "total": len(filtered),
        "total_all": len(all_rows),
        "counts": counts,
    }


@router.post("/applications", status_code=201)
async def create_application(
    req: JobApplicationCreate,
    db: AsyncSession = Depends(get_db),
):
    if not is_valid_job_url(req.job_url):
        raise HTTPException(
            status_code=400,
            detail="A valid external job posting URL is required to save a job.",
        )

    norm_url = _normalize_url(req.job_url)
    existing_by_url = await db.execute(
        select(JobApplication).where(JobApplication.normalized_url == norm_url)
    )
    if existing_by_url.scalars().first():
        raise HTTPException(
            status_code=409,
            detail="This job is already saved in your Application Tracker.",
        )

    # Also prevent duplicate (title, company) when both are present
    title_l = req.job_title.strip().lower()
    company_l = req.company.strip().lower()
    if company_l:
        existing_all = (await db.execute(select(JobApplication))).scalars().all()
        for row in existing_all:
            if row.job_title.strip().lower() == title_l and row.company.strip().lower() == company_l:
                raise HTTPException(
                    status_code=409,
                    detail="This job is already saved in your Application Tracker.",
                )

    applied_date = req.date_applied
    if req.status == "Applied" and not applied_date:
        applied_date = date.today().isoformat()

    now = datetime.now(timezone.utc)
    record = JobApplication(
        job_title=req.job_title.strip(),
        company=req.company.strip(),
        job_url=req.job_url.strip(),
        normalized_url=norm_url,
        source=req.source.strip(),
        location=req.location.strip(),
        description=(req.description or "").strip(),
        status=req.status,
        date_saved=now,
        date_applied=applied_date,
        notes=(req.notes or "").strip(),
        updated_at=now,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return _serialize_application(record)


@router.patch("/applications/{app_id}")
async def update_application(
    app_id: int,
    req: JobApplicationUpdate,
    db: AsyncSession = Depends(get_db),
):
    record = await db.get(JobApplication, app_id)
    if not record:
        raise HTTPException(status_code=404, detail="Saved job application not found.")

    if req.status is not None:
        record.status = req.status
        if req.status == "Applied" and not record.date_applied and req.date_applied is None:
            record.date_applied = date.today().isoformat()

    if req.date_applied is not None:
        record.date_applied = req.date_applied or None

    if req.notes is not None:
        record.notes = req.notes

    record.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(record)
    return _serialize_application(record)


@router.delete("/applications/{app_id}")
async def delete_application(
    app_id: int,
    db: AsyncSession = Depends(get_db),
):
    record = await db.get(JobApplication, app_id)
    if not record:
        raise HTTPException(status_code=404, detail="Saved job application not found.")
    await db.delete(record)
    await db.commit()
    return {"status": "deleted", "id": app_id}
