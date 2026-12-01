from mcp.server.fastmcp import FastMCP
from sources import fetch_himalayas, fetch_arbeitnow, fetch_jobicy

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
            job.get("company", "") + " " +
            job.get("description", "")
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
    preferences: list[str] = [],
    keyword: str = "",
    limit: int = 20
):
    """Rank jobs by skill matches, title relevance and preferences."""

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
async def get_job_details(job_url: str):
    """Return the URL of the job listing for detailed verification."""

    return {
        "job_url": job_url,
        "message": "Open the original job listing to verify requirements and application details."
    }


if __name__ == "__main__":
    mcp.run(transport="stdio")