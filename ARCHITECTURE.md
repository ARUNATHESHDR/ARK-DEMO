# ARK Architecture

This describes the code that exists in this repository. It separates the main application from optional standalone components.

## System overview

```mermaid
flowchart LR
    Browser["React / Vite client"] -->|"JSON or multipart HTTP"| API["FastAPI application"]
    API --> Routers["Feature routers"]
    Routers --> Services["Services and provider adapters"]
    Routers --> DB[("SQLite via SQLAlchemy")]
    Services --> Gemini["Gemini API"]
    Services --> Providers["GitHub, LeetCode, job, course, hackathon and voice providers"]

    Routers --> Agent["Gemini agent orchestrator"]
    Agent --> Gemini
    Agent --> Runner{"CLOUDFLARE_CODEMODE_URL"}
    Runner -->|"set"| Worker["Cloudflare Worker"]
    Runner -->|"unset"| Subprocess["Local Python subprocess"]
    Worker --> WorkerTools["GitHub and LeetCode helpers"]
    Subprocess --> SDK["backend/app/sdk helpers"]
```

The browser can also call the FastAPI server directly when `VITE_API_BASE_URL` or per-page API defaults are used. In the normal Vite setup, `frontend/src/api.js` uses same-origin paths that Vite proxies to port `8000`.

## Component boundaries

| Path | Responsibility |
| --- | --- |
| `frontend/src/App.jsx` | Hash-route registration and application providers |
| `frontend/src/api.js` | Shared resume, interview, tracker, discovery, and voice API calls |
| `frontend/src/pages/` | Feature pages |
| `frontend/src/components/` | Shared visual components |
| `backend/app/main.py` | FastAPI lifespan, CORS, middleware, router registration, health endpoint |
| `backend/app/api/routes/` | HTTP validation and feature orchestration |
| `backend/app/services/` | Resume, interview, discovery, voice, and external-data logic |
| `backend/app/agents/` | Gemini prompts, tool calls, usage accounting, and runner selection |
| `backend/app/sdk/ark_tools.py` | Python helpers used by the local execution path |
| `backend/app/models/` | Pydantic request/response schemas and SQLAlchemy entities |
| `backend/app/core/` | Environment settings and async database lifecycle |
| `codemode-worker/` | Optional standalone JavaScript execution Worker |
| `job_mcp/` | Standalone MCP-style job search implementation |

## FastAPI startup

`main.py` creates the app, registers all route modules, initializes SQLite tables during the FastAPI lifespan, and records request method, path, status, latency, and a short device identifier. The observability middleware excludes observability polling and reset requests.

CORS allows all origins, methods, and headers. This is suitable for local development but not for an internet-facing deployment.

## Request flows

### Resume tailoring

1. `/resume/tailor` accepts text and role metadata.
2. `/resume/upload` accepts a multipart file and extracts text with PDF or text handling.
3. The resume service profiles the text and optional public coding handles.
4. Gemini receives role and profile context and produces the tailored result.
5. `/resume/save` stores a separate saved copy; `/resume/history` reads saved results.

The database model stores the original resume text and tailored JSON together with role and company fields.

### Mock interview

1. `/interview/start` creates an `InterviewSession`.
2. Gemini generates interview questions using the role, company, round type, resume context, and interviewer skill prompt.
3. `/interview/answer` evaluates each answer and stores the transcript and feedback.
4. The route marks the session complete when the final question has been answered.
5. History and detail endpoints read persisted sessions; delete removes a session.

Voice is optional: the route can request ElevenLabs TTS for interviewer messages and uses the voice route for browser STT.

### Coding profiles and applications

The tracker fetches public platform data through service adapters:

- GitHub
- LeetCode
- HackerRank
- CodeChef

Successful profile snapshots are deduplicated by `(platform, username)`. Job applications are independent SQLite rows and support status, application date, and notes.

No FastAPI login or ownership column associates a record with a user.

### Discovery

| Feature | Provider path |
| --- | --- |
| Jobs | Himalayas, Arbeitnow, and Jobicy adapters; normalization and deterministic skill/title/preferences ranking |
| Courses | Tavily when configured; DuckDuckGo fallback |
| Hackathons | Devpost, Devfolio, and Unstop adapters |
| Resume/vault jobs | Reuse resume text or a saved tailored resume to derive search terms and rank jobs |

Discovery responses are third-party data, not ARK-owned verified listings.

### Voice

The voice routes provide:

- Configuration and voice status
- ElevenLabs text-to-speech
- ElevenLabs speech-to-text
- Text or audio navigation hints

Voice status confirms configuration fields; it does not prove provider account validity.

### Code Mode

The agent loads Markdown skill prompts, optionally adds a Code Mode tool description, and sends the prompt to Gemini. Gemini may return `execute_code` tool calls.

```mermaid
sequenceDiagram
    participant Route as FastAPI route
    participant Agent as Orchestrator
    participant Gemini
    participant Runner as Local or Cloudflare runner
    Route->>Agent: Prompt plus use-code-mode setting
    Agent->>Gemini: System skills and user prompt
    Gemini-->>Agent: Final text or execute_code
    Agent->>Runner: Generated Python or JavaScript
    Runner-->>Agent: Printed or structured output
    Agent->>Gemini: Tool result
    Gemini-->>Agent: Final text
    Agent-->>Route: Content and usage metrics
```

- The orchestrator sets `max_tool_rounds = 5` and `max_requests = 6` when Code Mode is enabled.
- After the limit is reached, it asks Gemini for a final answer and records a limit result if it does not finish.
- Local execution uses `subprocess.run` with the repository's Python executable and `backend/app/sdk/ark_tools.py` imports.
- Cloudflare execution posts JSON to the configured URL, automatically appending `/execute` when needed.
- The worker exposes GitHub and LeetCode helper objects and evaluates submitted JavaScript with `new Function`.

These runners execute generated code and must not be treated as trusted sandboxes or public unauthenticated services.

### Metrics and observability

The orchestrator keeps the last usage entries in process memory. Each record contains token totals, Gemini request count, completion state, stop reason, label, and Code Mode mode. Restarting the backend clears it.

The `/api/metrics/benchmark` route runs both modes but uses different prompt shapes; its output is not an apples-to-apples benchmark. The UI also swaps benchmark/historical bar values and negates the displayed savings percentage. The UI must not be used to claim a measured token reduction.

The HTTP observability store is also process-local and records recent request activity for the dashboard.

## Persistence

SQLite is the default database.

| Table | Data |
| --- | --- |
| `tailored_resumes` | Role, company, original resume text, tailored JSON, creation time |
| `job_applications` | Job details, URL deduplication, status, dates, notes |
| `interview_sessions` | Role, company, round, questions, transcript, feedback, and score |
| `coding_profile_snapshots` | Platform, username, fetched stats, and fetch time |

Database initialization calls SQLAlchemy `create_all`. It does not run migrations or alter existing schemas.

## API route map

| Router | Prefix |
| --- | --- |
| Resume | `/resume` |
| Interview | `/interview` |
| Discovery | `/discover` |
| Tracker | `/tracker` |
| Voice | `/voice` |
| Metrics | `/api/metrics` |
| Observability | `/api/observability` |
| W/HACKIEST | `/api/whackiest` |

FastAPI exposes interactive schemas at `/docs` and `/redoc`.

## Standalone components

### Cloudflare Worker

`codemode-worker/` is a separate deployment built with Wrangler. It has `/health` and `/execute` routes and is not required for local ARK features unless `CLOUDFLARE_CODEMODE_URL` is set.

The current Worker source does not authenticate callers and should not be deployed publicly without an authorization or proxy layer.

### MCP servers

`backend/app/mcp_servers/` contains standalone coding-profile and discovery MCP entry points. They are not imported by `main.py` or by the Code Mode orchestrator.

`job_mcp/` is a separate FastMCP server that searches job providers over stdio. It has its own dependencies and tests.

## Security and deployment boundaries

- There is no backend authentication or authorization.
- CORS is unrestricted.
- API keys are read from `backend/.env` and must remain outside source control.
- SQLite records are demo-local and have no user partition.
- Generated code execution is not isolated for untrusted input.
- The Cloudflare endpoint needs caller authentication.
- Live source availability, provider limits, and provider API changes are runtime dependencies.
- No migrations, TLS, secret manager, or production database is configured.
