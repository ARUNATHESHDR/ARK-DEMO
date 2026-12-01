import json
import re
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from app.agents.orchestrator import run_agent
from app.api.routes.resume import extract_text_from_upload
from app.core.database import get_db
from app.models.db_models import TailoredResume
from app.models.schemas import DiscoveryRequest, JobSearchRequest, VaultJobSearchRequest
from app.sdk.ark_tools import web_search
from app.services.job_service import search_jobs, rank_jobs, match_jobs_to_resume
from app.services.resume_profile import extract_resume_profile, is_error_placeholder

router = APIRouter(prefix="/discover", tags=["Discovery"])


@router.post("/hackathons")
async def find_hackathons(req: DiscoveryRequest):
    query_str = f"upcoming hackathons 2026 {req.query} Devpost Devfolio Unstop"
    raw_results = web_search(query_str, max_results=8)

    prompt = f"""
Given these real web search results for upcoming hackathons:
{json.dumps(raw_results)}

Format the most relevant hackathons into a JSON array of events:
[
  {{
    "name": "Hackathon Name",
    "platform": "Devpost | Devfolio | Unstop | Other",
    "url": "https://...",
    "dates": "e.g. Dec 2026 or Spring 2027",
    "mode": "Online or In-person City",
    "prize": "Prize amount or Perks",
    "tags": ["AI/ML", "Web3", "Open Theme"],
    "left": "e.g. 15 days left or Upcoming"
  }}
]
Return ONLY a valid JSON array.
"""
    structured = run_agent(prompt=prompt, skills=["researcher"], use_code_mode=False)
    try:
        match = re.search(r"\[.*\]", structured, re.DOTALL)
        if match:
            return {"events": json.loads(match.group(0))}
    except Exception:
        pass

    events = []
    for r in raw_results:
        if not r.get("title") or "error" in r:
            continue
        platform = "Devpost" if "devpost" in r.get("url", "").lower() else ("Devfolio" if "devfolio" in r.get("url", "").lower() else "Unstop")
        events.append({
            "name": r.get("title", "Hackathon").split(" - ")[0][:40],
            "platform": platform,
            "url": r.get("url", "#"),
            "dates": "Upcoming 2026-2027",
            "mode": "Online",
            "prize": "Prizes & Grants",
            "tags": ["Open Source", "Tech"],
            "left": "Open Now",
        })
    return {"events": events}


@router.post("/courses")
async def find_courses(req: DiscoveryRequest):
    query_str = f"best courses and certifications {req.aimed_role or req.query} Coursera Udemy freeCodeCamp"
    raw_results = web_search(query_str, max_results=8)

    prompt = f"""
Given these real web search results for courses/certifications:
{json.dumps(raw_results)}

Format into a JSON array of course objects:
[
  {{
    "id": "course-id",
    "title": "Clear Course Title",
    "platform": "Coursera | Udemy | freeCodeCamp | edX",
    "url": "https://...",
    "hours": 20,
    "level": "Beginner | Intermediate | Advanced",
    "q": "search term"
  }}
]
Return ONLY a valid JSON array.
"""
    structured = run_agent(prompt=prompt, skills=["researcher"], use_code_mode=False)
    try:
        match = re.search(r"\[.*\]", structured, re.DOTALL)
        if match:
            return {"courses": json.loads(match.group(0))}
    except Exception:
        pass

    courses = []
    for idx, r in enumerate(raw_results):
        if not r.get("title") or "error" in r:
            continue
        p = "Coursera" if "coursera" in r.get("url", "").lower() else ("freeCodeCamp" if "freecodecamp" in r.get("url", "").lower() else "Udemy")
        courses.append({
            "id": f"c_{idx}",
            "title": r.get("title", "Course")[:50],
            "platform": p,
            "url": r.get("url", "#"),
            "hours": 15 + (idx * 5),
            "level": "Intermediate",
            "q": req.query,
        })
    return {"courses": courses}


@router.post("/jobs")
async def find_jobs(req: JobSearchRequest):
    jobs = await search_jobs(
        keyword=req.keyword,
        location=req.location,
        remote_only=req.remote_only,
        limit=100,
        skills=req.skills,
    )

    if req.skills and req.preferences:
        jobs = await rank_jobs(
            skills=req.skills,
            preferences=req.preferences,
            keyword=req.keyword,
            limit=req.limit,
            jobs=jobs,
        )
    else:
        jobs = jobs[:max(1, min(req.limit, 100))]

    return {"jobs": jobs, "total": len(jobs)}


async def _discover_jobs_for_resume_text(
    resume_text: str,
    location: str = "",
    remote_only: bool = False,
    limit: int = 20,
    empty_message: str = "No recognizable technical skills or role keywords were found in the uploaded resume.",
):
    profile = extract_resume_profile(resume_text)

    if not profile["technical_skills"] and not profile["keywords"]:
        return {
            "profile": profile,
            "jobs": [],
            "total": 0,
            "message": empty_message,
        }

    jobs = await match_jobs_to_resume(
        profile=profile,
        location=location,
        remote_only=remote_only,
        limit=limit,
        resume_text=resume_text,
    )
    return {"profile": profile, "jobs": jobs, "total": len(jobs)}


@router.post("/jobs/from-resume")
async def find_jobs_from_resume(
    file: UploadFile = File(...),
    location: str = Form(""),
    remote_only: bool = Form(False),
    limit: int = Form(20),
):
    contents = await file.read()
    extracted_text = extract_text_from_upload(file.filename or "", contents, pdf_only=True)
    return await _discover_jobs_for_resume_text(
        resume_text=extracted_text,
        location=location,
        remote_only=remote_only,
        limit=limit,
    )


@router.post("/jobs/from-vault")
async def find_jobs_from_vault(
    req: VaultJobSearchRequest,
    db: AsyncSession = Depends(get_db),
):
    record = await db.get(TailoredResume, req.resume_id)
    if not record:
        raise HTTPException(status_code=404, detail="Saved resume not found in Tailored Vault.")

    try:
        parsed = json.loads(record.tailored_json) if record.tailored_json else {}
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Saved Tailored Vault resume data is malformed and cannot be parsed.",
        )

    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=400,
            detail="Saved Tailored Vault resume data is malformed and cannot be parsed.",
        )

    markdown_text = parsed.get("full_tailored_text")
    if not isinstance(markdown_text, str) or not markdown_text.strip():
        raise HTTPException(
            status_code=400,
            detail="The selected Tailored Vault resume has no saved Markdown content.",
        )

    if is_error_placeholder(markdown_text):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Tailored Vault entry #{record.id} contains a saved tailoring error placeholder "
                f"({markdown_text.strip()[:80]}) instead of resume Markdown content. "
                "Configure GROQ_API_KEY in backend/.env and generate a new tailored resume, or select a valid Vault entry."
            ),
        )

    result = await _discover_jobs_for_resume_text(
        resume_text=markdown_text,
        location=req.location,
        remote_only=req.remote_only,
        limit=req.limit,
        empty_message="No recognizable technical skills or role keywords were found in the selected Tailored Vault resume.",
    )
    return {
        "vault_resume": {
            "id": record.id,
            "aimed_role": record.aimed_role,
            "target_company": record.target_company,
            "created_at": record.created_at.isoformat(),
        },
        **result,
    }
