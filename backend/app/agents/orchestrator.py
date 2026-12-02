import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from app.agents.sandbox import execute_python_code
from app.core.config import settings

SKILLS_DIR = Path(__file__).resolve().parent / "skills"

# In-memory log of token usage per agent run for live Code Mode vs. Standard comparison.
TOKEN_USAGE_LOG: List[Dict[str, Any]] = []
CODE_MODE_ENABLED: bool = False


def set_code_mode_enabled(enabled: bool) -> bool:
    global CODE_MODE_ENABLED
    CODE_MODE_ENABLED = enabled
    return CODE_MODE_ENABLED


def get_code_mode_enabled() -> bool:
    return CODE_MODE_ENABLED

CODE_MODE_SYSTEM_ADDENDUM_PYTHON = """
You have access to **Code Mode** via a single tool: `execute_code`.
Instead of querying APIs directly or dumping massive raw responses into context, write short Python scripts that import from `app.sdk.ark_tools`:
- `get_github_stats(username: str) -> dict`
- `get_leetcode_stats(username: str) -> dict`
- `get_codechef_stats(username: str) -> dict`
- `get_hackerrank_stats(username: str) -> dict`
- `web_search(query: str, max_results: int = 5) -> list[dict]`

ALWAYS execute code to fetch live data rather than making up answers.
In your Python script, filter and aggregate the results, and `print()` only the concise structured outcome.
Prefer one execution call that gathers all required data. If needed, use at most two execution rounds, then respond.
"""

CODE_MODE_SYSTEM_ADDENDUM_JS = """
You have access to **Cloudflare Code Mode** via a single tool: `execute_code` (which runs JavaScript in an isolated Cloudflare Worker).
Write short async **JavaScript** (NOT Python) using the global `arkTools` object and `print(...)`:
- `await arkTools.getGithubStats(username)` -> returns GitHub user JSON
- `await arkTools.getGithubRepos(username)` -> returns array of up to 100 GitHub repos JSON
- `await arkTools.getLeetcodeStats(username)` -> returns LeetCode GraphQL JSON
- `print(JSON.stringify(summary))` -> prints the concise filtered result

Do NOT use Python syntax or `import` statements. Filter and aggregate inside JavaScript and `print()` only the concise outcome.
Prefer one execution call that gathers all required data. If needed, use at most two execution rounds, then respond.
"""

def _code_mode_tools() -> List[Dict[str, Any]]:
    is_cloudflare = bool(settings.CLOUDFLARE_CODEMODE_URL)
    language = "JavaScript" if is_cloudflare else "Python 3"
    runtime = "Cloudflare Worker with arkTools" if is_cloudflare else "local ARK sandbox with app.sdk.ark_tools"
    return [
        {
            "type": "function",
            "function": {
                "name": "execute_code",
                "description": f"Execute {language} code in the {runtime} and return its printed summary.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "code": {
                            "type": "string",
                            "description": f"Valid {language} code using the {runtime} helpers and printing a concise result.",
                        }
                    },
                    "required": ["code"],
                },
            },
        }
    ]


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
    use_code_mode: Optional[bool] = None,
    label: str = "agent_run",
) -> Dict[str, Any]:
    """Run the Gemini agent and return both the response text and accumulated token usage."""
    effective_code_mode = CODE_MODE_ENABLED if use_code_mode is None else use_code_mode
    if not settings.GEMINI_API_KEY:
        return {
            "content": "GEMINI_API_KEY is not set in backend/.env.",
            "usage": {
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "llm_requests": 0,
                "completed": False,
                "stop_reason": "missing_api_key",
                "code_mode": effective_code_mode,
                "label": label,
            },
        }

    system_prompt = load_skills(skills)
    if effective_code_mode:
        addendum = (
            CODE_MODE_SYSTEM_ADDENDUM_JS
            if settings.CLOUDFLARE_CODEMODE_URL
            else CODE_MODE_SYSTEM_ADDENDUM_PYTHON
        )
        system_prompt += "\n\n" + addendum

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": prompt},
    ]

    prompt_tokens = 0
    completion_tokens = 0
    total_tokens = 0
    llm_requests = 0
    tool_rounds = 0
    max_tool_rounds = 5

    max_requests = max_tool_rounds + 1 if effective_code_mode else 1
    for _ in range(max_requests):
        kwargs = {
            "model": settings.GEMINI_MODEL,
            "messages": messages,
            "temperature": 0.3,
            "max_tokens": 2048,
        }
        if effective_code_mode:
            kwargs["tools"] = _code_mode_tools()
            kwargs["tool_choice"] = "auto" if tool_rounds < max_tool_rounds else "none"

        try:
            llm_requests += 1
            with httpx.Client(timeout=30) as http_client:
                resp = http_client.post(
                    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                    headers={
                        "Authorization": f"Bearer {settings.GEMINI_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json=kwargs,
                )
                resp.raise_for_status()
                data = resp.json()
            usage = data.get("usage") or {}
            prompt_tokens += usage.get("prompt_tokens", 0) or 0
            completion_tokens += usage.get("completion_tokens", 0) or 0
            total_tokens += usage.get("total_tokens", 0) or 0
            msg_dict = data["choices"][0]["message"]
            tool_calls = msg_dict.get("tool_calls") or []
            content_text = msg_dict.get("content") or ""
        except httpx.HTTPStatusError as e:
            response_body = e.response.text
            try:
                error_data = e.response.json()
            except ValueError:
                error_message = response_body
            else:
                error_message = response_body
                if isinstance(error_data, dict):
                    error = error_data.get("error")
                    if isinstance(error, dict):
                        message = error.get("message")
                        if isinstance(message, str):
                            error_message = message
                    elif isinstance(error, str):
                        error_message = error
                    elif isinstance(error_data.get("message"), str):
                        error_message = error_data["message"]
            if e.response.status_code == 401:
                error_message = (
                    "Gemini rejected GEMINI_API_KEY. Use a valid Gemini API key from "
                    "Google AI Studio and confirm it is set in backend/.env. "
                    f"Provider detail: {error_message}"
                )
            record = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "label": label,
                "code_mode": effective_code_mode,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
                "llm_requests": llm_requests,
                "completed": False,
                "stop_reason": "provider_error",
            }
            TOKEN_USAGE_LOG.append(record)
            return {"content": f"LLM request failed (HTTP {e.response.status_code}): {error_message}", "usage": record}
        except Exception as e:
            record = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "label": label,
                "code_mode": effective_code_mode,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
                "llm_requests": llm_requests,
                "completed": False,
                "stop_reason": "request_error",
            }
            TOKEN_USAGE_LOG.append(record)
            return {"content": f"LLM request failed: {str(e)}", "usage": record}

        if not tool_calls:
            record = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "label": label,
                "code_mode": effective_code_mode,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
                "llm_requests": llm_requests,
                "completed": True,
                "stop_reason": "final_response",
            }
            TOKEN_USAGE_LOG.append(record)
            return {"content": content_text, "usage": record}

        if not effective_code_mode or tool_rounds >= max_tool_rounds:
            record = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "label": label,
                "code_mode": effective_code_mode,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
                "llm_requests": llm_requests,
                "completed": False,
                "stop_reason": "tool_round_limit",
            }
            TOKEN_USAGE_LOG.append(record)
            return {
                "content": "Agent requested another tool call after the two allowed Code Mode execution rounds.",
                "usage": record,
            }

        tool_rounds += 1
        messages.append(msg_dict)
        for tool_call in tool_calls:
            fn_name = tool_call["function"]["name"] if isinstance(tool_call, dict) else tool_call.function.name
            fn_args = tool_call["function"].get("arguments", "{}") if isinstance(tool_call, dict) else (tool_call.function.arguments or "{}")
            tc_id = tool_call["id"] if isinstance(tool_call, dict) else tool_call.id
            if fn_name in {"execute_code", "execute_python"}:
                args = json.loads(fn_args or "{}")
                code_to_run = args.get("code", "")
                output = execute_python_code(code_to_run)
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "content": output,
                    }
                )
        if tool_rounds >= max_tool_rounds:
            messages.append(
                {
                    "role": "user",
                    "content": (
                        "The Code Mode execution limit has been reached. Do not call or retry tools. "
                        "Return the requested final answer using the results already available, "
                        "and clearly mark any unavailable information."
                    ),
                }
            )

    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "label": label,
        "code_mode": effective_code_mode,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "llm_requests": llm_requests,
        "completed": False,
        "stop_reason": "request_limit",
    }
    TOKEN_USAGE_LOG.append(record)
    return {"content": "Agent reached the Code Mode request limit without a final response.", "usage": record}


def run_agent(prompt: str, skills: List[str], use_code_mode: Optional[bool] = None) -> str:
    return run_agent_with_metrics(prompt=prompt, skills=skills, use_code_mode=use_code_mode)["content"]
