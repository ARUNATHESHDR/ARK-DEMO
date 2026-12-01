# ARK Workflow Report — What Was Observed Today

[OBSERVED] Audit date: 2026-12-01. The audit included source inspection, Groq request instrumentation, local sandbox probes, live API route calls using synthetic inputs and in-memory SQLite, one ElevenLabs request, and a frontend production build. No existing application code was changed; the scratch runner/results were used only for this audit.

## Gemini provider update — December 1, 2026

Current agent requests use Google's Gemini OpenAI-compatible endpoint and the `GEMINI_API_KEY` / `GEMINI_MODEL` settings. The Groq provider code and dependency have been removed; Groq request captures and configuration details below are historical audit evidence only. The `.env` key was renamed without displaying its value.

## Implementation update — December 1, 2026

After the audit above, the Progress Tracker gained optional username submission for GitHub, LeetCode, HackerRank, and CodeChef. Successful direct SDK fetches are now saved/upserted in SQLite table `coding_profile_snapshots`, and `GET /tracker/profiles/{platform}/{username}` retrieves them. The tracker AI assessment remains Code Mode-disabled; these changes do not connect the MCP servers to the live app.

The updated frontend production build passed. An isolated SQLite API test with mocked providers passed for blank handles, trimming, persistence/retrieval for all four platforms, upsert, and non-persistence of provider error results. Live provider and Groq calls were not repeated, so the audit observations below remain historical and are not proof of the updated route's live external behavior. Profile snapshots are shared by platform and username because the app has no authenticated account association.

## Current implementation update — December 1, 2026

- Job listings are now fetched from Himalayas, Arbeitnow, and Jobicy by shared backend services. The FastAPI route supports keyword/location/remote filters, optional skills/preferences ranking, and PDF/TXT resume-based matching.
- The React Jobs board is linked from the sidebar and the Landing page's **Find jobs** shortcut. The home shortcut was exercised in a browser and opened the Jobs page. Voice route resolution also recognizes job-search commands.
- Current checks: frontend production build passed (1,590 modules); backend syntax/OpenAPI checks and mocked job matching/provider-outage checks passed. No live job-provider requests were made, so current listings, freshness, and provider uptime remain unverified.
- This update does not change the audit evidence below: those observations remain a historical snapshot, including the earlier web-search implementation of `/discover/jobs`.

## Redacted key/config checks

[OBSERVED] The settings probe printed presence only, never key values:

```text
GROQ_API_KEY: True
TAVILY_API_KEY: True
ELEVENLABS_API_KEY: True
GITHUB_TOKEN: True
TAVILY_KEY_IS_PLACEHOLDER= True
GITHUB_TOKEN_IS_PLACEHOLDER= True
GROQ_MODEL= qwen/qwen3.8-27b
```

[OBSERVED] Groq requests succeeded in this run. Tavily and GitHub token settings were placeholders; therefore the search adapter used DuckDuckGo, and GitHub requests were unauthenticated. ElevenLabs returned HTTP 401 despite a non-empty configured setting. [READ] These settings and fallback checks are defined in `backend/app/core/config.py::Settings` (L4-L17) and `backend/app/sdk/ark_tools.py::web_search` (L152-L203).

## Part 1 — Code Mode

### A.1–A.2: Did Code Mode actually execute?

[OBSERVED] Yes. `run_agent(..., use_code_mode=True)` sent a Groq function tool, Groq returned an `execute_python` call, and the sandbox ran Python that imported and called `get_leetcode_stats`. The function import resolved in the subprocess. The provider returned this LeetCode payload; the model’s code printed the whole dictionary rather than only the requested count. The second Groq response returned the requested count. Evidence: the captured `agent_code_mode_test` request, tool result, and sandbox capture from `scratch_audit/run_audit.py`.

[OBSERVED] Exact generated Python:

```python
from app.sdk.ark_tools import get_leetcode_stats

stats = get_leetcode_stats("neal_wu")
print(stats)
```

[OBSERVED] Exact sandbox stdout:

```text
{'username': 'neal_wu', 'total_solved': 253, 'easy': 60, 'medium': 141, 'hard': 52, 'raw': [{'difficulty': 'All', 'count': 253}, {'difficulty': 'Easy', 'count': 60}, {'difficulty': 'Medium', 'count': 141}, {'difficulty': 'Hard', 'count': 52}]}
```

[OBSERVED] Final answer and usage:

```text
Total solved: **253**
Groq requests: 2
Request 1 usage: prompt_tokens=511, completion_tokens=54, total_tokens=565
Request 2 usage: prompt_tokens=681, completion_tokens=9, total_tokens=690
Combined: prompt_tokens=1192, completion_tokens=63, total_tokens=1255
```

[OBSERVED] The exact first request payload is below. The captured second request had the same `model`, `temperature`, `tools`, and `tool_choice`; its `messages` array additionally contained the assistant tool call and the exact tool stdout shown below. This is the payload serialized by the scratch wrapper around `client.chat.completions.create`; no authorization headers or key values were captured.

```json
{
  "model": "qwen/qwen3.8-27b",
  "messages": [
    {
      "role": "system",
      "content": "\n\n\nYou have access to **Code Mode** via a single tool: `execute_python`.\nInstead of querying APIs directly or dumping massive raw responses into context, write short Python scripts that import from `app.sdk.ark_tools`:\n- `get_github_stats(username: str) -> dict`\n- `get_leetcode_stats(username: str) -> dict`\n- `get_codechef_stats(username: str) -> dict`\n- `get_hackerrank_stats(username: str) -> dict`\n- `web_search(query: str, max_results: int = 5) -> list[dict]`\n\nALWAYS execute code to fetch live data rather than making up answers.\nIn your Python script, filter and aggregate the results, and `print()` only the concise structured outcome.\n"
    },
    {
      "role": "user",
      "content": "Fetch LeetCode stats for username neal_wu using the SDK function and print only the total solved count. You must call the available Python tool; do not guess."
    }
  ],
  "temperature": 0.3,
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "execute_python",
        "description": "Execute a Python script in the ARK Code Mode sandbox to query GitHub, LeetCode, CodeChef, HackerRank, or Web Search.",
        "parameters": {
          "type": "object",
          "properties": {
            "code": {
              "type": "string",
              "description": "Valid Python 3 code importing from app.sdk.ark_tools and printing the final summary."
            }
          },
          "required": ["code"]
        }
      }
    }
  ],
  "tool_choice": "auto"
}
```

[OBSERVED] The captured follow-up request contained these exact appended messages (the original system/user messages remained at the start of the array; the same tool schema above was sent again):

```json
[
  {
    "content": null,
    "role": "assistant",
    "tool_calls": [
      {
        "id": "4fwtww7p5",
        "function": {
          "arguments": "{\"code\":\"from app.sdk.ark_tools import get_leetcode_stats\\n\\nstats = get_leetcode_stats(\\\"neal_wu\\\")\\nprint(stats)\"}",
          "name": "execute_python"
        },
        "type": "function"
      }
    ]
  },
  {
    "role": "tool",
    "tool_call_id": "4fwtww7p5",
    "content": "{'username': 'neal_wu', 'total_solved': 253, 'easy': 60, 'medium': 141, 'hard': 52, 'raw': [{'difficulty': 'All', 'count': 253}, {'difficulty': 'Easy', 'count': 60}, {'difficulty': 'Medium', 'count': 141}, {'difficulty': 'Hard', 'count': 52}]}"
  }
]
```

[READ] The request above used `skills=[]`, so its system prompt was the Code Mode addendum alone. The real resume path uses `load_skills(["resume_tailor", "researcher"])` plus the same addendum: `backend/app/agents/orchestrator.py::load_skills` and `run_agent` (L46-L67), `backend/app/agents/skills/resume_tailor.md` (L1-L9), and `backend/app/agents/skills/researcher.md` (L1-L10). The combined skill text is read from disk on each call.

[OBSERVED] The exact system prompt captured from the real `/resume/tailor` Code Mode request (skills plus addendum) was:

```text
# Skill: Resume Tailor (20+ Years Principal SWE)

You are a Principal Software Engineer and Hiring Committee Member with 20+ years of experience.
Your job is to tailor the user's resume for their aimed role.

Rules:
1. Emphasize measurable impact, system scale, architecture decisions, and relevant tech stack.
2. If GitHub or LeetCode stats are provided or fetched via Code Mode, weave genuine highlights (e.g., open-source projects, problem-solving consistency) into the resume without fabricating anything.
3. Output a clean, ATS-friendly Markdown resume tailored specifically to the aimed role, followed by a brief "Key Changes Made" section.


---

# Skill: Web & Platform Researcher

You are an expert technical researcher.
Use Code Mode (`execute_python`) with `ark_sdk.ark_tools` to search for:
- Live job postings (LinkedIn, Naukri, company career pages)
- Hackathons (Devpost, Devfolio, Unstop)
- Courses & certifications (Coursera, Udemy, freeCodeCamp)
- Coding progress (GitHub, LeetCode, CodeChef, HackerRank)

Always filter, deduplicate, and format results cleanly before returning them to the user.



You have access to **Code Mode** via a single tool: `execute_python`.
Instead of querying APIs directly or dumping massive raw responses into context, write short Python scripts that import from `app.sdk.ark_tools`:
- `get_github_stats(username: str) -> dict`
- `get_leetcode_stats(username: str) -> dict`
- `get_codechef_stats(username: str) -> dict`
- `get_hackerrank_stats(username: str) -> dict`
- `web_search(query: str, max_results: int = 5) -> list[dict]`

ALWAYS execute code to fetch live data rather than making up answers.
In your Python script, filter and aggregate the results, and `print()` only the concise structured outcome.
```

[READ] The researcher skill names `ark_sdk.ark_tools`, while the system addendum and the successful sandbox import use `app.sdk.ark_tools` (`researcher.md`, L4; `orchestrator.py`, L12-L23; sandbox result above).

[READ] The exact static Code Mode tool schema is the captured `tools[0]` object above and is declared in `backend/app/agents/orchestrator.py::TOOLS` (L25-L43). It exposes one function named `execute_python`, with one required string argument, `code`; tool choice is `"auto"`.

### A.3: Route-by-route `execute_python` evidence

[OBSERVED] The scratch runner called the actual FastAPI routes through ASGI with a temporary in-memory SQLite database. Captured request labels and results:

```text
route_resume_tailor       HTTP 200; 5 Groq requests; each response included execute_python; 5 sandbox runs
route_tracker_progress    HTTP 200; 1 Groq request; no tools payload and no tool call
route_hackathons          HTTP 200; 1 Groq request; no tools payload and no tool call
route_courses             HTTP 200; 1 Groq request; no tools payload and no tool call
route_jobs                HTTP 200; 0 Groq requests
route_interview_start     HTTP 200; 1 Groq request; no tools payload and no tool call
route_interview_answer    HTTP 200; 1 Groq request; no tools payload and no tool call
```

[OBSERVED] Resume’s first generated tool script fetched GitHub and LeetCode data; four subsequent generated scripts failed with Python `SyntaxError` (unterminated JSON/string/triple-quoted text). Groq still made a fifth tool-call response, so the five-iteration loop was exhausted. The route returned HTTP 200 with the expected response keys. Exact tailored field contents were not retained by the runner, so whether the successful payload was used in the final persisted resume is **[UNKNOWN]**. Evidence: captured requests/sandbox outputs; `backend/app/agents/orchestrator.py::run_agent` (L69-L99) and `backend/app/api/routes/resume.py::parse_and_tailor` (L54-L85).

[READ] Route code agrees with the capture: resume calls `run_agent(..., use_code_mode=True)` at `backend/app/api/routes/resume.py::parse_and_tailor` (L22-L55); tracker calls it with `False` at `backend/app/api/routes/tracker.py::check_progress` (L14-L43); hackathons and courses use `False` at `backend/app/api/routes/discovery.py::find_hackathons` (L11-L60) and `find_courses` (L63-L108); jobs calls only `web_search` at `find_jobs` (L111-L115); interview `_ask` explicitly uses `False`, and start uses `_ask` at `backend/app/api/routes/interview.py::_ask` (L119-L126) and `start_interview` (L250-L311).

## Part 1B — Mechanical implementation and sandbox

### Prompt, schema, and loop

[READ] `backend/app/agents/orchestrator.py::CODE_MODE_SYSTEM_ADDENDUM` (L12-L23) tells the model to write Python importing from `app.sdk.ark_tools`, enumerates five functions, and instructs it to filter and print results. `run_agent` appends this text after loaded skills and sends `model`, `messages`, and `temperature=0.3`; only Code Mode calls include `TOOLS` and `tool_choice="auto"` (`run_agent`, L55-L79).

[READ] On each response, `run_agent` returns content if there is no tool call; otherwise it JSON-decodes the arguments, passes the `code` string to `execute_python_code`, appends the returned stdout/error as a `role="tool"` message, then asks Groq again. It permits at most five Groq iterations and returns `"Agent reached max iterations without a final response."` if still receiving tool calls (`run_agent`, L79-L99).

[OBSERVED] In the LeetCode test, `from app.sdk.ark_tools import get_leetcode_stats` resolved inside the subprocess and returned the live stats shown above. In the actual `/resume/tailor` test, the SDK call worked on the first attempt but the next four generated programs were syntactically invalid. This demonstrates that execution occurs, not that every generated script is valid.

[READ] `backend/app/agents/sandbox.py::execute_python_code` writes code to a temporary `.py`, copies `os.environ`, sets `PYTHONPATH` to the backend root, runs `sys.executable <tempfile>` with `cwd=backend_root`, captures stdout/stderr, and applies `CODE_MODE_TIMEOUT_SEC` (L10-L41). The default timeout is 10 seconds in `backend/app/core/config.py::Settings` (L4-L14). There is no explicit stdout/stderr truncation in this helper.

### SDK functions the prompt exposes

[READ] The prompt names five SDK functions; generated code is not technically restricted to this list because the subprocess runs normal Python:

| Function | External method | Auth / failure handling |
|---|---|---|
| `get_github_stats(username)` | GitHub REST `GET /users/{username}` and `GET /users/{username}/repos` (`backend/app/sdk/ark_tools.py::get_github_stats`, L9-L48). | Public data; optional bearer token. Non-200 profile responses are represented as `"GitHub user not found (status)"`; exceptions become an error dict. |
| `get_leetcode_stats(username)` | LeetCode GraphQL `POST https://leetcode.com/graphql` (`ark_tools.py::get_leetcode_stats`, L49-L90). | No configured key. Non-200, missing profile, and exceptions become error dicts. |
| `get_hackerrank_stats(username)` | HackerRank REST profile and badges GET endpoints (`ark_tools.py::get_hackerrank_stats`, L91-L121). | No configured key. Profile errors become error dicts; a failed badge request becomes an empty badge list. |
| `get_codechef_stats(username)` | GETs and parses public CodeChef HTML with BeautifulSoup (`ark_tools.py::get_codechef_stats`, L122-L151). | No configured key. Non-200/errors become error dicts. |
| `web_search(query, max_results=6)` | Tavily search POST if a non-placeholder key exists; otherwise DuckDuckGo HTML POST/scraping (`ark_tools.py::web_search`, L152-L203). | Tavily falls back silently to DuckDuckGo on request failure/non-200; DuckDuckGo failures are returned as an error-shaped result. |

[READ] These adapters do not implement caching, retries, or application-level rate limiting in the cited functions (`ark_tools.py`, L9-L203). [OBSERVED] This run exercised GitHub, LeetCode, and DuckDuckGo; it did not call HackerRank or CodeChef. Current live correctness of those two endpoints is **[UNKNOWN]**.

### Environment, files, and network available to the subprocess

[OBSERVED] The following probe was run with `execute_python_code`; it printed environment-variable **names only**, the working directory and entry names, and an outbound HTTP status. No environment values or `.env` contents were printed:

```text
ENVIRONMENT_KEY_NAMES=['AI_AGENT', 'ANTHROPIC_ADVISOR', 'AUTO_APPROVAL', 'AUTO_LOCAL_ROUTING', 'CLAUDE_CODE_DISABLE_PRECOMPACT_SKIP', 'COMMAND_MODE', 'COPILOT_AGENT_SESSION_ID', 'COPILOT_ASKPASS_ENDPOINT', 'COPILOT_CLI', 'COPILOT_CLI_ENABLED_FEATURE_FLAGS', 'COPILOT_CLI_RUN_AS_NODE', 'COPILOT_ENABLE_BUILTIN_GITHUB_MCP', 'COPILOT_EXP_COPILOT_CLI_EXECUTION_SUBAGENT', 'COPILOT_EXP_COPILOT_CLI_EXECUTION_SUBAGENT_MODEL', 'COPILOT_HOME', 'COPILOT_MCP_APPS', 'COPILOT_RUNTIME_PROCESS_FILE_LOGGING', 'FPATH', 'GCM_INTERACTIVE', 'GIT_ASKPASS', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_KEY_2', 'GIT_CONFIG_KEY_3', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_VALUE_1', 'GIT_CONFIG_VALUE_2', 'GIT_CONFIG_VALUE_3', 'GIT_OPTIONAL_LOCKS', 'GIT_TERMINAL_PROMPT', 'HOME', 'HOMEBREW_CELLAR', 'HOMEBREW_PREFIX', 'HOMEBREW_REPOSITORY', 'INFOPATH', 'LANG', 'LOGNAME', 'MACH_PORT_RENDEZVOUS_PEER_VALDATION', 'MallocNanoZone', 'OSLogRateLimit', 'PATH', 'PWD', 'PYTHONPATH', 'RUBBER_DUCK_AGENT', 'SHELL', 'SHLVL', 'SKILL_CHAR_BUDGET', 'SSH_ASKPASS', 'SSH_ASKPASS_REQUIRE', 'SSH_AUTH_SOCK', 'SUDO_ASKPASS', 'TMPDIR', 'USER', 'WINML_LOCAL_MODELS', 'XPC_FLAGS', 'XPC_SERVICE_NAME', '_', '__CFBundleIdentifier', '__CF_USER_TEXT_ENCODING']
CWD=/Users/arunatheshdr/Downloads/myprojects/Ark copy/backend
CWD_ENTRIES=['.env', '.env.example', '.venv', 'app', 'requirements.txt']
OUTBOUND_HTTP_STATUS=200
```

[OBSERVED] The subprocess inherited environment names but the names `GROQ_API_KEY`, `TAVILY_API_KEY`, `GITHUB_TOKEN`, and `ELEVENLABS_API_KEY` were not in that list. The probe did not print their values. [READ] The parent loads settings from `.env`, but the sandbox copies only `os.environ` and does not inject `settings` into that environment (`backend/app/core/config.py::Settings`, L4-L14; `backend/app/agents/sandbox.py::execute_python_code`, L16-L29). [OBSERVED] The `.env` file name is visible from the subprocess working directory, and outbound HTTPS to `example.com` returned 200.

[INFERRED] This is a subprocess, not an isolation boundary: it runs under the application user, can see the backend directory, and has outbound network. Since `.env` appears in the directory listing, generated code could attempt to open it; this audit intentionally did **not** read that file from the subprocess. [UNKNOWN] The exact permissions/content of `.env` were not tested or disclosed.

## Part 1C — Is MCP in the live request path?

[OBSERVED] **No, for every tested route.** The captured Groq payloads show only the handwritten `execute_python` tool schema on `/resume/tailor`; other Groq calls had no tools payload; `/discover/jobs` made no Groq request. None of the tested requests started an MCP client or invoked an MCP tool.

[READ] `backend/app/main.py::lifespan` initializes the database and `main.py` includes only the four FastAPI routers (L10-L28); it does not import an MCP client or start an MCP server. The only `MCPServer` constructions are in `backend/app/mcp_servers/coding_profiles_mcp.py` (L6-L42) and `discovery_mcp.py` (L6-L35), each with `mcp.run()` under `if __name__ == "__main__"`. `backend/app/mcp_servers/__init__.py` re-exports these standalone server instances (L6-L9). Search evidence: `rg -n 'mcp|FastMCP|MCPServer|ClientSession|stdio_client|execute_python_code|use_code_mode=' backend/app` found `MCPServer` and `mcp.run()` only in those server files; route call sites were the direct SDK/`run_agent` paths listed above.

| Route | MCP client/server touched? | Evidence |
|---|---|---|
| `/resume/tailor` | **No.** It uses Groq `execute_python`, which imports SDK functions directly. | [OBSERVED] Five `execute_python` tool calls; [READ] `resume.py::parse_and_tailor` L22-L55 and `orchestrator.py::run_agent` L85-L97. |
| `/tracker/progress` | **No.** Direct SDK fetches, then Groq without tools. | [OBSERVED] One Groq request with no tools; [READ] `tracker.py::check_progress` L14-L43. |
| `/discover/hackathons` | **No.** Direct `web_search`, then Groq without tools. | [OBSERVED] One Groq request with no tools; [READ] `discovery.py::find_hackathons` L11-L60. |
| `/discover/courses` | **No.** Direct `web_search`, then Groq without tools. | [OBSERVED] One Groq request with no tools; [READ] `discovery.py::find_courses` L63-L108. |
| `/discover/jobs` | **No.** Direct `web_search`, no Groq call. | [OBSERVED] Zero Groq requests; [READ] `discovery.py::find_jobs` L111-L115. |
| `/interview/start` | **No.** Groq interviewer call has Code Mode disabled. | [OBSERVED] One request with no tools; [READ] `interview.py::_ask` L119-L126 and `start_interview` L250-L311. |
| `/interview/answer` | **No.** Groq scoring/report calls have Code Mode disabled. | [OBSERVED] One request with no tools; [READ] `interview.py::_ask`, `_evaluate`, `answer_interview` L119-L180, L314-L378. |

## Part 1D — Measured token and latency comparison

[OBSERVED] `prompt_tokens`, `completion_tokens`, and `total_tokens` below came from Groq response `usage` objects. Direct runs fetched SDK data first, inserted the complete result in one Groq prompt, and made one Groq call. Code Mode runs invoked the SDK from generated Python and used two Groq calls. Wall time includes SDK/search plus all Groq calls in the path. Measurements are one run each, not a statistical benchmark.

| Task/path | Prompt tokens | Completion tokens | Total tokens | Groq round trips | Wall time | Answer check |
|---|---:|---:|---:|---:|---:|---|
| LeetCode counts — direct SDK data in prompt | 144 | 48 | 192 | 1 | 13.733 s | **[OBSERVED] Correct**: answer contained SDK values 253 / 60 / 141 / 52. |
| LeetCode counts — Code Mode | 1,261 | 133 | 1,394 | 2 | 7.208 s | **[OBSERVED] Correct**: answer contained the same counts as the SDK output. |
| Hackathons — direct SDK search results in prompt | 179 | 82 | 261 | 1 | 1.391 s | **[OBSERVED] Source-match correct**: answer repeated the first returned title and URL. It was a Devpost AI category page, not a confirmed event. |
| Hackathons — Code Mode, same exact query and `max_results=2` | 1,221 | 148 | 1,369 | 2 | 2.712 s | **[OBSERVED] Source-match correct**: answer repeated the first returned title and URL. It was still a category page, not a confirmed event. |

[OBSERVED] Under these examples, Code Mode used **626% more total tokens** for LeetCode (`1394` vs `192`) and **424.9% more** for the same-query hackathon task (`1369` vs `261`). It was faster in the single LeetCode timing but slower in the hackathon timing. Therefore, a claim that Code Mode necessarily reduces tokens is not supported by these measurements.

[OBSERVED] An additional unconstrained Code Mode hackathon attempt changed the query to `upcoming AI hackathons 2025`, used `max_results=5`, and returned 1,921 tokens across two requests; its answer listed 2025 results. That exploratory attempt was not used for the same-query comparison above.

## Part 2 — Full feature workflows

### 1. Resume tailoring

1. [READ] `frontend/src/pages/Resume.jsx::startTailoring` validates a file and role, builds `FormData`, optionally loads saved GitHub/LeetCode handles from `localStorage`, and calls `uploadAndTailorResume` (L47-L82). The component calls `/resume/upload`, not `/resume/tailor`.
2. [READ] `frontend/src/api.js::uploadAndTailorResume` POSTs multipart data to `http://localhost:8000/resume/upload` (L1-L18, L29-L39). A separate JSON helper for `/resume/tailor` exists at L26-L27 but this page does not call it.
3. [READ] `backend/app/api/routes/resume.py::upload_resume_file` extracts PDF text with `PdfReader`, UTF-8 decodes other files, extracts profile handles if needed, and calls `parse_and_tailor` (L132-L175). `/resume/tailor` also calls the same helper (L89-L97).
4. [READ] `parse_and_tailor` calls Groq with resume/researcher skills and `use_code_mode=True`; only when Groq chooses the tool does generated code call `app.sdk.ark_tools` (resume.py L22-L86; orchestrator.py L55-L99).
5. [OBSERVED] A synthetic `/resume/tailor` request returned HTTP 200 and the response had the expected resume fields. Groq called `execute_python` five times; first SDK call returned GitHub/LeetCode results, four later generated scripts had syntax errors. [UNKNOWN] The exact tailored response quality was not recorded. This was `/resume/tailor`, not the frontend’s `/resume/upload`.
6. [READ] The endpoint inserts `TailoredResume`, commits, refreshes, and returns it (`tailor_resume`, L89-L129; upload route L177-L201). The model stores role, company, original resume and serialized tailored JSON (`backend/app/models/db_models.py::TailoredResume`, L9-L21).
7. [READ] The UI renders the response and provides a computed “Skill Alignment & Match” number. `score = min(96, 62 + ap.size * 10)` is derived from the count of locally applied suggestion edits, not a backend ATS or match-score service (`frontend/src/pages/Resume.jsx`, L136-L138, L318-L345). `save()` downloads Markdown locally; it does not call the `saveTailoredResume` API helper (`Resume.jsx`, L90-L103; `frontend/src/api.js`, L44-L45).

[READ] External dependencies: Groq is needed for tailored LLM output; GitHub and LeetCode are optional profile lookups if handles are supplied. GitHub token is optional; LeetCode uses public GraphQL. [OBSERVED] Current settings had a Groq key accepted by tested requests, while `GITHUB_TOKEN` was the configured placeholder; the public GitHub and LeetCode SDK calls nevertheless returned data. [READ] If Groq is absent, `run_agent` returns a text error; `parse_and_tailor` then supplies fallback fields and persists a response (`orchestrator.py::run_agent` L55-L57; `resume.py::parse_and_tailor` L56-L85). [UNKNOWN] `/resume/upload` was not independently called in this audit.

### 2. Mock interview

1. [READ] `frontend/src/pages/Interview.jsx::beginSession` sends role, company, round, resume text and `with_voice` to `startInterview` (L95-L138); `submitAnswer` sends session ID, answer and voice preference to `answerInterview` (L166-L210).
2. [READ] `frontend/src/api.js::startInterview` and `answerInterview` POST to `/interview/start` and `/interview/answer` (L54-L58).
3. [READ] `start_interview` asks Groq for three questions via `_ask`; `_ask` sets `use_code_mode=False`. If no usable questions are returned it uses `_fallback_questions` and sets a degraded notice (interview.py L119-L153, L250-L311).
4. [READ] `answer_interview` loads the session, calls `_evaluate`, retries invalid model JSON once, returns 502 if scoring still fails, then saves transcript/score and optionally requests TTS (interview.py L156-L180, L314-L378). Final report uses `_build_report`, falling back to an average-score report if its LLM output is unusable (L183-L244).
5. [OBSERVED] Synthetic `/interview/start` returned HTTP 200, three questions, `degraded=false`, and a session ID. `/interview/answer` returned HTTP 200 with score 4 and `degraded=false`. The route calls made no `execute_python` call.
6. [READ] Interview rows are committed in `InterviewSession` and exposed by history/detail handlers (`start_interview`, L286-L310; `answer_interview`, L363-L378; `interview_history`/`interview_detail`, L414-L449; model L22-L36).
7. [READ] The UI renders questions, feedback, scores and final report. Its displayed “tool call” row is a locally constructed object (`tool: true`, server name and `start_session(...)` text), added after the ordinary HTTP start response; it is not an MCP call or a backend tool trace (Interview.jsx L108-L128 and its `m.tool` renderer around L286-L300).

[READ] Interview text/scoring requires Groq. Voice start/answer optionally calls ElevenLabs with `ELEVENLABS_API_KEY`; service errors and any non-200 response return `None` (interview.py L299-L310, L367-L378; `backend/app/services/voice_service.py::text_to_speech_base64`, L8-L31). [OBSERVED] Current test response had no audio; a direct synthetic ElevenLabs call returned `401` and no base64 audio. Browser microphone and browser speech playback were not tested in a browser.

### 3. Jobs

1. [READ, audit-time] No Jobs page was registered in `frontend/src/App.jsx::ROUTES` (L14-L25). `frontend/src/api.js::fetchJobs` existed, but the inspected React pages contained no Jobs component caller. The file inventory likewise had no `Jobs.jsx`.
2. [READ] The backend handler `find_jobs` builds a role query, calls `web_search(..., max_results=8)`, and returns raw results without Groq formatting or database writes (`backend/app/api/routes/discovery.py::find_jobs`, L111-L115).
3. [OBSERVED] POST `/discover/jobs` returned HTTP 200 with 8 results; captured outbound request was DuckDuckGo HTML POST and returned HTTP 200.
4. [READ] No Groq key is needed for this route itself. `web_search` uses Tavily only when a non-placeholder Tavily key is configured; otherwise it scrapes DuckDuckGo. [OBSERVED] Current Tavily setting equaled the placeholder, so the observed route used DuckDuckGo. Search result freshness and job validity were not checked.

### 4. Courses

1. [READ] `frontend/src/pages/Courses.jsx::loadCourses` calls `fetchCourses` on mount and on user action; the component filters and renders returned cards (L13-L42 and the card renderer later in the file).
2. [READ] `frontend/src/api.js::fetchCourses` POSTs `/discover/courses` (L73-L74).
3. [READ] `find_courses` calls `web_search`, then Groq with `use_code_mode=False` to structure the search results; if JSON parsing fails, its fallback assigns `hours` and `"Intermediate"` values locally (discovery.py L63-L108).
4. [OBSERVED] POST `/discover/courses` returned HTTP 200 with 4 course objects. The captured search request was DuckDuckGo HTML POST, HTTP 200; the Groq call had no tools payload. No database access occurs in this handler.
5. [READ] The live search path needs neither Tavily nor authentication when using DuckDuckGo; structured output needs Groq. [OBSERVED] Tavily was set to its placeholder; Groq was reachable. Course existence, course hours, level and current availability were not independently verified.

### 5. Hackathons

1. [READ] `frontend/src/pages/Hackathons.jsx::loadHackathons` calls `fetchHackathons` on mount/search and filters the returned `events` for display (L13-L43 and card renderer later in the file).
2. [READ] `frontend/src/api.js::fetchHackathons` POSTs `/discover/hackathons` (L70-L71).
3. [READ] `find_hackathons` calls `web_search`, then Groq with `use_code_mode=False`; malformed model output falls back to event objects with hard-coded date, mode, prize and tag values (discovery.py L11-L60).
4. [OBSERVED] POST `/discover/hackathons` returned HTTP 200 with 8 event cards. The search request was DuckDuckGo HTML POST, HTTP 200; the Groq call had no tools payload. No database access occurs.
5. [OBSERVED] A separate same-query Code Mode search returned “Find and organize AI hackathons | Devpost - The home for hackathons” at `https://devpost.com/c/artificial-intelligence`, a category page rather than a verified dated event. [UNKNOWN] Whether each route card represents an active, joinable event was not verified.
6. [READ] Search needs no API key on the DuckDuckGo fallback; Groq is required for the structured card path. Search results can be current or stale; route fallback values are not source-verified.

### 6. Progress tracker

1. [READ] `frontend/src/pages/Progress.jsx::loadStats` reads/saves profile handles in `localStorage`, calls `fetchTrackerProgress`, stores the response and displays GitHub/LeetCode/HackerRank values (L8-L75, L81-L170).
2. [READ] `frontend/src/api.js::fetchTrackerProgress` POSTs `/tracker/progress` (L22-L23).
3. [READ] `check_progress` calls GitHub, LeetCode, CodeChef and HackerRank SDK functions directly when handles exist, inserts their full dictionaries into a Groq prompt, and calls `run_agent(..., use_code_mode=False)` (`backend/app/api/routes/tracker.py::check_progress`, L14-L43).
4. [OBSERVED] POST `/tracker/progress` returned HTTP 200; GitHub profile/repository GETs and LeetCode GraphQL POST returned HTTP 200; Groq received no tools payload. No database reads or writes occurred.
5. [READ] GitHub token is optional; LeetCode, CodeChef, HackerRank and DuckDuckGo do not use configured API keys. Groq is used for the assessment. If Groq is missing, `run_agent` returns its missing-key message, which the route places in `ai_analysis`; provider exceptions are not caught in this handler. SDK API failures are generally returned as error dicts.
6. [READ] Progress UI labels the data “live Code Mode SDK” and “ARK Code Mode Analysis” (`Progress.jsx`, L86-L88 and L147-L152), although this route explicitly disables Code Mode.

### Voice path

[READ] `backend/app/services/voice_service.py::text_to_speech_base64` POSTs ElevenLabs `/v1/text-to-speech/{voice_id}`, limits input to 1,500 characters, and returns MP3 base64 only for HTTP 200 (L8-L31). [OBSERVED] The synthetic request returned `HTTP api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM -> 401` and `AUDIO_RETURNED=False BASE64_LENGTH=0`.

[READ] In the browser, `frontend/src/pages/Interview.jsx::beginSession` and `submitAnswer` play returned base64 MP3 when present; otherwise they call `useSpeech().speak(...)` (Interview.jsx L133-L141, L201-L210). `useSpeech` uses `window.speechSynthesis` and animates the orb; it does not call ElevenLabs (`frontend/src/hooks/useSpeech.js::useSpeech`, L6-L48). `useListen` uses `SpeechRecognition` or `webkitSpeechRecognition` for candidate speech-to-text (`frontend/src/hooks/useListen.js::useListen`, L6-L54). [UNKNOWN] The browser microphone/TTS interaction was not exercised end-to-end.

## Part 3 — Component reference

- [READ] **`backend/app/agents/orchestrator.py`** — `load_skills` reads Markdown prompt files; `run_agent` calls Groq and optionally offers a static `execute_python` schema, with a five-iteration loop (L10-L99). Resume calls it with Code Mode; tracker/discovery/interview calls disable it as described above.
- [READ] **`backend/app/agents/sandbox.py`** — `execute_python_code` launches model text as a Python subprocess with a 10-second default timeout, inherited environment, backend cwd, filesystem and network access (L10-L41). It returns stdout or stderr text, without an isolation mechanism or output cap.
- [READ] **`backend/app/sdk/ark_tools.py`** — five direct adapters: GitHub REST, LeetCode GraphQL, HackerRank REST, CodeChef HTML parsing, and Tavily/DuckDuckGo search (L9-L203). The tested LeetCode/GitHub/DDG paths returned data; HackerRank and CodeChef were not called in this audit.
- [READ] **`backend/app/agents/skills/resume_tailor.md`** — resume-focused prompt rules (L1-L9); injected by `parse_and_tailor`, not a separate executable agent.
- [READ] **`backend/app/agents/skills/interviewer.md`** — interview style, question and scoring instructions (L1-L31); injected by `interview.py::_ask` (L119-L126).
- [READ] **`backend/app/agents/skills/researcher.md`** — researcher instructions and a claimed Code Mode usage instruction (L1-L10). Actual route call sites override that text: tracker/hackathons/courses set `use_code_mode=False`.
- [READ] **`backend/app/services/voice_service.py`** — optional ElevenLabs HTTP TTS, returns `None` for missing key, HTTP error or non-200 (L8-L31). A live synthetic call got 401.
- [READ] **`backend/app/core/database.py`** — async SQLAlchemy engine uses configured URL; `init_db` runs `Base.metadata.create_all`; `get_db` yields sessions (L1-L21). There are no migration steps in this module.
- [READ] **`backend/app/models/db_models.py`** — `TailoredResume` and `InterviewSession` tables with serialized JSON text fields (L9-L36).
- [READ] **`backend/app/models/schemas.py`** — Pydantic request/response definitions for tracker, resume, interview and discovery (L6-L101).
- [READ] **`backend/app/core/config.py`** — settings for Groq, ElevenLabs, Tavily, GitHub, database URL and sandbox timeout; `.env` is resolved relative to process working directory (L4-L17). `ELEVENLABS_MODEL_ID` is not a declared field; voice code uses `getattr` fallback (voice_service.py L20-L23).
- [READ] **`backend/app/mcp_servers/coding_profiles_mcp.py`** — four `MCPServer`-decorated wrappers over SDK functions; starts stdio server only when run as a module (L6-L42).
- [READ] **`backend/app/mcp_servers/discovery_mcp.py`** — three discovery wrappers over `web_search`; standalone `mcp.run()` entry point (L6-L35).
- [READ] **`backend/app/mcp_servers/__init__.py`** — imports/re-exports both MCP server objects (L1-L9); the FastAPI app does not import this module.
- [READ] **`backend/app/main.py`** — creates FastAPI app, initializes DB on lifespan, enables wildcard CORS and includes the four routers (L10-L32). It starts neither MCP server nor MCP client.
- [READ] **`frontend/src/hooks/useListen.js`** — browser speech recognition/transcription (L6-L54); browser availability and microphone permissions were not tested.
- [READ, audit-time] **`frontend/src/hooks/useSpeech.js`** — the earlier implementation used browser speech synthesis fallback plus orb animation/timers (L6-L48); browser playback was not tested. The current implementation sends TTS through `/voice/tts`.
- [READ] **`frontend/src/hooks/usePond.js`** — pointer-following visual effect only (L4-L19); it does not call backend services.
- [OBSERVED] `npm --prefix frontend run build -- --outDir /tmp/ark-workflow-audit-build` completed: `1588 modules transformed`, `✓ built in 881ms`.

## Part 4 — Truth table

| Claim | Where it is claimed | Reality | Evidence label |
|---|---|---|---|
| “Code Mode cuts token costs significantly.” | [READ] README.md L43-L46; progress.md L61-L63, L132. | [OBSERVED] Measured Code Mode used 1,394 vs 192 tokens for LeetCode and 1,369 vs 261 tokens for same-query hackathons; these examples used more tokens. | [OBSERVED] Groq usage table above; [READ] docs named at left. |
| “Agent uses Code Mode on tracker, discovery, resume and interview.” | [READ] README.md L54-L65; progress.md L73. | [READ] Only resume enables it. Tracker/hackathon/course/interview calls pass `use_code_mode=False`; jobs has no Groq call. | [READ] route functions and [OBSERVED] captured route requests. |
| “Agent uses MCP.” | [READ] `ARCHITECTURE.md` L78-L99 describes standalone MCP servers; UI uses `.mcp-badge` class. | [OBSERVED] The servers exist independently, but no MCP client/server was touched by any tested FastAPI request. Resume uses a Groq custom Python tool, not MCP. | [READ] MCP server files/main.py; [OBSERVED] route tool payload captures. |
| “Sandbox is isolated.” | [READ] README.md L45; progress.md L65 acknowledges it is not a Docker/Wasm jail. | [OBSERVED] It is a subprocess with backend cwd, `.env` listed, inherited process environment and outbound HTTP 200. No isolation boundary was observed. | [READ] sandbox.py L16-L41; [OBSERVED] environment probe. |
| “Voice interview works end to end.” | [READ] progress.md L85-L87; Interview UI badge L251-L253. | [OBSERVED] Interview text flow and score returned 200. ElevenLabs returned 401/no audio; [UNKNOWN] browser speech recognition/synthesis. End-to-end voice is not verified. | [OBSERVED] route/TTS outputs; [UNKNOWN] browser audio path. |
| “Resumes and interviews persist in a database.” | [READ] progress.md L74; Vault/History badges in `Vault.jsx` L57-L58 and `InterviewHistory.jsx` L85-L86. | [OBSERVED] Test writes and interview read-after-start worked against temporary in-memory SQLite. [UNKNOWN] Persistence across process restarts/on-disk DB. | [READ] route/model/database lines; [OBSERVED] in-memory route test; [UNKNOWN] durability. |
| “Live jobs/hackathon/course data is verified.” | [READ] README.md, progress.md; corresponding “Live” UI badges. | [OBSERVED, audit-time] DuckDuckGo returned results for the earlier job route, hackathons and courses. The current job route instead uses the three provider APIs and has not been live-tested in this update. [UNKNOWN] Current listing validity/freshness and course/event accuracy. | Historical audit network output; current code inspection and mocked tests only. |
| “The Jobs board is available in the UI.” | Current `frontend/src/pages/Jobs.jsx`, `Sidebar.jsx`, and `Landing.jsx`. | [OBSERVED] Home shortcut and Jobs page rendered in the browser; clicking **Find jobs** opened `/#jobs`. | Current browser smoke check; no live search was submitted. |
| Progress badge: “live Code Mode SDK” / “ARK Code Mode Analysis.” | [READ] `frontend/src/pages/Progress.jsx` L86-L88, L147-L152. | [READ] Misleading for this route: the tracker runs direct SDK fetches then Groq with Code Mode disabled. | [READ] tracker.py L14-L43; [OBSERVED] request had no tools. |
| Interview badge: “Live AI interviewer · voice.” | [READ] `frontend/src/pages/Interview.jsx` L251-L253. | [OBSERVED] Text start/answer succeeded; ElevenLabs TTS returned 401; [UNKNOWN] browser voice path. | [OBSERVED] route/TTS output; [UNKNOWN] browser audio. |
| Hackathons badge: “Live Discovery Agent · Devpost, Devfolio, Unstop.” | [READ] `frontend/src/pages/Hackathons.jsx` L55-L56. | [OBSERVED] Search is live DuckDuckGo HTML scraping here. [UNKNOWN] Whether sources/results are from those platforms or currently open events. | [OBSERVED] DDG request; [READ] web_search and route source; [UNKNOWN] event validity. |
| Courses badge: “Live Learning Agent · Coursera, Udemy, freeCodeCamp.” | [READ] `frontend/src/pages/Courses.jsx` L54-L55. | [OBSERVED] Search is live DDG scraping here. [UNKNOWN] Course availability and generated hours/level. | [OBSERVED] DDG request and 4 returned cards; [READ] fallback in discovery.py L94-L107. |
| Vault badge: “Database Tracked · SQLite Table tailored_resumes.” | [READ] `frontend/src/pages/Vault.jsx` L57-L58. | [OBSERVED] Backend inserts resumes; the audit used transient memory DB, not confirmed durable storage. | [READ] resume.py L89-L129 and model; [OBSERVED] HTTP 200. |
| Interview History badge: “Database Tracked · SQLite Table interview_sessions.” | [READ] `frontend/src/pages/InterviewHistory.jsx` L85-L86. | [OBSERVED] Backend stored interview session/transcript in the test DB; [UNKNOWN] durable storage beyond the in-memory test. | [READ] interview.py L286-L310, L363-L378; [OBSERVED] start/answer. |
| Interview UI “tool call” row: `start_session(...)`. | [READ] `frontend/src/pages/Interview.jsx` L123-L126. | [READ] Locally assembled display data after an HTTP response, not an MCP or `execute_python` call. | [READ] `beginSession`; [OBSERVED] interview route Groq request had no tools. |
| Resume “Skill Alignment & Match” / score `/100`. | [READ] `frontend/src/pages/Resume.jsx` L318-L345. | [READ] Computed from `ap.size` (number of client-side selected edits), not a measured ATS match score. | [READ] Resume.jsx L136-L138, L318-L345. |
| Interview score `/10`. | [READ] Interview.jsx L185-L188; InterviewHistory.jsx L205-L208. | [OBSERVED] Backend returned a live model score of 4 for the synthetic answer; [UNKNOWN] scoring quality beyond this single answer. | [OBSERVED] answer route output; [READ] answer display. |

## Part 5 — Bottom line

### Bottom line (observed facts only)

[OBSERVED] Code Mode does execute in this project: Groq returned `execute_python`, the sandbox ran generated Python, `app.sdk.ark_tools.get_leetcode_stats("neal_wu")` returned `253`, and Groq then answered “Total solved: 253.” The route test also observed Code Mode calls on `/resume/tailor`, where the first generated script fetched GitHub/LeetCode data but four later scripts failed syntax checks and the five-iteration loop was exhausted. In the measured examples, Code Mode used more tokens than a direct SDK-fetch-plus-one-Groq-call path. The tracker, discovery and interview requests did not invoke Code Mode, and none of the tested live routes touched MCP.

### Implemented-looking parts that were not observed working

- [UNKNOWN] `/resume/upload` frontend path was not called in this audit; only `/resume/tailor` was tested.
- [UNKNOWN] HackerRank and CodeChef adapters were not called.
- [UNKNOWN] MCP servers were not started or handshaken in this run; only their source was inspected.
- [UNKNOWN, audit-time] Browser speech recognition, browser speech synthesis, MP3 playback and microphone permissions were not tested in that audit. A later browser smoke test covered the Jobs page only, not voice input/output.
- [UNKNOWN] On-disk SQLite durability across restart was not tested.
- [UNKNOWN] Active/freshness correctness of job, course, and hackathon listings was not verified.
- [UNKNOWN] The frontend was built but not exercised in a browser; observed route tests called FastAPI through ASGI with synthetic inputs.

### Five smallest changes to make Code Mode run on tracker and discovery

1. [READ] Change the tracker workflow to pass usernames to `run_agent(..., use_code_mode=True)` and have generated code call the SDK functions; currently `check_progress` fetches and embeds raw dictionaries before calling Groq with Code Mode disabled (`tracker.py::check_progress`, L14-L43).
2. [READ] Change hackathons and courses to pass query/role into a Code Mode prompt and have generated code call `web_search`; currently both routes perform search outside the sandbox and call Groq with Code Mode disabled (`discovery.py::find_hackathons`, L11-L60; `find_courses`, L63-L108).
3. [READ] `/discover/jobs` now intentionally uses direct provider services for filtering and ranking rather than Groq Code Mode. Add Code Mode only if there is a specific product requirement; it is not needed for the current jobs flow.
4. [READ] Require concise JSON from generated code and validate it against response models before returning; handle tool execution/provider errors explicitly. The current resume test demonstrates repeated invalid scripts can consume all five iterations (`orchestrator.py::run_agent`, L69-L99; `sandbox.py::execute_python_code`, L25-L41).
5. [READ] Add focused route tests that assert `execute_python` is called and that its filtered SDK/search output reaches the HTTP response. Existing source has no such test evidence in this audit; test execution was performed only by the temporary runner.

[READ] These five changes would wire the existing custom Python Code Mode into more routes, not turn it into an MCP-connected or secure sandbox. Credential isolation and proper sandboxing remain separate architecture work (`sandbox.py::execute_python_code`, L16-L41; `mcp_servers/*`).
