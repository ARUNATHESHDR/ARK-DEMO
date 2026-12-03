import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx

from app.core.config import settings

SKILLS_DIR = Path(__file__).resolve().parent / "skills"

# In-memory log of token usage and latency for each agent run.
TOKEN_USAGE_LOG: List[Dict[str, Any]] = []


def load_skills(skill_names: List[str]) -> str:
    parts = []
    for name in skill_names:
        path = SKILLS_DIR / f"{name}.md"
        if path.exists():
            parts.append(path.read_text(encoding="utf-8"))
    return "\n\n---\n\n".join(parts)


def run_agent_with_metrics(
    prompt: str,
    skills: List[str],
    label: str = "agent_run",
) -> Dict[str, Any]:
    """Send one Gemini request and return the response text and usage metrics."""
    if not settings.GEMINI_API_KEY:
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "label": label,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "llm_requests": 0,
            "latency_ms": 0,
            "completed": False,
            "stop_reason": "missing_api_key",
        }
        TOKEN_USAGE_LOG.append(record)
        return {
            "content": "GEMINI_API_KEY is not set in backend/.env.",
            "usage": record,
        }

    system_prompt = load_skills(skills)
    payload = {
        "model": settings.GEMINI_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.3,
        "max_tokens": 2048,
    }

    started = time.perf_counter()
    try:
        with httpx.Client(timeout=30) as http_client:
            response = http_client.post(
                "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.GEMINI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPStatusError as exc:
        response_body = exc.response.text
        try:
            error_data = exc.response.json()
        except ValueError:
            error_message = response_body
        else:
            error_message = response_body
            if isinstance(error_data, dict):
                error = error_data.get("error")
                if isinstance(error, dict):
                    error_message = error.get("message") or response_body
                elif isinstance(error, str):
                    error_message = error
                elif isinstance(error_data.get("message"), str):
                    error_message = error_data["message"]
        if exc.response.status_code == 401:
            error_message = (
                "Gemini rejected GEMINI_API_KEY. Use a valid Gemini API key from "
                "Google AI Studio and confirm it is set in backend/.env. "
                f"Provider detail: {error_message}"
            )
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "label": label,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "llm_requests": 1,
            "latency_ms": latency_ms,
            "completed": False,
            "stop_reason": "provider_error",
        }
        TOKEN_USAGE_LOG.append(record)
        return {
            "content": f"LLM request failed (HTTP {exc.response.status_code}): {error_message}",
            "usage": record,
        }
    except Exception as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "label": label,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "llm_requests": 1,
            "latency_ms": latency_ms,
            "completed": False,
            "stop_reason": "request_error",
        }
        TOKEN_USAGE_LOG.append(record)
        return {"content": f"LLM request failed: {str(exc)}", "usage": record}

    latency_ms = round((time.perf_counter() - started) * 1000, 1)
    usage = data.get("usage") or {}
    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "label": label,
        "prompt_tokens": usage.get("prompt_tokens", 0) or 0,
        "completion_tokens": usage.get("completion_tokens", 0) or 0,
        "total_tokens": usage.get("total_tokens", 0) or 0,
        "llm_requests": 1,
        "latency_ms": latency_ms,
        "completed": True,
        "stop_reason": "final_response",
    }
    TOKEN_USAGE_LOG.append(record)
    content = data["choices"][0]["message"].get("content") or ""
    return {"content": content, "usage": record}


def run_agent(prompt: str, skills: List[str]) -> str:
    return run_agent_with_metrics(prompt=prompt, skills=skills)["content"]
