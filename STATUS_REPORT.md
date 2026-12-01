# ARK Current-State Audit

Audit date: 2026-12-01  
Scope: repository source, tracked Markdown, local configuration names/status (no secret values), local API smoke tests, public adapter calls, MCP handshakes, and frontend production build. No existing source files were changed.

## Gemini provider update — December 1, 2026

The current runtime uses Google's Gemini OpenAI-compatible endpoint with `GEMINI_API_KEY` and `GEMINI_MODEL`. The Groq dependency and fallback have been removed. Groq-specific findings below are retained as historical audit evidence only. The local `.env` variable names were changed without printing the secret values; a valid Gemini API key from Google AI Studio is required.

## Implementation update — December 1, 2026

After this audit snapshot, the optional coding-profile submission and persistence flow was implemented. The Progress UI now has a Proceed action and four optional handles. `POST /tracker/progress` skips blank handles, trims submitted usernames, and upserts successful responses into `coding_profile_snapshots`; `GET /tracker/profiles/{platform}/{username}` retrieves a saved snapshot. The tracker still calls its SDK adapters directly and runs its Groq assessment with Code Mode disabled. Snapshots are shared by platform and username, not scoped to an authenticated account.

Validation since the audit: the frontend production build passed. An isolated in-memory SQLite API test with mocked providers passed for blank input, all four profile types, snapshot retrieval, upsert, and provider-error handling. This did **not** retest live platform APIs, Groq, or the prior rate-limit failures described below. Treat the original audit results as a dated snapshot, not verification of the updated route's live external behavior.

## Current implementation update — December 1, 2026

- Job discovery now uses the Himalayas, Arbeitnow, and Jobicy providers through `job_sources.py` and `job_service.py`. `POST /discover/jobs` supports keyword/location/remote filters and optional skills/preferences ranking; `POST /discover/jobs/from-resume` extracts skills from PDF/TXT uploads and returns ranked matches.
- The `Jobs.jsx` frontend is available from the sidebar and the Landing page's **Find jobs** shortcut. The home shortcut was verified in a browser to open `/#jobs`. Voice navigation also resolves job-search commands to that page.
- Checks after these additions: frontend production build; backend syntax and OpenAPI checks; mocked job filtering/matching and total-provider-failure handling. No live job-provider calls were made, so current listing availability/freshness remains unverified.
- This implementation does not connect the FastAPI routes or Groq Code Mode to the standalone MCP servers. The old route inventory and live API results below are audit-time observations; see `ARCHITECTURE.md` and `README.md` for the maintained project layout and user-facing behavior.

## Executive summary

ARK's FastAPI app and frontend build. Two standalone stdio MCP server modules are present, but **the in-app Groq agent is not an MCP client**. Its current Code Mode is a Groq function call that runs model-generated Python in a subprocess. Progress and hackathon/course discovery use SDK functions directly; job discovery uses dedicated provider services.

The audit-time smoke tests found two concrete live failures: `/discover/hackathons` and `/tracker/progress` returned HTTP 500 because Groq rejected a request under the configured model's output-token-per-minute limit (limit 1,000; request estimate 1,032). The interview-start route returned HTTP 200 but indicated it had fallen back to canned questions. These are historical results from the audit run; they do not establish current live provider status.

## Summary table

| Area | Observed status | Evidence |
|---|---|---|
| FastAPI startup and `/health` | **VERIFIED WORKING** | Uvicorn startup completed; `GET /health` returned `200 {"status":"ok","service":"ark-backend"}`. `backend/app/main.py::lifespan`, `health`. |
| Frontend production build | **VERIFIED WORKING** | Audit build transformed 1,588 modules; the later job-board build transformed 1,590 modules and exited successfully. |
| Resume tailor/history | **VERIFIED WORKING in the audit run** | `/resume/tailor` returned 200 and validated as `ResumeTailorResponse`; `/resume/history` returned one row in the audit's in-memory database. This does not establish durable storage in the configured on-disk database. |
| Interview start | **EXISTS BUT DEGRADED** | `/interview/start` returned 200 and a valid response model, but `degraded=true` and notice said the AI did not return questions; it used fallback practice questions. The suppressed cause is **UNVERIFIED**. |
| Interview answer | **VERIFIED WORKING in the audit run** | `/interview/answer` returned 200 and validated as `InterviewAnswerResponse`; one synthetic answer received score 3 and the session remained unfinished. |
| Job discovery | **IMPLEMENTED; current live provider data not verified** | Current source aggregates Himalayas, Arbeitnow, and Jobicy; supports search/ranking and PDF/TXT resume matching. Mocked behavior and route registration passed; no current live-provider call was made. The 8 search results below are from the earlier audit implementation and are historical. |
| Jobs frontend | **VERIFIED IN BROWSER** | Sidebar and Landing **Find jobs** shortcut render; clicking the shortcut opened `/#jobs` and displayed the job board. |
| Course discovery | **VERIFIED WORKING, enrichment not independently verified** | `/discover/courses` returned 200 with 5 results, first linked to Coursera. `hours` and `level` are generated/enriched fields without source validation. |
| Hackathon discovery | **EXISTS BUT BROKEN for this live request** | `/discover/hackathons` returned 500. Uvicorn traceback shows an uncaught `groq.RateLimitError` for an estimated 1,032 output tokens against a 1,000 OTPM limit. |
| Progress tracker | **AUDIT-TIME FAILURE; UPDATED LIVE STATUS UNVERIFIED** | The original `/tracker/progress` call returned 500 with a Groq output-token rate-limit failure. Since then, profile persistence/retrieval passed isolated tests with mocked providers; the updated route's live provider and Groq behavior was not retested. |
| Standalone MCP servers | **VERIFIED: protocol/tool discovery works locally** | A Python MCP client initialized both stdio servers and listed all 4 coding-profile tools and all 3 discovery tools. `backend/app/mcp_servers/*.py`. |
| MCP use by ARK's Groq agent | **MISSING** | No application MCP client/connection manager exists. `backend/app/agents/orchestrator.py::run_agent` sends a manually declared `execute_python` tool; routes call SDK functions or that Groq loop directly. |
| Persistent database | **Configured; durability not verified in the audit** | `backend/ark.db` was absent during the audit but is present in the current workspace. The audit used in-memory SQLite and did not verify persistence across a process restart. The configured URL is `sqlite+aiosqlite:///./ark.db` (relative to process working directory). |
| Authentication | **EXISTS IN UI, NOT IMPLEMENTED in this backend** | `frontend/src/auth.jsx` calls port 3001; `frontend/src/pages/Login.jsx::submit` only navigates to home. FastAPI's OpenAPI document has no auth routes. |

## Phase 1 — Inventory

### Actual folder tree

The following tree is the inventory from the audit run; it excludes `.git`, `.venv`, `node_modules`, and `__pycache__`. Later additions are documented in the implementation update and `ARCHITECTURE.md`.

```text
.
├── .gitignore
├── ARCHITECTURE.md
├── README.md
├── progress.md
├── STATUS_REPORT.md
├── backend
│   ├── .env
│   ├── .env.example
│   ├── requirements.txt
│   └── app
│       ├── main.py
│       ├── agents
│       │   ├── orchestrator.py
│       │   ├── sandbox.py
│       │   └── skills
│       │       ├── interviewer.md
│       │       ├── researcher.md
│       │       └── resume_tailor.md
│       ├── api
│       │   └── routes
│       │       ├── discovery.py
│       │       ├── interview.py
│       │       ├── resume.py
│       │       └── tracker.py
│       ├── core
│       │   ├── config.py
│       │   └── database.py
│       ├── mcp_servers
│       │   ├── __init__.py
│       │   ├── coding_profiles_mcp.py
│       │   └── discovery_mcp.py
│       ├── models
│       │   ├── db_models.py
│       │   └── schemas.py
│       ├── sdk
│       │   └── ark_tools.py
│       └── services
│           └── voice_service.py
└── frontend
    ├── index.html
    ├── package-lock.json
    ├── package.json
    ├── vite.config.js
    ├── dist
    │   ├── index.html
    │   └── assets
    └── src
        ├── App.jsx
        ├── api.js
        ├── auth.jsx
        ├── main.jsx
        ├── styles.css
        ├── components
        │   ├── Cat.jsx
        │   ├── Koi.jsx
        │   ├── Mountain.jsx
        │   ├── Orb.jsx
        │   └── Sidebar.jsx
        ├── hooks
        │   ├── useListen.js
        │   ├── usePond.js
        │   └── useSpeech.js
        └── pages
            ├── Courses.jsx
            ├── Hackathons.jsx
            ├── Interview.jsx
            ├── InterviewHistory.jsx
            ├── Landing.jsx
            ├── Login.jsx
            ├── Progress.jsx
            ├── Resume.jsx
            └── Vault.jsx
```

### API routes

Routes were read from the FastAPI routers and cross-checked against the running app's `/openapi.json`. `—` means the handler does not declare a Pydantic response model.

| Method and path | Request | Response | Handler |
|---|---|---|---|
| `GET /health` | None | dict | `backend/app/main.py::health` |
| `POST /resume/tailor` | `ResumeTailorRequest` | `ResumeTailorResponse` | `backend/app/api/routes/resume.py::tailor_resume` |
| `POST /resume/upload` | Multipart `file` plus form fields | dict | `backend/app/api/routes/resume.py::upload_resume_file` |
| `GET /resume/history` | None | list | `backend/app/api/routes/resume.py::get_resume_history` |
| `POST /resume/save` | `SaveTailoredResumeRequest` | dict | `backend/app/api/routes/resume.py::save_custom_tailored_resume` |
| `DELETE /resume/{resume_id}` | Path `resume_id: int` | dict | `backend/app/api/routes/resume.py::delete_resume` |
| `GET /interview/companies` | None | dict | `backend/app/api/routes/interview.py::get_companies` |
| `POST /interview/start` | `InterviewStartRequest` | `InterviewStartResponse` | `backend/app/api/routes/interview.py::start_interview` |
| `POST /interview/answer` | `InterviewAnswerRequest` | `InterviewAnswerResponse` | `backend/app/api/routes/interview.py::answer_interview` |
| `GET /interview/history` | None | list | `backend/app/api/routes/interview.py::interview_history` |
| `GET /interview/history/{session_id}` | Path `session_id: int` | dict | `backend/app/api/routes/interview.py::interview_detail` |
| `DELETE /interview/history/{session_id}` | Path `session_id: int` | dict | `backend/app/api/routes/interview.py::interview_delete` |
| `POST /discover/hackathons` | `DiscoveryRequest` | dict (`events`) | `backend/app/api/routes/discovery.py::find_hackathons` |
| `POST /discover/courses` | `DiscoveryRequest` | dict (`courses`) | `backend/app/api/routes/discovery.py::find_courses` |
| `POST /discover/jobs` | `JobSearchRequest` (also accepts prior `query`/`aimed_role` payloads) | dict (`jobs`, `total`) | `backend/app/api/routes/discovery.py::find_jobs` |
| `POST /discover/jobs/from-resume` | Multipart `file`, `location`, `remote_only`, `limit` | dict (`profile`, `jobs`, `total`) | `backend/app/api/routes/discovery.py::find_jobs_from_resume` |
| `GET /tracker/profiles/{platform}/{username}` | Path `platform`, `username` | `CodingProfileSnapshotResponse` | `backend/app/api/routes/tracker.py::get_profile_snapshot` |
| `GET /voice/status` | None | dict | `backend/app/api/routes/voice.py::voice_status` |
| `GET /voice/voices` | None | dict | `backend/app/api/routes/voice.py::get_voices` |
| `POST /voice/tts` | `TTSRequest` | audio or JSON | `backend/app/api/routes/voice.py::text_to_speech` |
| `POST /voice/stt` | Multipart audio file | `STTResponse` | `backend/app/api/routes/voice.py::speech_to_text_route` |
| `POST /voice/navigate` | `VoiceNavigateRequest` | `VoiceNavigateResponse` | `backend/app/api/routes/voice.py::voice_navigate_text` |
| `POST /voice/navigate/audio` | Multipart audio file/form fields | `VoiceNavigateResponse` | `backend/app/api/routes/voice.py::voice_navigate_audio` |
| `POST /tracker/progress` | `TrackerRequest` | `TrackerResponse` | `backend/app/api/routes/tracker.py::check_progress` |

### Files in the requested backend areas

| File | What it does |
|---|---|
| `backend/app/agents/orchestrator.py` | Loads skill Markdown, calls Groq, optionally offers one `execute_python` function, and forwards tool output back to Groq. |
| `backend/app/agents/sandbox.py` | Writes generated Python to a temporary file and runs it in a subprocess with a timeout. |
| `backend/app/agents/skills/interviewer.md` | Prompt instructions for interview question style, scoring, feedback, and final report. |
| `backend/app/agents/skills/researcher.md` | Prompt instructions for searching platforms and formatting research results. |
| `backend/app/agents/skills/resume_tailor.md` | Prompt instructions for ATS-friendly resume tailoring. |
| `backend/app/sdk/ark_tools.py` | Direct HTTP/API/scraping adapters for coding profiles and web search. |
| `backend/app/services/job_sources.py` | Fetches and normalizes live job listings from Himalayas, Arbeitnow, and Jobicy; failures propagate to the aggregator. |
| `backend/app/services/job_service.py` | Deduplicates, validates, filters, and ranks job listings, including resume-based matching. |
| `backend/app/services/resume_profile.py` | Extracts recognized skills, keywords, and resume sections for job matching. |
| `backend/app/services/voice_service.py` | Provides ElevenLabs TTS, STT, and voice listing; raises `VoiceServiceError` for configuration/provider failures. |
| `backend/app/api/routes/voice.py` | Exposes voice status, voice listing, TTS/STT, and route navigation, including the Jobs route. |
| `backend/app/models/db_models.py` | SQLAlchemy models `TailoredResume` and `InterviewSession`. |
| `backend/app/models/schemas.py` | Pydantic request/response models for tracker, resume, interview, and discovery. |
| `backend/app/core/config.py` | Pydantic settings loaded from environment and `.env`; defines model, API keys, DB URL, and timeout. |
| `backend/app/core/database.py` | Creates the async SQLAlchemy engine/session, base model, DB initialization, and request DB dependency. |

### SDK functions and external services

All five functions are defined in `backend/app/sdk/ark_tools.py`.

| Function signature | External operation | Auth, errors, cache/rate limits, live check |
|---|---|---|
| `get_github_stats(username: str) -> dict` | `GET https://api.github.com/users/{username}` then `GET https://api.github.com/users/{username}/repos?sort=updated&per_page=6`. | Public endpoint; optional GitHub bearer token. A live `octocat` call returned adapter error `GitHub user not found (403)`. The code treats every non-200 profile response as “not found,” so 403 could be a rate-limit/permission response rather than a missing user. No application cache, retry, or rate limit. |
| `get_leetcode_stats(username: str) -> dict` | `POST https://leetcode.com/graphql`, query `getUserProfile`, reads `submitStatsGlobal.acSubmissionNum`. | No auth configured/required by this adapter. Live `neal_wu` call returned a dict with `total_solved`, `easy`, `medium`, `hard`, and `raw`. No cache/retry/rate limit. |
| `get_hackerrank_stats(username: str) -> dict` | `GET https://www.hackerrank.com/rest/contests/master/hackers/{username}/profile` and `/rest/hackers/{username}/badges`. | No auth configured. Live call returned profile-shaped data. Badge endpoint failure is converted to an empty list. No cache/retry/rate limit. |
| `get_codechef_stats(username: str) -> dict` | `GET https://www.codechef.com/users/{username}`; parses HTML using BeautifulSoup selectors `.rating-number`, `.rating`, and text matching `Total Problems Solved`. | No auth configured. Live `tourist` call returned the expected field shape. That does not verify the page represented a valid profile or that selectors extracted accurate values. No cache/retry/rate limit. |
| `web_search(query: str, max_results: int = 6) -> list[dict]` | If configured, `POST https://api.tavily.com/search`; otherwise/failure, `POST https://html.duckduckgo.com/html/` and parses HTML. | Tavily key was unset/placeholder, so Tavily was not live-tested. DuckDuckGo fallback returned results both through `/discover/jobs` and a direct adapter call. Tavily exceptions/non-200 are silently ignored in favor of fallback; no cache/rate limit. |

The `.env` file was not read or printed in the report. The live configuration check reported `GROQ_API_KEY` set; `TAVILY_API_KEY`, `ELEVENLABS_API_KEY`, and `GITHUB_TOKEN` unset/placeholder.

## Phase 2 — Does it run?

### Dependencies

Command: AST comparison of imports under `backend/app` with `backend/requirements.txt`, using the project virtual environment.

Missing from `requirements.txt` but imported by application code:

- `mcp` — imported by both MCP server modules.
- `pypdf` — imported by `backend/app/api/routes/resume.py`.
- `beautifulsoup4` (import name `bs4`) — imported by `backend/app/sdk/ark_tools.py`.

These packages happened to be installed in the current `.venv`; that is why the local server imported. A fresh install from `requirements.txt` is not reproducible and is expected to fail on these imports. No declared requirement was clearly unused: `python-multipart` supports the upload route, `python-dotenv` supports `.env` loading, `aiosqlite` is the DB driver, and Uvicorn is the documented server command.

### Environment variables

`backend/app/core/config.py::Settings` reads `GROQ_API_KEY`, `GROQ_MODEL`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `TAVILY_API_KEY`, `GITHUB_TOKEN`, `DATABASE_URL`, and `CODE_MODE_TIMEOUT_SEC`. All eight names appear in `backend/.env.example`.

Mismatches:

- `.env.example` sets `GROQ_MODEL=llama-3.3-70b-versatile`; the `Settings` default is `qwen/qwen3.8-27b`. The live Groq error named `qwen/qwen3.8-27b`, confirming the configured model used in this audit.
- `backend/app/services/voice_service.py::text_to_speech_base64` attempts `getattr(settings, "ELEVENLABS_MODEL_ID", "eleven_flash_v2_5")`, but `ELEVENLABS_MODEL_ID` is not a `Settings` field and is absent from `.env.example`. With `extra="ignore"`, configuring that extra variable will not make it an actual setting; the fallback model is used.
- No MCP/Cloudflare Code Mode connection URL or credential setting exists.

### Server startup

Command run from `backend/`:

```sh
PYTHONDONTWRITEBYTECODE=1 DATABASE_URL=sqlite+aiosqlite:///:memory: .venv/bin/uvicorn app.main:app --port 8000 --host 127.0.0.1
```

Startup output:

```text
INFO:     Started server process [34806]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
```

No startup error occurred. `GET /health` returned HTTP 200. The server was stopped after testing. The in-memory DB override avoided writing to project data.

### Endpoint smoke tests

Tests used synthetic resume/interview content and public test usernames. The server used in-memory SQLite. Responses were checked against declared response models where present.

| Endpoint | Result | Schema/data assessment |
|---|---|---|
| `POST /resume/tailor` | HTTP 200 | Valid `ResumeTailorResponse`; generated Markdown body length 1,682 characters. No external profile handles were provided. Whether Code Mode executed is **UNVERIFIED** because tool execution is not logged. Generated resume claims are not independently validated. |
| `GET /resume/history` | HTTP 200 | Returned a list with the synthetic row just written to the in-memory DB. It was real persisted data for this process, not proof of on-disk persistence. No response model declared. |
| `POST /interview/start` | HTTP 200 | Valid `InterviewStartResponse`, 3 questions; `degraded=true`, notice: “The AI interviewer did not return questions, so these are practice questions.” Canned fallback content, not live model-generated questions. Root cause **UNVERIFIED** because `_ask` suppresses exceptions. |
| `POST /interview/answer` | HTTP 200 | Valid `InterviewAnswerResponse`; synthetic answer got score 3; session unfinished. This endpoint returned a parseable evaluation; score is model judgment, not objectively validated. |
| `POST /discover/jobs` | HTTP 200 | Returned 8 raw search results. The search response is external search data, but job availability/authenticity was not checked. |
| `POST /discover/courses` | HTTP 200 | Returned 5 courses. Search links are sourced from search results; `hours`/`level` enrichment is not checked against those pages. No response model declared. |
| `POST /discover/hackathons` | HTTP 500 | Uncaught Groq `RateLimitError`; model error said output-token request estimate 1,032 exceeded 1,000 OTPM. The organization identifier in the raw log is intentionally omitted. |
| `POST /tracker/progress` | HTTP 500 | Same uncaught Groq rate-limit error after the route fetched requested stats. The `TrackerResponse` schema could not be validated because no response was returned. |

The 500s arise because `backend/app/agents/orchestrator.py::run_agent` does not catch Groq API exceptions. Discovery routes and tracker call it directly. The interview helper `_ask` catches all exceptions and substitutes an empty response, resulting in fallback questions rather than a visible provider error.

### Database

`backend/ark.db` was absent. `DATABASE_URL` resolved to `sqlite+aiosqlite:///./ark.db`; the configured target is relative to the process working directory. `backend/app/core/database.py::init_db` runs `Base.metadata.create_all()` at startup.

An in-memory SQLite schema generated from `Base.metadata` contained:

```text
interview_sessions: id, aimed_role, company, round_type, current_index,
questions_json, transcript_json, feedback_summary, score, created_at
tailored_resumes: id, aimed_role, target_company, original_resume,
tailored_json, created_at
```

These columns match `InterviewSession` and `TailoredResume` in `backend/app/models/db_models.py`. A pre-existing persistent database schema could not be checked because the expected `backend/ark.db` file was absent. No migration framework is present; startup uses `create_all`.

## Phase 3 — Agent and Code Mode internals

### Orchestrator flow

Evidence: `backend/app/agents/orchestrator.py::run_agent`, `load_skills`.

1. If `GROQ_API_KEY` is empty, `run_agent` returns a text message rather than raising.
2. It creates a synchronous `Groq` client and loads each requested skill Markdown into the system prompt. Missing skill files are silently skipped.
3. If `use_code_mode=True`, it appends a static list of SDK functions and declares one Groq tool named `execute_python`, whose only argument is Python source.
4. It calls `client.chat.completions.create` with the configured model and `tool_choice="auto"`.
5. If Groq returns a `execute_python` call, the code string is passed to `execute_python_code`; stdout/error text becomes the tool result sent back to Groq.
6. It permits up to five loop iterations. There is no separate retry policy for Groq/network errors. Tool argument JSON parsing and Groq request exceptions can propagate. After five iterations, it returns “Agent reached max iterations without a final response.”
7. `run_agent` does not log tool calls, usage counts, or latency.

Code Mode is enabled at `backend/app/api/routes/resume.py::parse_and_tailor`. Tracker and interview paths disable it; hackathon/course discovery call SDK fetchers directly, and job discovery calls provider services directly.

### Sandbox review

Evidence: `backend/app/agents/sandbox.py::execute_python_code`; `backend/app/core/config.py::Settings`.

- Uses `tempfile.NamedTemporaryFile`, then `subprocess.run([sys.executable, tmp.name], cwd=backend_root, ...)`.
- Timeout is `CODE_MODE_TIMEOUT_SEC`, default 10 seconds.
- Captures stdout/stderr but has no output byte/character cap, CPU/memory/process limits, or isolation boundary.
- `env = os.environ.copy()` passes the full inherited process environment to generated code. In this audit, the API keys were loaded into Pydantic settings from `.env` but were not present in `os.environ`; therefore, it would be inaccurate to say those `.env` values are necessarily copied into the child's environment. However, the child runs as the same OS user with `cwd=backend_root`, so generated code can read accessible backend files (including `.env`) or import `app.core.config.settings`.
- The subprocess runs as the same OS user, with normal filesystem and network access. The temporary file is not a container, Wasm sandbox, or Cloudflare Dynamic Worker.
- A timeout and subprocess boundary do not prevent generated code from reading accessible files/environment or making network requests. This is unsafe for untrusted/public input.
- A broad exception handler returns a string “Sandbox execution failure”; it does not log structured diagnostics.

### Skills

`load_skills(skill_names)` reads `<agents>/skills/<name>.md` and joins file contents with separators. `run_agent` puts that joined text in the Groq `system` message. The skill files are:

- `backend/app/agents/skills/resume_tailor.md`: ATS-focused resume rewrite instructions.
- `backend/app/agents/skills/interviewer.md`: interview round, scoring, and feedback constraints.
- `backend/app/agents/skills/researcher.md`: platform research instructions; it refers to `ark_sdk.ark_tools`, which does not match the actual import package name `app.sdk.ark_tools`.

### MCP presence and token accounting

**Is MCP code present? Yes.** `backend/app/mcp_servers/coding_profiles_mcp.py` and `discovery_mcp.py` import `MCPServer` and decorate seven functions with `@mcp.tool()`. A local MCP client handshake and `tools/list` succeeded:

```text
coding_profiles_mcp: fetch_leetcode_progress, fetch_github_profile,
fetch_hackerrank_badges, fetch_codechef_rating
discovery_mcp: search_upcoming_hackathons, search_skill_courses,
search_job_postings
```

Launching the modules with `python -m` also printed `RuntimeWarning` that each module had already been imported by `app.mcp_servers` before `runpy` executed it. Tool listing still succeeded.

**Is an MCP client wired into the ARK agent? No.** Searches of application code show MCP server imports but no MCP client/connection manager. `backend/app/main.py` does not start or mount MCP servers. MCP servers are standalone; they wrap direct SDK functions. The current Groq tool is manually declared Python `execute_python`, not an MCP call.

**Token/latency tracking:** No application token or per-request latency tracking was found. `run_agent` does not read Groq response usage metadata. No `prompt_tokens`, `completion_tokens`, or request metrics are recorded.

## Phase 4 — Platform adapter details

See `backend/app/sdk/ark_tools.py` function-specific details in Phase 1. Common limitations:

- No application caching or per-provider rate limiting was found.
- No automatic retry/backoff is implemented.
- GitHub's token is optional, but the live unauthenticated test got 403. The adapter mislabels all non-200 user responses as “user not found.”
- LeetCode, HackerRank, CodeChef, and DuckDuckGo calls returned response-shaped data in this test. Response shape alone does not verify scraped values or profile correctness.
- CodeChef is the only coding-profile adapter using HTML scraping; GitHub/LeetCode/HackerRank use HTTP API endpoints.
- Tavily was not tested because its configured key was absent. `web_search` fell back to DuckDuckGo and produced results.

## Phase 5 — README checklist reconciliation

Statuses refer to actual code and the smoke tests above, not README checkboxes.

| README checklist item | Status | Reconciliation |
|---|---|---|
| FastAPI `/resume/tailor` and `/resume/history` endpoints | **VERIFIED WORKING** | Both returned 200 in the audit run; tailor response matched its Pydantic model. |
| `resume_tailor` prompt + SQLite storage | **EXISTS BUT PERSISTENCE UNVERIFIED** | Prompt and model exist; history saw the row in in-memory SQLite. No pre-existing persistent DB file was present. |
| PDF/DOCX upload and parsing | **EXISTS BUT BROKEN for DOCX** | `/resume/upload` parses `.pdf` with `pypdf`; all other extensions are decoded as UTF-8. UI accepts `.doc`/`.docx`, but there is no DOCX parser. |
| Download tailored resume as PDF | **MISSING** | UI downloads Markdown (`frontend/src/pages/Resume.jsx`); no PDF generator/endpoint found. |
| Frontend resume UI integration | **README WRONG** | `frontend/src/pages/Resume.jsx` uploads and calls the backend. |
| Interview start/answer endpoints and session transcript storage | **EXISTS; AI START DEGRADED IN TEST** | Start/answer returned valid response models; start reported fallback questions. SQLAlchemy model and route persist sessions. |
| ElevenLabs TTS integration | **EXISTS UNTESTED** | `voice_service.py::text_to_speech_base64` calls ElevenLabs, but key was unset, so live TTS was not tested. |
| Speech-to-text pending | **README WRONG** | `frontend/src/hooks/useListen.js::useListen` uses the browser Web Speech API; support depends on browser. |
| Frontend interview room pending | **README WRONG** | `frontend/src/pages/Interview.jsx` calls start/answer APIs and uses speech hooks. |
| Hackathon endpoint using Code Mode + Tavily | **README WRONG / ENDPOINT BROKE IN TEST** | `find_hackathons` calls `web_search` directly and then `run_agent(... use_code_mode=False)`. Tavily key was unset; the request returned 500 from Groq. |
| Frontend hackathon feed/filters pending | **README WRONG** | `frontend/src/pages/Hackathons.jsx` calls the API and filters returned events. |
| Course endpoint using Code Mode + Tavily | **README WRONG** | `find_courses` uses direct search plus `run_agent(... use_code_mode=False)`; Tavily was unavailable. The endpoint returned 200 via fallback. |
| Frontend course UI pending | **README WRONG** | `frontend/src/pages/Courses.jsx` calls the backend and filters courses. |
| Job discovery endpoint using Code Mode + Tavily | **README WRONG** | `find_jobs` returns raw `web_search` results; no Code Mode or LLM formatting. It returned 200 using DuckDuckGo fallback. |
| Frontend job board/resume-match scoring | **IMPLEMENTED SINCE AUDIT** | Current `Jobs.jsx` is registered in `App.jsx`, linked from the sidebar and Landing page, and supports search plus resume matching. |
| `/tracker/progress` endpoint | **EXISTS BUT BROKEN IN TEST** | The endpoint exists and fetched adapters, but the uncaught Groq rate-limit error produced HTTP 500. |
| Four coding-profile adapters | **EXISTS; MIXED LIVE RESULTS** | Direct adapter calls returned LeetCode/CodeChef/HackerRank data shapes; GitHub returned 403. No automated adapter tests exist. |
| Frontend progress dashboard and charts pending | **README WRONG / PARTIAL** | `frontend/src/pages/Progress.jsx` is a dashboard. A real historical solves chart is not present; `Mountain.jsx` renders a visual route with pins that all link to LeetCode's homepage. |

Other documentation mismatches: README describes “Cloudflare Code Mode” and a sandbox, but the implementation is Groq + a Python subprocess. Its tech stack says Llama 3.3 while the live configured model was Qwen. `progress.md` claims Code Mode has been verified, but no tool-call execution logs exist; this audit did not establish that the generated script actually executed during `/resume/tailor`.

## Phase 6 — Frontend

### Pages and backend calls

`frontend/src/App.jsx::ROUTES` registers the pages below. `frontend/src/api.js::apiRequest` targets hardcoded `http://localhost:8000`.

| Page | Backend or mock status |
|---|---|
| `Landing.jsx` | Navigation/landing UI. Its voice demo types the constant `SPOKEN = 'Practice a Google interview'`; it is not microphone transcription. |
| `Resume.jsx` | Calls `/resume/upload`; downloads Markdown. Its displayed “match score” is computed locally as `62 + applied edits * 10`, capped at 96; it is not an AI/ATS score. |
| `Vault.jsx` | Calls resume history/delete routes. |
| `Interview.jsx` | Calls interview start/answer/company routes; uses browser speech recognition/synthesis. The displayed start “tool call” row is a UI event, not an actual MCP call. |
| `InterviewHistory.jsx` | Calls interview history/detail/delete routes. |
| `Progress.jsx` | Calls `/tracker/progress`; UI shows a “live Code Mode SDK” badge, but there is no MCP/Code Mode connection in this route. |
| `Courses.jsx` | Calls `/discover/courses`. |
| `Hackathons.jsx` | Calls `/discover/hackathons`. |
| `Login.jsx` | Not backed by the FastAPI API. Login submit only navigates; OAuth links point to port 3001. |

Audit-time component/hook inventory: `Cat.jsx`, `Koi.jsx`, `Mountain.jsx`, `Orb.jsx`, and `Sidebar.jsx`; `useListen.js` was recorded as browser speech recognition and `useSpeech.js` as browser speech synthesis. The current voice implementation instead uses `MediaRecorder` with ElevenLabs STT/TTS routes; live ElevenLabs playback remains unverified. `Mountain.jsx` has a hardcoded LeetCode homepage URL for all interactive pins.

No `frontend/src/mock` directory appeared in the filtered tree. Some displayed behaviors remain demo/static as described above. The production Vite build succeeded; output was directed to `/tmp` so this audit did not create a new build artifact inside the project.

## Security issues and top 10 blockers

| Rank | Severity | Blocker | Evidence |
|---:|---|---|---|
| 1 | Critical | Generated Python is not safely sandboxed; it executes as the app user with filesystem/network access and inherits the process environment. Even though `.env` values were not in `os.environ` in this audit, the subprocess runs from the backend directory and can read accessible files or import settings. | `backend/app/agents/sandbox.py::execute_python_code`; only timeout is enforced. |
| 2 | Critical | No backend authentication/authorization or user scoping. Resume/interview rows are global; frontend login does not authenticate. | `backend/app/main.py`; `backend/app/models/db_models.py`; `frontend/src/auth.jsx`; `frontend/src/pages/Login.jsx::submit`. |
| 3 | High | Wildcard CORS plus credentials is configured. | `backend/app/main.py` sets `allow_origins=["*"]` and `allow_credentials=True`. |
| 4 | High | Groq exceptions propagate as 500s; live tracker and hackathon requests failed on the configured model's output-token rate cap. | `backend/app/agents/orchestrator.py::run_agent`; endpoint smoke-test logs. |
| 5 | High | Fresh backend installation is missing runtime dependencies `mcp`, `pypdf`, and `beautifulsoup4`. | Imports in `mcp_servers/*.py`, `api/routes/resume.py`, and `sdk/ark_tools.py`; absent from `requirements.txt`. |
| 6 | High | Public profile/search providers have no caching, retry/backoff, or app-level rate limits; GitHub test returned 403 and is mislabeled as “user not found.” | `backend/app/sdk/ark_tools.py::get_github_stats` and other adapters. |
| 7 | High | Discovery model enrichment is not source-validated, no response schemas are declared, and the hackathon path returned 500. | `backend/app/api/routes/discovery.py::find_courses`, `find_hackathons`, `find_jobs`. |
| 8 | Medium | Resume upload accepts file types the backend does not parse (DOC/DOCX) and has no explicit size/content validation. | `frontend/src/pages/Resume.jsx` accepts `.doc,.docx`; `upload_resume_file` only parses PDF specially and UTF-8-decodes other files. |
| 9 | Medium | UI communicates live MCP/Code Mode states that are not wired to those routes; one dashboard metric is synthetic. | `frontend/src/pages/Progress.jsx`, `Interview.jsx`, `Resume.jsx`. |
| 10 | Medium | No tracked automated tests or migrations were found; live integration regressions are not caught automatically. | `git ls-files '*test*' '*spec*'` returned no tracked test files; DB setup is `create_all` in `database.py::init_db`. |

Secret handling: `backend/.env` exists but is ignored by `.gitignore` and is not tracked by Git. No API key values were printed. No hardcoded key assignment was found by the source search used in this audit; this was not a dedicated secret-scanner run.

## Gaps versus a Cloudflare-style MCP Code Mode architecture

Cloudflare's [Code Mode article](https://blog.cloudflare.com/code-mode/) and [MCP Code Mode documentation](https://developers.cloudflare.com/agents/tools/codemode/mcp/) describe MCP tools exposed as typed TypeScript methods and composed inside a Worker sandbox. The current implementation does **not** implement that architecture. Cloudflare's reference generates TypeScript definitions; the Python stubs mentioned below are an additional desired bridge layer, not a Cloudflare feature.

| Desired piece | Current state |
|---|---|
| MCP client manager that connects ARK's agent to provider MCP servers | **Absent.** Only MCP server definitions exist; the FastAPI app does not start/connect to them. |
| One compact model-facing Code Mode operation that invokes MCP tools | **Partially similar, not equivalent.** Groq sees one `execute_python` function, but its code imports local Python functions directly; it does not call MCP. |
| Auto-generated Python/TypeScript stubs from MCP tool schemas | **Absent.** `orchestrator.py::TOOLS` and `CODE_MODE_SYSTEM_ADDENDUM` are handwritten and statically list SDK functions. |
| Progressive `search_tools()` / describe/discovery operation | **Absent.** There is no tool catalog search; static names are sent in the prompt. |
| TypeScript API and Cloudflare Dynamic Worker execution | **Absent.** Runtime is Python `subprocess.run`. |
| Localhost bridge with provider credentials kept outside the code sandbox | **Absent.** The child shares the app user's filesystem and can import settings/read accessible `.env`; `os.environ.copy()` also passes all exported parent variables. |
| Scraping/API fallback when MCP is unavailable | **Not implemented as an MCP fallback path.** Existing direct SDK adapters can serve as fallbacks in a future integration, but current routes use them as the primary path. |

The standalone MCP servers are a useful starting point, but are not an agent connection manager and do not by themselves provide Cloudflare's Code Mode execution model.

## Recommended next steps

1. Replace or isolate `execute_python_code` before exposing resume/user input to it; do not pass application secrets into generated-code execution.
2. Implement backend authentication and per-user authorization before making stored resumes/interviews accessible beyond local development.
3. Declare and pin the missing Python dependencies; add a clean-venv startup check.
4. Add explicit Groq `max_tokens`/model-limit handling and catch provider errors at the API boundary; preserve a visible degraded/error state rather than uncaught 500s.
5. Build an MCP client manager and test connection lifecycle, tool listing, schema mapping, and error handling against the existing servers.
6. Add the Code Mode TypeScript API/sandbox and a credential-holding host bridge; keep API keys out of generated code. Add a direct SDK/scraping fallback only when MCP connection/tool calls fail, and report which source produced the result.
7. Add provenance/URL/source fields and validation for discovery results; distinguish search snippets from verified active jobs/events/courses.
8. Correct upload validation and add real DOCX parsing or remove DOCX from the accepted UI types; impose request/file size limits.
9. Fix auth port/API mismatch and remove static/demo labels that imply live MCP/Code Mode if no such connection exists.
10. Add adapter/unit/integration tests and database migrations; record model/provider usage, latency, MCP call outcomes, and fallback use without logging secrets or resume bodies.
