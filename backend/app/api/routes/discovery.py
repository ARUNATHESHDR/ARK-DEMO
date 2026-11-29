import json
import re
from fastapi import APIRouter
from app.agents.orchestrator import run_agent
from app.models.schemas import DiscoveryRequest
from app.sdk.ark_tools import web_search

router = APIRouter(prefix="/discover", tags=["Discovery"])


@router.post("/hackathons")
async def find_hackathons(req: DiscoveryRequest):
    query_str = f"upcoming hackathons 2026 {req.query} Devpost Devfolio Unstop"
    raw_results = web_search(query_str, max_results=8)

    # Use LLM to structure real web findings into clean event cards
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

    # Fallback to direct search results mapping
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
async def find_jobs(req: DiscoveryRequest):
    query_str = f"hiring software engineer {req.aimed_role or req.query} jobs careers"
    raw_results = web_search(query_str, max_results=8)
    return {"jobs": raw_results}
