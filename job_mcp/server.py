from mcp.server.fastmcp import FastMCP
from sources import fetch_himalayas, fetch_arbeitnow, fetch_jobicy
import re

mcp = FastMCP("Ark Job Finder")


async def get_all_jobs():
    jobs = []
    jobs.extend(await fetch_himalayas())
    jobs.extend(await fetch_arbeitnow())
    jobs.extend(await fetch_jobicy())

    # Deduplicate
    unique = {}
    for job in jobs:
        key = (
            job["title"].lower().strip(),
            job["company"].lower().strip()
        )
        unique[key] = job

    return list(unique.values())


@mcp.tool()
async def search_jobs(
    keyword: str = "",
    location: str = "",
    remote_only: bool = False,
    limit: int = 20
):
    """Search and filter jobs across multiple job boards."""

    jobs = await get_all_jobs()
    filtered = []

    for job in jobs:
        searchable = (
            job.get("title", "") + " " +
            job.get("company", "")
        ).lower()

        if keyword and keyword.lower() not in searchable:
            continue

        if location and location.lower() not in job.get("location", "").lower():
            continue

        if remote_only and not job.get("remote", False):
            continue

        filtered.append(job)

    return filtered[:max(1, min(limit, 100))]


@mcp.tool()
async def rank_jobs(
    skills: list[str],
    preferences: list[str] | None = None,
    keyword: str = "",
    limit: int = 20
):
    """Rank jobs by skill matches, title relevance and preferences."""

    preferences = preferences or []

    jobs = await get_all_jobs()
    ranked = []

    for job in jobs:
        title = job.get("title", "").lower()
        description = job.get("description", "").lower()
        location = job.get("location", "").lower()
        company = job.get("company", "").lower()
        remote = job.get("remote", False)

        text = f"{title} {description} {company}".lower()

        # Skill matching
        matched_skills = [
            skill for skill in skills
            if skill.lower() in text
        ]

        skill_score = (
            len(matched_skills) / len(skills) * 50
            if skills else 0
        )

        # Job title relevance
        title_score = 30 if keyword and keyword.lower() in title else 0

        # Preference matching
        matched_preferences = []
        preference_score = 0

        for preference in preferences:
            pref = preference.lower()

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

        total_score = min(
            skill_score + title_score + preference_score,
            100
        )

        ranked.append({
            **job,
            "match_score": round(total_score, 2),
            "matched_skills": matched_skills,
            "matched_preferences": matched_preferences
        })

    ranked.sort(key=lambda job: job["match_score"], reverse=True)

    return ranked[:max(1, min(limit, 100))]


@mcp.tool()
async def match_jobs_from_resume(
    resume_text: str,
    preferences: list[str] | None = None,
    target_roles: list[str] | None = None,
    keyword: str = "",
    limit: int = 20
):
    """Match jobs to a resume using skills, role relevance and preferences."""

    preferences = preferences or []
    target_roles = target_roles or []

    skill_database = [
        "Python", "Java", "C", "C++", "JavaScript", "SQL",
        "Pandas", "NumPy", "Excel", "Power BI", "Tableau",
        "Machine Learning", "Deep Learning", "Data Analysis",
        "Data Science", "HTML", "CSS", "React", "Node.js",
        "FastAPI", "Flask", "Git", "AWS", "Azure",
        "Docker", "Statistics", "TensorFlow", "PyTorch",
        "Communication", "Leadership", "Project Management",
        "Marketing", "Sales", "Financial Analysis", "Research",
        "Graphic Design", "UI/UX", "Figma", "SEO",
        "Content Writing", "Customer Support", "Business Analysis"
    ]

    # Related role titles
    role_aliases = {
        "Product Manager": [
            "product manager",
            "associate product manager",
            "product intern",
            "product analyst"
        ],
        "Data Analyst": [
            "data analyst",
            "business intelligence analyst",
            "bi analyst",
            "analytics analyst"
        ],
        "Business Analyst": [
            "business analyst",
            "business operations analyst"
        ],
        "Data Scientist": [
            "data scientist",
            "applied scientist"
        ],
        "Software Developer": [
            "software developer",
            "software engineer",
            "developer"
        ],
        "AI Engineer": [
            "ai engineer",
            "artificial intelligence engineer",
            "machine learning engineer"
        ],
        "UX Designer": [
            "ux designer",
            "ui designer",
            "product designer"
        ],
        "Marketing": [
            "marketing intern",
            "marketing analyst",
            "digital marketer"
        ]
    }

    def contains_skill(text, skill):
        return bool(re.search(
            rf"(?<![a-zA-Z0-9]){re.escape(skill)}(?![a-zA-Z0-9])",
            text,
            re.IGNORECASE
        ))

    # Extract skills from resume
    extracted_skills = [
        skill for skill in skill_database
        if contains_skill(resume_text, skill)
    ]

    if not extracted_skills:
        return {
            "message": "No recognizable skills found in the resume.",
            "extracted_skills": [],
            "jobs": []
        }

    jobs = await get_all_jobs()
    ranked = []

    role_targets = target_roles or ([keyword] if keyword else [])

    for job in jobs:
        title = job.get("title", "")
        company = job.get("company", "")
        description = job.get("description", "")
        location = job.get("location", "")
        remote = job.get("remote", False)

        job_text = f"{title} {company} {description}"
        title_text = title.lower()

        # Match resume skills
        matched_skills = [
            skill for skill in extracted_skills
            if contains_skill(job_text, skill)
        ]

        missing_skills = [
            skill for skill in extracted_skills
            if skill not in matched_skills
        ]

        # Skill score: maximum 60
        skill_score = (
            len(matched_skills) / len(extracted_skills) * 60
        )

        # Role relevance: maximum 25
        matched_roles = []

        for role in role_targets:
            aliases = role_aliases.get(
                role,
                [role.lower()]
            )

            if any(alias.lower() in title_text for alias in aliases):
                matched_roles.append(role)

        role_score = 25 if matched_roles else 0

        # Preference score: maximum 15
        matched_preferences = []
        preference_score = 0

        for preference in preferences:
            pref = preference.lower()

            if pref == "remote" and remote:
                matched_preferences.append(preference)
                preference_score += 15

            elif pref in location.lower():
                matched_preferences.append(preference)
                preference_score += 10

            elif pref in title.lower() or pref in company.lower():
                matched_preferences.append(preference)
                preference_score += 5

        preference_score = min(preference_score, 15)

        total_score = round(
            skill_score + role_score + preference_score, 2
        )

        ranked.append({
            **job,
            "match_score": total_score,
            "skill_score": round(skill_score, 2),
            "role_score": role_score,
            "preference_score": preference_score,
            "matched_skills": matched_skills,
            "resume_skills_not_found_in_listing": missing_skills,
            "matched_roles": matched_roles,
            "matched_preferences": matched_preferences
        })

    ranked.sort(
        key=lambda job: job["match_score"],
        reverse=True
    )

    return {
        "extracted_skills": extracted_skills,
        "total_skills_found": len(extracted_skills),
        "jobs": ranked[:max(1, min(limit, 100))]
    }


@mcp.tool()
async def get_job_details(job_url: str):
    """Check listing reachability and detect possible expired jobs."""

    import httpx
    import re
    from urllib.parse import urlparse

    parsed = urlparse(job_url)

    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return {
            "job_url": job_url,
            "verified": False,
            "job_status": "invalid_url",
            "message": "Invalid URL."
        }

    hostname = parsed.hostname.lower()

    if hostname == "localhost" or hostname.endswith(".localhost"):
        return {
            "job_url": job_url,
            "verified": False,
            "job_status": "blocked",
            "message": "Local URLs are not allowed."
        }

    try:
        async with httpx.AsyncClient(
            timeout=10,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0"}
        ) as client:

            response = await client.get(
                job_url,
                headers={"Range": "bytes=0-200000"}
            )

            status_code = response.status_code
            final_url = str(response.url)

            if not 200 <= status_code < 400:
                return {
                    "job_url": job_url,
                    "final_url": final_url,
                    "verified": False,
                    "job_status": "unreachable",
                    "status_code": status_code,
                    "message": "The listing page could not be accessed."
                }

            html = response.text[:200000].lower()

            text = re.sub(r"<[^>]+>", " ", html)
            text = re.sub(r"\s+", " ", text)

            expired_phrases = [
                "job is no longer available",
                "this job is no longer available",
                "position has been filled",
                "position is filled",
                "no longer accepting applications",
                "job has expired",
                "this job has expired",
                "listing has expired",
                "vacancy is closed",
                "applications are closed",
                "role has been closed",
                "job posting has been removed"
            ]

            matched_phrase = next(
                (phrase for phrase in expired_phrases if phrase in text),
                None
            )

            if matched_phrase:
                job_status = "likely_expired"
                message = f"Expired signal detected: '{matched_phrase}'."

            elif any(
                marker in final_url.lower()
                for marker in [
                    "/jobs/",
                    "/job/",
                    "/careers/"
                ]
            ):
                job_status = "unknown"
                message = (
                    "Page is reachable. No clear expiry signal found."
                )

            else:
                job_status = "unknown"
                message = (
                    "Page is reachable, but job status could not be confirmed."
                )

            return {
                "job_url": job_url,
                "final_url": final_url,
                "verified": True,
                "status_code": status_code,
                "job_status": job_status,
                "message": message
            }

    except httpx.TimeoutException:
        return {
            "job_url": job_url,
            "verified": False,
            "job_status": "timeout",
            "message": "The request timed out."
        }

    except httpx.RequestError as e:
        return {
            "job_url": job_url,
            "verified": False,
            "job_status": "request_failed",
            "message": str(e)
        }
@mcp.tool()
async def prepare_application(
    job_title: str,
    company: str,
    job_description: str,
    resume_text: str
):
    """Prepare a structured application checklist for a job."""

    import re

    words = re.findall(r"[a-zA-Z0-9+#.]+", job_description.lower())
    resume_lower = resume_text.lower()

    # Extract unique meaningful keywords
    stop_words = {
        "the", "and", "for", "with", "this", "that", "from",
        "you", "your", "are", "our", "their", "will", "have",
        "has", "was", "were", "been", "who", "what", "when",
        "where", "how", "all", "any", "can", "able", "into",
        "about", "job", "role", "work", "working", "team",
        "responsibilities", "requirements", "experience",
        "years", "strong", "good", "must", "plus", "using"
    }

    keywords = list(dict.fromkeys(
        word for word in words
        if len(word) > 2 and word not in stop_words
    ))

    matched = [
        word for word in keywords
        if word in resume_lower
    ]

    missing = [
        word for word in keywords
        if word not in resume_lower
    ]

    return {
        "job_title": job_title,
        "company": company,
        "matched_keywords": matched[:30],
        "potential_missing_keywords": missing[:30],
        "application_checklist": [
            "Review job-specific resume tailoring",
            "Verify resume claims and experience",
            "Review cover letter if required",
            "Check application questions",
            "Review application details before submission"
        ],
        "submission_requires_user_approval": True
    }

import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).parent / "applications.db"

def init_application_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS applications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            job_title TEXT NOT NULL,
            company TEXT NOT NULL,
            job_url TEXT UNIQUE NOT NULL,
            status TEXT NOT NULL DEFAULT 'saved',
            notes TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()


init_application_db()


@mcp.tool()
async def save_application(
    job_title: str,
    company: str,
    job_url: str,
    notes: str = ""
):
    """Save a job listing to the application tracker."""

    conn = sqlite3.connect(DB_PATH)

    try:
        cursor = conn.execute("""
            INSERT OR IGNORE INTO applications
            (job_title, company, job_url, notes)
            VALUES (?, ?, ?, ?)
        """, (job_title, company, job_url, notes))

        conn.commit()

        if cursor.rowcount == 0:
            existing = conn.execute(
                "SELECT id FROM applications WHERE job_url = ?",
                (job_url,)
            ).fetchone()

            return {
                "success": True,
                "message": "This job is already saved.",
                "application_id": existing[0] if existing else None,
                "duplicate": True
            }

        return {
            "success": True,
            "message": "Job saved successfully.",
            "application_id": cursor.lastrowid,
            "duplicate": False
        }

    finally:
        conn.close()


@mcp.tool()
async def update_application_status(
    application_id: int,
    status: str,
    notes: str = ""
):
    """Update the status of a tracked application."""

    allowed_statuses = [
        "saved",
        "applied",
        "interview",
        "rejected",
        "offer",
        "withdrawn"
    ]

    status = status.lower().strip()

    if status not in allowed_statuses:
        return {
            "success": False,
            "message": "Invalid status.",
            "allowed_statuses": allowed_statuses
        }

    conn = sqlite3.connect(DB_PATH)

    try:
        cursor = conn.execute("""
            UPDATE applications
            SET status = ?,
                notes = CASE WHEN ? = '' THEN notes ELSE ? END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (status, notes, notes, application_id))

        conn.commit()

        if cursor.rowcount == 0:
            return {
                "success": False,
                "message": "Application not found."
            }

        return {
            "success": True,
            "application_id": application_id,
            "status": status,
            "message": "Application status updated."
        }

    finally:
        conn.close()


@mcp.tool()
async def list_applications(status: str = ""):
    """List saved job applications, optionally filtered by status."""

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    try:
        if status:
            rows = conn.execute("""
                SELECT * FROM applications
                WHERE status = ?
                ORDER BY updated_at DESC
            """, (status.lower().strip(),)).fetchall()
        else:
            rows = conn.execute("""
                SELECT * FROM applications
                ORDER BY updated_at DESC
            """).fetchall()

        applications = [dict(row) for row in rows]

        return {
            "success": True,
            "total": len(applications),
            "applications": applications
        }

    finally:
        conn.close()
if __name__ == "__main__":
    mcp.run(transport="stdio")