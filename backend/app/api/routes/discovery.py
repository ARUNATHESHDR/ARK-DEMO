import asyncio
import json
import logging
import re

import httpx
from bs4 import BeautifulSoup
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes.resume import extract_text_from_upload
from app.core.database import get_db
from app.models.db_models import TailoredResume
from app.models.schemas import DiscoveryRequest, JobSearchRequest, VaultJobSearchRequest
from app.services.web_search import web_search
from app.services.job_service import search_jobs, rank_jobs, match_jobs_to_resume
from app.services.resume_profile import extract_resume_profile, is_error_placeholder

router = APIRouter(prefix="/discover", tags=["Discovery"])
logger = logging.getLogger(__name__)
HACKATHON_PAGE_SIZE = 24
LOCAL_SEARCH_PAGE_COUNT = 5


def _matches_local_hackathon(event: dict, preferred_location: str) -> bool:
    city = preferred_location.split(",", 1)[0].strip().casefold()
    event_location = str(event.get("location") or "").strip().casefold()
    mode = str(event.get("mode") or "").casefold()
    is_in_person = any(
        marker in mode
        for marker in ("in-person", "in person", "onsite", "on-site", "hybrid")
    )
    return bool(city and city in event_location and is_in_person)


def _filter_local_hackathons(events: list, preferred_location: str) -> list:
    if not preferred_location:
        return events
    return [
        event
        for event in events
        if isinstance(event, dict) and _matches_local_hackathon(event, preferred_location)
    ]


def _plain_text(value, limit: int = 280) -> str:
    if not value:
        return ""
    text = BeautifulSoup(str(value), "html.parser").get_text(" ", strip=True)
    return re.sub(r"([₹$€£])\s+", r"\1", text)[:limit]


def _date_range(start, end) -> str:
    start_date = str(start or "").split("T", 1)[0]
    end_date = str(end or "").split("T", 1)[0]
    if start_date and end_date:
        return f"{start_date} - {end_date}"
    if end_date:
        return f"Deadline: {end_date}"
    return start_date or "Check event page"


def _location_part(value) -> str:
    if isinstance(value, dict):
        value = value.get("name")
    if isinstance(value, (str, int, float)):
        return str(value).strip()
    return ""


def _map_devpost_hackathon(item: dict) -> dict:
    themes = [
        str(theme.get("name") or "").strip()
        for theme in (item.get("themes") or [])
        if isinstance(theme, dict) and theme.get("name")
    ]
    displayed_location = item.get("displayed_location")
    if not isinstance(displayed_location, dict):
        displayed_location = {}
    location = str(displayed_location.get("location") or "").strip()
    mode = "Online" if "online" in location.casefold() else (
        "In-person" if location else "Check event page"
    )
    return {
        "name": str(item.get("title") or "").strip()[:120],
        "platform": "Devpost",
        "url": str(item.get("url") or "").strip(),
        "dates": str(item.get("submission_period_dates") or "Check event page"),
        "location": location,
        "mode": mode,
        "prize": _plain_text(item.get("prize_amount"), 80) or "See event page",
        "tags": themes or ["Hackathon"],
        "left": str(item.get("time_left_to_submission") or "View details"),
        "snippet": ", ".join(themes[:5]),
    }


def _map_devfolio_hackathon(hit: dict) -> dict:
    item = hit.get("_source") if isinstance(hit.get("_source"), dict) else hit
    settings = item.get("hackathon_setting") or {}
    if not isinstance(settings, dict):
        settings = {}
    themes = [
        str(theme.get("name") or "").strip()
        for theme in (item.get("themes") or [])
        if isinstance(theme, dict) and theme.get("name")
    ]
    slug = str(item.get("slug") or "").strip()
    url = str(item.get("url") or "").strip()
    if not url and slug:
        url = f"https://devfolio.co/hackathon3/{slug}/overview"
    location_value = item.get("location") or item.get("city") or ""
    location = location_value if isinstance(location_value, str) else ""
    return {
        "name": str(item.get("name") or item.get("title") or "").strip()[:120],
        "platform": "Devfolio",
        "url": url,
        "dates": _date_range(
            settings.get("start_date") or item.get("start_date"),
            settings.get("end_date") or item.get("end_date"),
        ),
        "location": location,
        "mode": "Check event page",
        "prize": "See event page",
        "tags": themes or ["Hackathon"],
        "left": "Open",
        "snippet": ", ".join(themes[:5]),
    }


def _map_unstop_hackathon(item: dict) -> dict:
    address = item.get("address_with_country_logo") or {}
    if not isinstance(address, dict):
        address = {}
    location_parts = []
    for field in ("city", "state", "country"):
        part = _location_part(address.get(field))
        if part:
            location_parts.append(part)
    region = str(item.get("region") or "").casefold()
    if region == "online":
        location, mode = "Online", "Online"
    else:
        location = ", ".join(location_parts)
        mode = "In-person" if region == "offline" else (
            "Hybrid" if region == "hybrid" else "Check event page"
        )

    requirements = item.get("regnRequirements") or {}
    if not isinstance(requirements, dict):
        requirements = {}
    raw_tags = item.get("tags") or []
    raw_skills = item.get("required_skills") or []
    if not isinstance(raw_tags, list):
        raw_tags = []
    if not isinstance(raw_skills, list):
        raw_skills = []
    tags = [
        str(tag.get("name") or tag.get("skill_name") or "").strip()
        for tag in raw_tags + raw_skills
        if isinstance(tag, dict) and (tag.get("name") or tag.get("skill_name"))
    ]
    prize_items = item.get("prizes") or []
    if not isinstance(prize_items, list):
        prize_items = []
    prizes = [
        _plain_text(
            prize.get("name") or prize.get("title") or prize.get("amount"),
            80,
        )
        for prize in prize_items
        if isinstance(prize, dict)
    ]
    url = str(item.get("seo_url") or "").strip()
    if not url:
        public_url = str(item.get("public_url") or "").strip().lstrip("/")
        url = f"https://unstop.com/{public_url}" if public_url else ""

    end_date = item.get("end_date") or requirements.get("end_regn_dt")
    dates = _date_range(item.get("start_date"), end_date)
    return {
        "name": str(item.get("title") or "").strip()[:120],
        "platform": "Unstop",
        "url": url,
        "dates": dates,
        "location": location,
        "mode": mode,
        "prize": ", ".join(prize for prize in prizes if prize) or "See event page",
        "tags": tags[:8] or ["Hackathon"],
        "left": str(item.get("remain_days") or "View details"),
        "snippet": _plain_text(item.get("details")),
    }


async def _fetch_devpost(
    client: httpx.AsyncClient,
    page_count: int = 1,
) -> list:
    events = []
    for page in range(1, page_count + 1):
        response = await client.get(
            "https://devpost.com/api/hackathons",
            params={"page": page, "per_page": HACKATHON_PAGE_SIZE},
        )
        response.raise_for_status()
        payload = response.json()
        items = payload.get("hackathons") if isinstance(payload, dict) else None
        if not isinstance(items, list):
            raise ValueError("Devpost returned an unexpected listings response.")
        if not items:
            break
        events.extend(
            event for item in items
            if isinstance(item, dict)
            for event in [_map_devpost_hackathon(item)]
            if event["name"] and event["url"]
        )
    return events


async def _fetch_devfolio(
    client: httpx.AsyncClient,
    page_count: int = 1,
) -> list:
    events = []
    for page in range(page_count):
        response = await client.post(
            "https://api.devfolio.co/api/search/hackathons",
            json={
                "type": "application_open",
                "from": page * HACKATHON_PAGE_SIZE,
                "size": HACKATHON_PAGE_SIZE,
            },
        )
        response.raise_for_status()
        payload = response.json()
        hits = payload.get("hits", {}).get("hits") if isinstance(payload, dict) else None
        if not isinstance(hits, list):
            raise ValueError("Devfolio returned an unexpected listings response.")
        if not hits:
            break
        events.extend(
            event for hit in hits
            if isinstance(hit, dict)
            for event in [_map_devfolio_hackathon(hit)]
            if event["name"] and event["url"]
        )
    return events


async def _fetch_unstop(
    client: httpx.AsyncClient,
    page_count: int = 1,
) -> list:
    events = []
    for page in range(1, page_count + 1):
        response = await client.get(
            "https://unstop.com/api/public/opportunity/search-result",
            params={
                "opportunity": "hackathons",
                "page": page,
                "per_page": HACKATHON_PAGE_SIZE,
            },
        )
        response.raise_for_status()
        payload = response.json()
        data = payload.get("data") if isinstance(payload, dict) else None
        items = data.get("data") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise ValueError("Unstop returned an unexpected listings response.")
        if not items:
            break
        events.extend(
            event for item in items
            if isinstance(item, dict)
            and str(item.get("regn_open", "1")).casefold() not in {"0", "false", "no"}
            for event in [_map_unstop_hackathon(item)]
            if event["name"] and event["url"]
        )
    return events


async def _fetch_platform(
    platform: str,
    fetcher,
    client: httpx.AsyncClient,
    page_count: int,
) -> tuple:
    try:
        return platform, await fetcher(client, page_count), False
    except (httpx.HTTPError, ValueError, TypeError) as exc:
        logger.warning("Could not fetch %s hackathons directly: %s", platform, exc)
        return platform, [], True


@router.post("/hackathons")
async def find_hackathons(req: DiscoveryRequest):
    location = (req.location or "").strip()[:120]
    topic = req.query.strip()[:120]
    pages_per_source = LOCAL_SEARCH_PAGE_COUNT if location else 1
    events = []
    source_errors = []
    seen_urls = set()
    seen_events = set()

    fetchers = (
        ("Devpost", _fetch_devpost),
        ("Devfolio", _fetch_devfolio),
        ("Unstop", _fetch_unstop),
    )
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(15.0, connect=5.0),
        follow_redirects=True,
        headers={"User-Agent": "ARK-Hackathon-Discovery/1.0"},
    ) as client:
        results = await asyncio.gather(
            *(
                _fetch_platform(platform, fetcher, client, pages_per_source)
                for platform, fetcher in fetchers
            )
        )

    for platform, source_events, unavailable in results:
        if unavailable:
            source_errors.append(platform)
            continue
        for event in source_events:
            searchable_text = " ".join(
                [event["name"], event["snippet"], *event["tags"]]
            ).casefold()
            if topic and topic.casefold() not in searchable_text:
                continue
            if location and not _matches_local_hackathon(event, location):
                continue
            url_key = event["url"].rstrip("/").casefold()
            event_key = (
                platform.casefold(),
                re.sub(r"\W+", " ", event["name"].casefold()).strip(),
                re.sub(r"\W+", " ", event["location"].casefold()).strip(),
            )
            if url_key in seen_urls or event_key in seen_events:
                continue
            seen_urls.add(url_key)
            seen_events.add(event_key)
            events.append(event)

    return {
        "events": events,
        "source_errors": source_errors,
        "search_limit_per_source": HACKATHON_PAGE_SIZE * pages_per_source,
    }


@router.post("/courses")
async def find_courses(req: DiscoveryRequest):
    topic = (req.query or req.aimed_role or "software engineering").strip()[:100]
    platforms = [("Coursera", "coursera.org"), ("Udemy", "udemy.com"), ("freeCodeCamp", "freecodecamp.org")]
    courses, seen = [], set()
    for platform, domain in platforms:
        found = False
        for query in (f"{topic} course site:{domain}", f"{topic} {platform} course"):
            try:
                results = web_search(query, max_results=5)
            except Exception:
                continue
            for result in results or []:
                url = (result.get("url") or "").strip()
                title = (result.get("title") or "").strip()
                if not url or not title or "error" in result or domain not in url.lower() or url in seen:
                    continue
                if "?query=" in url or "/search" in url:
                    continue
                seen.add(url)
                courses.append({"id": f"{platform}-{len(courses)}", "title": title[:90], "platform": platform, "url": url, "q": topic})
                found = True
            if found:
                break
    return {"courses": courses}


@router.post("/jobs")
async def find_jobs(req: JobSearchRequest):
    keyword = req.keyword.strip() or (req.aimed_role or req.query or "").strip()
    try:
        jobs = await search_jobs(
            keyword=keyword,
            location=req.location,
            remote_only=req.remote_only,
            limit=100,
            skills=req.skills,
        )
        if req.skills:
            jobs = await rank_jobs(
                skills=req.skills,
                preferences=req.preferences,
                keyword=keyword,
                limit=req.limit,
                jobs=jobs,
            )
        else:
            jobs = jobs[:max(1, min(req.limit, 100))]
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail="All job listing providers are unavailable.") from exc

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
