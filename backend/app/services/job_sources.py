import httpx
import re
from html import unescape

def clean_html(text):
    text = re.sub(r"<[^>]+>", " ", text)
    text = unescape(text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()

async def fetch_himalayas():
    jobs = []

    async with httpx.AsyncClient(timeout=20) as client:
        try:
            response = await client.get("https://himalayas.app/jobs/api")
            response.raise_for_status()

            data = response.json()

            if isinstance(data, dict):
                data = data.get("jobs", [])

            if not isinstance(data, list):
                return jobs

            for job in data:
                if not isinstance(job, dict):
                    continue

                jobs.append({
                    "title": job.get("title", ""),
                    "company": job.get("companyName", job.get("company", "")),
                    "location": job.get("location", ""),
                    "description": clean_html(job.get("description", "")),
                    "url": job.get("url", ""),
                    "source": "Himalayas",
                    "remote": job.get("remote", False)
                })

        except Exception as e:
            print(f"Himalayas error: {e}")

    return jobs

async def fetch_arbeitnow():
    jobs = []

    async with httpx.AsyncClient(timeout=20) as client:
        try:
            response = await client.get("https://www.arbeitnow.com/api/job-board-api")
            response.raise_for_status()

            data = response.json().get("data", [])

            for job in data:
                jobs.append({
                    "title": job.get("title", ""),
                    "company": job.get("company_name", ""),
                    "location": job.get("location", ""),
                    "description": clean_html(job.get("description", "")),
                    "url": job.get("url", ""),
                    "source": "Arbeitnow",
                    "remote": job.get("remote", False)
                })

        except Exception as e:
            print(f"Arbeitnow error: {e}")

    return jobs


async def fetch_jobicy():
    jobs = []

    async with httpx.AsyncClient(timeout=20) as client:
        try:
            response = await client.get("https://jobicy.com/api/v2/remote-jobs")
            response.raise_for_status()

            data = response.json().get("jobs", [])

            for job in data:
                jobs.append({
                    "title": job.get("jobTitle", ""),
                    "company": job.get("companyName", ""),
                    "location": job.get("jobGeo", ""),
                    "description": clean_html(job.get("jobDescription", "")),
                    "url": job.get("url", ""),
                    "source": "Jobicy",
                    "remote": True
                })

        except Exception as e:
            print(f"Jobicy error: {e}")

    return jobs
