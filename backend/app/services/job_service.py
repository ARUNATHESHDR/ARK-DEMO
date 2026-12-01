import asyncio
import logging
import re
from urllib.parse import urlparse

from app.services.job_sources import fetch_himalayas, fetch_arbeitnow, fetch_jobicy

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

    jobs = []
    failures = []
    for res in results:
        if isinstance(res, list):
            jobs.extend(res)
        elif isinstance(res, Exception):
            failures.append(res)
        elif isinstance(res, BaseException):
            raise res

    if failures and len(failures) == len(results):
        raise RuntimeError("All external job sources failed.") from failures[0]
    if failures:
        logger.warning(
            "%d external job source(s) failed; returning available listings: %s",
            len(failures),
            "; ".join(str(error) for error in failures),
        )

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


async def search_jobs(keyword="", location="", remote_only=False, limit=20):
    jobs = await get_all_jobs()
    filtered = []
    kw = (keyword or "").strip().lower()
    loc = (location or "").strip().lower()

    for job in jobs:
        searchable = (
            job.get("title", "") + " " +
            job.get("company", "") + " " +
            job.get("description", "")
        ).lower()

        if kw and kw not in searchable:
            continue

        if loc and loc not in job.get("location", "").lower():
            continue

        if remote_only and not job.get("remote", False):
            continue

        filtered.append(job)

    if kw:
        # Prefer jobs where the keyword appears in the title over description-only matches
        filtered.sort(key=lambda j: (kw in j.get("title", "").lower()), reverse=True)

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

        ranked.append({
            **job,
            "match_score": round(total_score, 2),
            "matched_skills": matched_skills,
            "matched_preferences": matched_preferences,
        })

    ranked.sort(key=lambda job: job["match_score"], reverse=True)
    return ranked[:max(1, min(limit, 100))]


async def match_jobs_to_resume(
    profile: dict,
    location: str = "",
    remote_only: bool = False,
    limit: int = 20,
    jobs=None,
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

        ranked.append({
            **job,
            "match_score": total_score,
            "matched_skills": matched_skills,
            "matched_keywords": [k for k in matched_keywords if k not in matched_skills][:6],
        })

    ranked.sort(
        key=lambda j: (j["match_score"], len(j["matched_skills"])),
        reverse=True,
    )
    return ranked[:max(1, min(limit, 100))]
