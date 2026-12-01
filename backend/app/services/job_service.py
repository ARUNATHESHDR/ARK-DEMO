import asyncio
import logging
import re
from urllib.parse import urlparse

from app.services.job_sources import fetch_himalayas, fetch_arbeitnow, fetch_jobicy
from app.services.resume_profile import (
    DOMAIN_KEYWORDS,
    PROGRAMMING_LANGUAGES,
    TOOLS_AND_TECHNOLOGIES,
    _match_catalog,
    extract_skill_evidence,
)

logger = logging.getLogger(__name__)

SOURCE_HOMEPAGES = {
    "himalayas.app",
    "www.himalayas.app",
    "arbeitnow.com",
    "www.arbeitnow.com",
    "jobicy.com",
    "www.jobicy.com",
}


def is_valid_job_url(url: str) -> bool:
    """Return True if URL is an external http(s) link pointing to a specific posting (not a bare homepage)."""
    if not url or not isinstance(url, str):
        return False
    raw = url.strip()
    try:
        parsed = urlparse(raw)
    except Exception:
        return False

    if parsed.scheme not in ("http", "https"):
        return False

    host = (parsed.netloc or "").lower()
    if not host or host.startswith("localhost") or host.startswith("127.0.0.1"):
        return False

    path = (parsed.path or "").strip("/")
    if not path and not parsed.query:
        return False

    if host in SOURCE_HOMEPAGES and not path and not parsed.query:
        return False

    return True


def _contains_term(term: str, text: str) -> bool:
    """Match a skill or keyword using safe token boundaries (handles C++, C#, .NET, Node.js)."""
    cleaned = (term or "").strip()
    if not cleaned:
        return False
    pattern = rf"(?<![a-z0-9_]){re.escape(cleaned.lower())}(?![a-z0-9_])"
    return bool(re.search(pattern, text.lower()))


async def get_all_jobs():
    results = await asyncio.gather(
        fetch_himalayas(),
        fetch_arbeitnow(),
        fetch_jobicy(),
        return_exceptions=True,
    )

    failures = [res for res in results if isinstance(res, Exception)]
    if failures and len(failures) < len(results):
        logger.warning("Some job providers failed: %s", failures)

    jobs = []
    for res in results:
        if isinstance(res, list):
            jobs.extend(res)

    if not jobs and failures:
        raise RuntimeError("All external job sources failed.") from failures[0]

    unique = {}
    for job in jobs:
        if not is_valid_job_url(job.get("url", "")):
            continue
        key = (
            job.get("title", "").lower().strip(),
            job.get("company", "").lower().strip(),
        )
        unique[key] = job

    return list(unique.values())


def _extract_job_requirements(job: dict) -> dict:
    """Extract factual requirements and metadata present in a job listing."""
    title = job.get("title") or ""
    description = job.get("description") or ""
    loc = job.get("location") or ""
    combined = f"{title}\n{description}"

    langs = _match_catalog(combined, PROGRAMMING_LANGUAGES, case_sensitive_names={"Go", "R", "C"})
    tools = _match_catalog(combined, TOOLS_AND_TECHNOLOGIES)
    job_skills = []
    seen = set()
    for item in langs + tools:
        k = item.lower()
        if k not in seen:
            seen.add(k)
            job_skills.append(item)

    job_domains = _match_catalog(combined, DOMAIN_KEYWORDS)

    # Extract explicit years/seniority only when stated
    exp_req = None
    years_match = re.search(
        r"\b(\d+\s*(?:\+|to|-|–)?\s*\d*\s*years?(?:\s+of)?(?:\s+[a-z]+){0,3}\s+experience)\b",
        description,
        re.IGNORECASE,
    )
    if years_match:
        exp_req = years_match.group(1).strip()
    else:
        level_match = re.search(
            r"\b(intern(?:ship)?|entry[- ]level|junior|mid[- ]level|senior|staff|principal|lead)\b",
            title,
            re.IGNORECASE,
        )
        if level_match:
            exp_req = f"Title indicates {level_match.group(1)} level"

    # Extract explicit education requirement only when stated
    edu_req = None
    edu_match = re.search(
        r"([^.\n]*\b(?:bachelor(?:'s)?|master(?:'s)?|ph\.?d\.?|b\.?s\.?|m\.?s\.?|b\.?tech|degree)\b[^.\n]*)",
        description,
        re.IGNORECASE,
    )
    if edu_match:
        edu_req = re.sub(r"\s+", " ", edu_match.group(1)).strip()[:180]

    # Work mode detection
    loc_and_text = f"{loc} {title} {description}".lower()
    if job.get("remote") or re.search(r"\bremote\b", loc_and_text):
        if re.search(r"\bhybrid\b", loc_and_text):
            work_mode = "Hybrid / Remote"
        else:
            work_mode = "Remote"
    elif re.search(r"\bhybrid\b", loc_and_text):
        work_mode = "Hybrid"
    elif re.search(r"\b(?:on-?site|in[- ]office|in[- ]person)\b", loc_and_text):
        work_mode = "Onsite"
    else:
        work_mode = "Not specified"

    return {
        "job_skills": job_skills,
        "job_domains": job_domains,
        "experience_req": exp_req,
        "education_req": edu_req,
        "work_mode": work_mode,
        "has_description": len(description.strip()) >= 30,
    }


def build_job_match_breakdown(
    job: dict,
    overall_score=None,
    matched_explicit=None,
    matched_inferred=None,
    profile: dict | None = None,
    resume_text: str = "",
    search_terms=None,
    requested_location: str = "",
    remote_only: bool = False,
) -> dict:
    """Build a factual, non-invented breakdown for a single job listing."""
    reqs = _extract_job_requirements(job)
    explicit = list(matched_explicit or [])
    inferred = list(matched_inferred or [])
    has_resume = profile is not None

    explicit_lower = {s.lower() for s in explicit}
    inferred_lower = {s.lower() for s in inferred}
    resume_skill_lower = {s.lower() for s in (profile.get("technical_skills", []) if profile else [])}

    if has_resume:
        missing_skills = [
            s for s in reqs["job_skills"]
            if s.lower() not in explicit_lower and s.lower() not in resume_skill_lower
        ]
        missing_note = (
            "No additional technical skills from the job listing were missing from your resume."
            if not missing_skills and reqs["job_skills"]
            else (
                "No specific technical requirements detected in the job listing."
                if not reqs["job_skills"]
                else None
            )
        )
        evidence = extract_skill_evidence(resume_text, explicit + inferred)
        evidence_note = (
            None
            if evidence
            else "Matched skills were detected in your resume, though no detailed line snippets were extracted."
        )
    else:
        # Keyword-only mode: do not invent resume evidence or claim skills are missing from a resume
        missing_skills = [
            s for s in reqs["job_skills"]
            if s.lower() not in explicit_lower and s.lower() not in inferred_lower
        ]
        missing_note = (
            "Upload a PDF or select a Tailored Vault resume to verify these listing skills against your profile."
            if missing_skills
            else (
                "No additional technical skills detected in the job listing."
                if reqs["has_description"]
                else "Limited job description provided; requirements could not be fully extracted."
            )
        )
        evidence = []
        evidence_note = "No resume provided for this search. Upload a PDF or select a Tailored Vault resume to see supporting experience and project evidence."

    # Role relevance
    title = job.get("title") or "Untitled Role"
    if has_resume:
        exp_lines = profile.get("experience") or []
        proj_lines = profile.get("projects") or []
        aligned_items = []
        role_terms = explicit + inferred + reqs["job_domains"]
        for item in exp_lines + proj_lines:
            if any(_contains_term(t, item) for t in role_terms):
                aligned_items.append(item)
        if not aligned_items:
            aligned_items = (exp_lines[:1] + proj_lines[:1])

        if len(explicit) >= 3 or (len(explicit) >= 1 and any(_contains_term(t, title) for t in explicit + inferred)):
            rel_level = "High"
        elif explicit or inferred:
            rel_level = "Moderate"
        else:
            rel_level = "Limited data"

        if explicit or inferred:
            domain_part = f" across {', '.join(reqs['job_domains'])}" if reqs["job_domains"] else ""
            rel_summary = f"Aligns with {len(explicit)} explicit skill(s){domain_part} for '{title}'."
        else:
            rel_summary = f"Limited overlap detected with '{title}' based on available listing text."
    else:
        aligned_items = []
        terms = search_terms or []
        title_hits = [t for t in terms if _contains_term(t, title)]
        if title_hits:
            rel_level = "High"
            rel_summary = f"Job title '{title}' directly matches searched term(s): {', '.join(title_hits)}."
        elif explicit:
            rel_level = "Moderate"
            rel_summary = f"Listing text matches searched term(s): {', '.join(explicit)}."
        else:
            rel_level = "Limited data"
            rel_summary = "Matched via location/remote filter without keyword scoring."

    # Education / Experience compatibility (never penalize missing listing info)
    cand_exp = (profile.get("experience") or [])[:2] if profile else []
    cand_edu = (profile.get("education") or [])[:2] if profile else []
    job_exp_req = reqs["experience_req"] or "Not specified in listing"
    job_edu_req = reqs["education_req"] or "Not specified in listing"

    if not has_resume:
        edu_exp_assessment = "No resume uploaded; candidate experience and education were not evaluated."
    elif reqs["experience_req"] is None and reqs["education_req"] is None:
        edu_exp_assessment = "Job listing does not specify formal education or years-of-experience requirements (no penalty applied)."
    else:
        parts = []
        if reqs["experience_req"]:
            parts.append(
                "Candidate experience bullets available for review against listing requirement."
                if cand_exp
                else "Listing mentions experience level; no separate Experience section was extracted from the resume."
            )
        if reqs["education_req"]:
            parts.append(
                "Candidate education details available for review against degree requirement."
                if cand_edu
                else "Listing mentions education; no separate Education section was extracted from the resume."
            )
        edu_exp_assessment = " ".join(parts)

    # Location compatibility
    job_loc = (job.get("location") or "").strip()
    req_loc = (requested_location or "").strip()
    work_mode = reqs["work_mode"]

    if remote_only:
        loc_status = "Compatible" if (job.get("remote") or work_mode.startswith("Remote") or "remote" in work_mode.lower()) else "Check location"
        loc_note = f"Listing work mode is {work_mode} against your Remote-only filter."
    elif req_loc:
        if job_loc and req_loc.lower() in job_loc.lower():
            loc_status = "Compatible"
            loc_note = f"Listing location '{job_loc}' matches your filter '{req_loc}'."
        elif not job_loc and work_mode == "Remote":
            loc_status = "Compatible"
            loc_note = f"Listing is Remote; requested location '{req_loc}'."
        elif not job_loc:
            loc_status = "Not specified"
            loc_note = f"Listing does not specify a location; requested '{req_loc}'."
        else:
            loc_status = "Check location"
            loc_note = f"Listing specifies '{job_loc}' while filter is '{req_loc}'."
    else:
        if not job_loc and work_mode == "Not specified":
            loc_status = "Not specified"
            loc_note = "Location and work mode are not specified in the job listing."
        else:
            loc_status = "Compatible"
            loc_note = f"Listing reports {job_loc or 'unspecified city'} ({work_mode}); no location restriction set."

    return {
        "overall_score": overall_score,
        "score_source": "resume_match" if has_resume else ("keyword_search" if overall_score is not None else "none"),
        "description_available": reqs["has_description"],
        "matched_skills": {
            "explicit": explicit,
            "inferred": inferred,
            "source": "resume" if has_resume else "search_query",
        },
        "missing_skills": missing_skills,
        "missing_skills_note": missing_note,
        "evidence": evidence,
        "evidence_note": evidence_note,
        "role_relevance": {
            "level": rel_level,
            "summary": rel_summary,
            "aligned_items": aligned_items[:3],
            "job_domains": reqs["job_domains"],
        },
        "education_experience": {
            "job_experience_req": job_exp_req,
            "job_education_req": job_edu_req,
            "candidate_experience": cand_exp,
            "candidate_education": cand_edu,
            "assessment": edu_exp_assessment,
        },
        "location_compatibility": {
            "job_location": job_loc or "Not specified",
            "work_mode": work_mode,
            "requested_location": req_loc or "Any",
            "remote_only": bool(remote_only),
            "status": loc_status,
            "note": loc_note,
        },
    }


def parse_search_terms(keyword: str = "", skills=None) -> list[str]:
    """Parse comma-separated keywords and explicit skill list into deduplicated search terms."""
    raw_terms = []
    kw_text = (keyword or "").strip()
    if kw_text:
        if "," in kw_text:
            raw_terms.extend(part.strip() for part in kw_text.split(","))
        else:
            raw_terms.append(kw_text)

    for skill in skills or []:
        if isinstance(skill, str) and skill.strip():
            raw_terms.append(skill.strip())

    terms = []
    seen = set()
    for term in raw_terms:
        key = term.lower()
        if term and key not in seen:
            seen.add(key)
            terms.append(term)
    return terms


async def search_jobs(keyword="", location="", remote_only=False, limit=20, skills=None):
    jobs = await get_all_jobs()
    filtered = []
    terms = parse_search_terms(keyword, skills)
    loc = (location or "").strip().lower()

    for job in jobs:
        if loc and loc not in job.get("location", "").lower():
            continue

        if remote_only and not job.get("remote", False):
            continue

        if not terms:
            breakdown = build_job_match_breakdown(
                job=job,
                overall_score=None,
                matched_explicit=[],
                matched_inferred=[],
                profile=None,
                search_terms=[],
                requested_location=location,
                remote_only=remote_only,
            )
            filtered.append({**job, "match_breakdown": breakdown})
            continue

        title = job.get("title", "")
        company = job.get("company", "")
        description = job.get("description", "")
        job_location = job.get("location", "")
        source = job.get("source", "")
        searchable = f"{title} {company} {description} {job_location} {source}"

        matched_terms = [t for t in terms if _contains_term(t, searchable)]
        if not matched_terms:
            continue

        title_matches = [t for t in terms if _contains_term(t, title)]
        coverage_score = (len(matched_terms) / len(terms)) * 70
        title_score = (len(title_matches) / len(terms)) * 30
        match_score = round(min(coverage_score + title_score, 100), 2)

        breakdown = build_job_match_breakdown(
            job=job,
            overall_score=match_score,
            matched_explicit=matched_terms,
            matched_inferred=[],
            profile=None,
            search_terms=terms,
            requested_location=location,
            remote_only=remote_only,
        )

        filtered.append({
            **job,
            "_matched_count": len(matched_terms),
            "_title_count": len(title_matches),
            "match_score": match_score,
            "matched_skills": matched_terms,
            "match_breakdown": breakdown,
        })

    if terms:
        filtered.sort(
            key=lambda j: (j["_matched_count"], j["_title_count"], j["match_score"]),
            reverse=True,
        )
        for job in filtered:
            job.pop("_matched_count", None)
            job.pop("_title_count", None)

    return filtered[:max(1, min(limit, 100))]


async def rank_jobs(skills, preferences=None, keyword="", limit=20, jobs=None):
    preferences = preferences or []

    if jobs is None:
        jobs = await get_all_jobs()

    ranked = []
    clean_skills = [s.strip() for s in skills if s and s.strip()]

    for job in jobs:
        title = job.get("title", "").lower()
        description = job.get("description", "").lower()
        location = job.get("location", "").lower()
        company = job.get("company", "").lower()
        remote = job.get("remote", False)

        text = f"{title} {description} {company}"

        matched_skills = [
            skill for skill in clean_skills
            if _contains_term(skill, text)
        ]

        skill_score = (
            len(matched_skills) / len(clean_skills) * 50
            if clean_skills else 0
        )

        title_score = 30 if keyword and keyword.lower() in title else 0

        matched_preferences = []
        preference_score = 0

        for preference in preferences:
            pref = preference.lower().strip()
            if not pref:
                continue

            if pref == "remote" and remote:
                matched_preferences.append(preference)
                preference_score += 10
            elif pref in location or pref in title or pref in company:
                matched_preferences.append(preference)
                preference_score += 10
            elif pref in description:
                matched_preferences.append(preference)
                preference_score += 5

        preference_score = min(preference_score, 20)
        total_score = min(skill_score + title_score + preference_score, 100)

        rounded_score = round(total_score, 2)
        breakdown = job.get("match_breakdown") or build_job_match_breakdown(
            job=job,
            overall_score=rounded_score,
            matched_explicit=matched_skills,
            matched_inferred=[],
            profile=None,
            search_terms=clean_skills,
        )
        breakdown = {**breakdown, "overall_score": rounded_score}

        ranked.append({
            **job,
            "match_score": rounded_score,
            "matched_skills": matched_skills,
            "matched_preferences": matched_preferences,
            "match_breakdown": breakdown,
        })

    ranked.sort(key=lambda job: job["match_score"], reverse=True)
    return ranked[:max(1, min(limit, 100))]


async def match_jobs_to_resume(
    profile: dict,
    location: str = "",
    remote_only: bool = False,
    limit: int = 20,
    jobs=None,
    resume_text: str = "",
):
    """Rank live jobs against an extracted resume profile without fabricating listings."""
    if jobs is None:
        jobs = await get_all_jobs()

    skills = [s for s in profile.get("technical_skills", []) if s and s.strip()]
    keywords = [k for k in profile.get("keywords", []) if k and k.strip()]
    loc = (location or "").strip().lower()

    ranked = []
    for job in jobs:
        if loc and loc not in job.get("location", "").lower():
            continue
        if remote_only and not job.get("remote", False):
            continue

        title = job.get("title", "")
        description = job.get("description", "")
        text = f"{title} {description}"

        matched_skills = [s for s in skills if _contains_term(s, text)]
        matched_title_terms = [k for k in keywords if _contains_term(k, title)]
        matched_keywords = [k for k in keywords if _contains_term(k, text)]

        if not matched_skills and not matched_keywords:
            continue

        # Score out of 100: skill coverage (up to 65), title relevance (up to 25), keyword density (up to 10)
        skill_denom = max(min(len(skills), 8), 1)
        skill_score = min(len(matched_skills) / skill_denom, 1.0) * 65
        title_score = min(len(matched_title_terms) * 12.5, 25)
        kw_score = min(len(matched_keywords) * 2.5, 10)
        total_score = round(min(skill_score + title_score + kw_score, 100), 2)
        inferred_keywords = [k for k in matched_keywords if k not in matched_skills][:6]

        breakdown = build_job_match_breakdown(
            job=job,
            overall_score=total_score,
            matched_explicit=matched_skills,
            matched_inferred=inferred_keywords,
            profile=profile,
            resume_text=resume_text,
            requested_location=location,
            remote_only=remote_only,
        )

        ranked.append({
            **job,
            "match_score": total_score,
            "matched_skills": matched_skills,
            "matched_keywords": inferred_keywords,
            "match_breakdown": breakdown,
        })

    ranked.sort(
        key=lambda j: (j["match_score"], len(j["matched_skills"])),
        reverse=True,
    )
    return ranked[:max(1, min(limit, 100))]
