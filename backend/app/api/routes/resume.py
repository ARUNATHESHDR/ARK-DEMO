import io
import json
import re
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.orchestrator import run_agent
from app.core.config import settings
from app.core.database import get_db
from app.models.db_models import TailoredResume
from app.models.schemas import (
    ResumeTailorRequest,
    ResumeTailorResponse,
    SaveTailoredResumeRequest,
    SuggestionItem,
)
from app.services.resume_profile import is_error_placeholder

router = APIRouter(prefix="/resume", tags=["Resume"])


def parse_and_tailor(aimed_role: str, target_company: str, resume_text: str, github_username: str = "", leetcode_username: str = "", job_description=""):
    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="GROQ_API_KEY is not set in backend/.env. Configure it before tailoring and saving a resume to Tailored Vault.",
        )

    use_code_mode = bool((github_username or "").strip() or (leetcode_username or "").strip())

    prompt = f"""
You are an elite Senior Staff SWE (20+ years experience).
Tailor the candidate's uploaded resume for the role: "{aimed_role}" at target company: "{target_company or 'Top Tech'}".
Candidate GitHub: {github_username or 'None'}
Candidate LeetCode: {leetcode_username or 'None'}
Job Description:
{job_description}

Candidate Uploaded Resume:
{resume_text}

Task:
1. Parse the resume's existing content.
2. Produce tailored suggestions and a full tailored resume draft in strict JSON format.

Return ONLY a valid JSON object (no markdown fences, pure JSON):
{{
  "summary_original": "first 1-2 sentences of their current summary or a concise snapshot from their text",
  "summary_tailored": "action-oriented, quantified summary highlighting role fit",
  "matched_skills": ["Skill1", "Skill2"],
  "added_skills": ["Skill3", "Skill4"],
  "skill_gaps": ["Gap1", "Gap2"],
  "bullet_improvements": [
    {{"before": "original bullet found in resume", "after": "quantified impact bullet"}}
  ],
  "suggestions": [
    {{"id": "summary", "title": "Lead with targeted summary", "why": "Explanation", "course": false}},
    {{"id": "skills", "title": "Include modern toolchain", "why": "Explanation", "course": false}},
    {{"id": "design", "title": "Strengthen Architecture gaps", "why": "Explanation", "course": true}}
  ],
  "full_tailored_text": "The entire tailored resume formatted cleanly in markdown."
}}
"""
    raw_output = run_agent(
        prompt=prompt,
        skills=["resume_tailor", "researcher"],
        use_code_mode=use_code_mode,
    )

    if is_error_placeholder(raw_output):
        raise HTTPException(
            status_code=502,
            detail=f"Resume tailoring agent failed instead of generating Markdown: {raw_output}",
        )

    json_match = re.search(r"\{.*\}", raw_output, re.DOTALL)
    data = {}
    if json_match:
        try:
            data = json.loads(json_match.group(0))
        except Exception:
            pass

    if not data or not (data.get("full_tailored_text") or "").strip():
        if not raw_output.strip() or is_error_placeholder(raw_output):
            raise HTTPException(
                status_code=502,
                detail="Resume tailoring agent returned empty or invalid output instead of Markdown.",
            )

    summary_orig = data.get("summary_original") or resume_text[:120] + "..."
    summary_tail = data.get("summary_tailored") or f"Results-driven engineer focused on {aimed_role} with strong problem solving."
    matched_skills = data.get("matched_skills") or []
    added_skills = data.get("added_skills") or []
    skill_gaps = data.get("skill_gaps") or []
    bullet_imp = data.get("bullet_improvements") or []
    suggestions = [
        SuggestionItem(**s) for s in data.get("suggestions", [
            {"id": "summary", "title": "Lead with targeted summary", "why": f"Directly position yourself for {aimed_role}.", "course": False},
        ])
    ]
    full_text = data.get("full_tailored_text") or raw_output

    return {
        "summary_original": summary_orig,
        "summary_tailored": summary_tail,
        "matched_skills": matched_skills,
        "added_skills": added_skills,
        "skill_gaps": skill_gaps,
        "bullet_improvements": bullet_imp,
        "suggestions": suggestions,
        "full_tailored_text": full_text,
    }


@router.post("/tailor", response_model=ResumeTailorResponse)
async def tailor_resume(req: ResumeTailorRequest, db: AsyncSession = Depends(get_db)):
    result = parse_and_tailor(
        aimed_role=req.aimed_role,
        target_company=req.target_company or "",
        resume_text=req.resume_text,
        github_username=req.github_username or "",
        leetcode_username=req.leetcode_username or "",
        job_description=req.job_description or "",
    )

    record = TailoredResume(
        aimed_role=req.aimed_role,
        target_company=req.target_company or "",
        original_resume=req.resume_text,
        tailored_json=json.dumps({
            "summary_original": result["summary_original"],
            "summary_tailored": result["summary_tailored"],
            "matched_skills": result["matched_skills"],
            "added_skills": result["added_skills"],
            "skill_gaps": result["skill_gaps"],
            "bullet_improvements": result["bullet_improvements"],
            "suggestions": [s.model_dump() for s in result["suggestions"]],
            "full_tailored_text": result["full_tailored_text"],
        }),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return ResumeTailorResponse(
        id=record.id,
        aimed_role=record.aimed_role,
        summary_original=result["summary_original"],
        summary_tailored=result["summary_tailored"],
        matched_skills=result["matched_skills"],
        added_skills=result["added_skills"],
        skill_gaps=result["skill_gaps"],
        bullet_improvements=result["bullet_improvements"],
        suggestions=result["suggestions"],
        full_tailored_text=result["full_tailored_text"],
    )


def extract_text_from_upload(filename: str, contents: bytes, pdf_only: bool = False) -> str:
    """Extract readable text from an uploaded resume file (PDF or plain text)."""
    lower_name = (filename or "").lower()
    extracted_text = ""

    if lower_name.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(contents))
            for page in reader.pages:
                extracted_text += (page.extract_text() or "") + "\n"
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Could not parse PDF: {str(e)}")
    elif pdf_only and not lower_name.endswith(".txt"):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please upload your original resume as a PDF file.",
        )
    else:
        extracted_text = contents.decode("utf-8", errors="ignore")

    if not extracted_text.strip():
        raise HTTPException(
            status_code=400,
            detail="The uploaded file contained no selectable text. If this is a scanned PDF, please upload a text-based PDF.",
        )
    return extracted_text


@router.post("/upload")
async def upload_resume_file(
    file: UploadFile = File(...),
    aimed_role: str = Form("Software Engineer"),
    target_company: str = Form(""),
    github_username: str = Form(""),
    leetcode_username: str = Form(""),
    db: AsyncSession = Depends(get_db),
):
    contents = await file.read()
    extracted_text = extract_text_from_upload(file.filename or "", contents)

    # Auto-extract GitHub handle from resume if not explicitly passed
    if not github_username:
        gh_match = re.search(r"github\.com/([a-zA-Z0-9_\-]+)", extracted_text, re.IGNORECASE)
        if gh_match:
            github_username = gh_match.group(1).strip()

    # Auto-extract LeetCode handle from resume if not explicitly passed
    if not leetcode_username:
        lc_match = re.search(r"leetcode\.com/(?:u/)?([a-zA-Z0-9_\-]+)", extracted_text, re.IGNORECASE)
        if lc_match:
            leetcode_username = lc_match.group(1).strip()

    result = parse_and_tailor(
        aimed_role=aimed_role,
        target_company=target_company,
        resume_text=extracted_text,
        github_username=github_username,
        leetcode_username=leetcode_username,
    )

    record = TailoredResume(
        aimed_role=aimed_role,
        target_company=target_company,
        original_resume=extracted_text,
        tailored_json=json.dumps({
            "summary_original": result["summary_original"],
            "summary_tailored": result["summary_tailored"],
            "matched_skills": result["matched_skills"],
            "added_skills": result["added_skills"],
            "skill_gaps": result["skill_gaps"],
            "bullet_improvements": result["bullet_improvements"],
            "suggestions": [s.model_dump() for s in result["suggestions"]],
            "full_tailored_text": result["full_tailored_text"],
        }),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return {
        "id": record.id,
        "aimed_role": record.aimed_role,
        "extracted_text": extracted_text,
        **result,
    }


@router.get("/history")
async def get_resume_history(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(TailoredResume).order_by(TailoredResume.created_at.desc()))
    rows = result.scalars().all()
    history = []
    for r in rows:
        try:
            parsed = json.loads(r.tailored_json) if r.tailored_json else {}
        except Exception:
            parsed = {}
        if not isinstance(parsed, dict):
            parsed = {}
        full_md = parsed.get("full_tailored_text")
        has_valid_markdown = isinstance(full_md, str) and bool(full_md.strip()) and not is_error_placeholder(full_md)
        history.append({
            "id": r.id,
            "aimed_role": r.aimed_role,
            "target_company": r.target_company,
            "created_at": r.created_at.isoformat(),
            "has_valid_markdown": has_valid_markdown,
            **parsed,
        })
    return history


@router.post("/save")
async def save_custom_tailored_resume(req: SaveTailoredResumeRequest, db: AsyncSession = Depends(get_db)):
    if is_error_placeholder(req.tailored_text):
        raise HTTPException(
            status_code=400,
            detail="Cannot save empty or error-placeholder text as a Tailored Vault Markdown resume.",
        )
    record = TailoredResume(
        aimed_role=req.aimed_role,
        target_company=req.target_company or "",
        original_resume="Custom Tailored Version",
        tailored_json=json.dumps({
            "full_tailored_text": req.tailored_text,
            "applied_edits": req.applied_edits or "",
            "summary_tailored": req.tailored_text[:200] + "...",
            "matched_skills": [],
            "added_skills": [],
            "skill_gaps": [],
            "bullet_improvements": [],
            "suggestions": [],
        }),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return {"status": "saved", "id": record.id}


@router.delete("/{resume_id}")
async def delete_resume(resume_id: int, db: AsyncSession = Depends(get_db)):
    record = await db.get(TailoredResume, resume_id)
    if not record:
        raise HTTPException(status_code=404, detail="Resume not found")
    await db.delete(record)
    await db.commit()
    return {"status": "deleted", "id": resume_id}

