import json
import os
import re
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter
from pydantic import BaseModel

load_dotenv()

router = APIRouter(prefix="/api/whackiest", tags=["whackiest"])

CATEGORIES = {
    "whack": "New features",
    "unbreak": "Bug fixes",
    "polish": "UI/UX improvements",
    "brainwave": "AI/ML implementations",
    "experiment": "Experiments and prototypes",
    "blueprint": "Architecture and refactoring",
    "scribble": "Documentation",
    "tune": "Performance improvements",
    "checkpoint": "Testing and validation",
}


class SimulateRequest(BaseModel):
    files: str
    diff: str


@router.post("/simulate")
async def simulate_whackiest(req: SimulateRequest):
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key or api_key.startswith("your-"):
        return {
            "prefix": "whack",
            "description": "update project files",
            "secondary": [],
            "readme_update": "<!-- WHACKIEST:START -->\n- Set GEMINI_API_KEY in backend/.env to enable live LLM simulation.\n<!-- WHACKIEST:END -->",
            "source": "fallback",
        }

    repo_root = Path(__file__).resolve().parents[4]
    readme_path = repo_root / "README.md"
    readme_excerpt = ""
    if readme_path.exists():
        readme_excerpt = readme_path.read_text(encoding="utf-8", errors="replace")[:3000]

    categories_str = "\n".join(f"- {k}: {v}" for k, v in CATEGORIES.items())
    prompt = f"""You are the wHACKiest repository assistant.
Given the simulated staged git diff below, do two things:
1. Segment all changes across the files by their wHACKiest commit convention type. For each segment, output the prefix, the files in that segment, a concise imperative description (max 60 chars, no trailing period), and the exact git commit command (`git add <files> && git commit -m "<prefix>: <description>"`).
2. Generate an updated Markdown snippet to place between `<!-- WHACKIEST:START -->` and `<!-- WHACKIEST:END -->` in README.md reflecting these changes.

wHACKiest Commit Convention:
{categories_str}

Staged files:
{req.files}

Git diff:
{req.diff[:4000]}

Current README.md excerpt:
{readme_excerpt}

Respond ONLY with valid JSON (no markdown fences):
{{
  "commits": [
    {{
      "prefix": "<one of the 9 prefixes>",
      "files": "<space-separated file paths>",
      "description": "<concise imperative description>",
      "command": "git add <files> && git commit -m \\"<prefix>: <description>\\""
    }}
  ],
  "readme_update": "<!-- WHACKIEST:START -->\\n...markdown...\\n<!-- WHACKIEST:END -->"
}}"""

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.25, "responseMimeType": "application/json"},
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()

    text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    parsed = json.loads(text)

    raw_commits = parsed.get("commits") or []
    commits = []
    for c in raw_commits:
        p = str(c.get("prefix", "whack")).lower().strip()
        if p not in CATEGORIES:
            p = "whack"
        f_list = str(c.get("files", req.files)).strip()
        desc = str(c.get("description", "update repository")).strip().rstrip(".")
        cmd = str(c.get("command") or f'git add {f_list} && git commit -m "{p}: {desc}"').strip()
        commits.append({"prefix": p, "files": f_list, "description": desc, "command": cmd})

    if not commits:
        commits.append({
            "prefix": "whack",
            "files": req.files,
            "description": "update repository",
            "command": f'git add {req.files} && git commit -m "whack: update repository"',
        })

    readme_update = str(parsed.get("readme_update", "")).strip()

    return {
        "commits": commits,
        "readme_update": readme_update,
        "source": "gemini-3.5-flash-lite",
    }
