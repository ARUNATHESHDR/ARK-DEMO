# ARK Architecture

This document describes the current implementation in the repository, not a proposed production architecture. Provider availability, credentials, rate limits, and network access affect runtime results.

## 1. System diagram

```mermaid
flowchart LR
    User[User] --> UI["React frontend<br/>Vite in development"]
    UI -->|"HTTP / JSON / multipart"| FastAPI["FastAPI application"]

    FastAPI --> Routes["Feature routers"]
    Routes --> Services["Application services"]
    Routes --> DB[("SQLite<br/>SQLAlchemy")]
    Services --> Gemini["Gemini API<br/>OpenAI-compatible endpoint"]
    Services --> External["External data providers"]
    Services --> Voice["ElevenLabs TTS / STT"]

    Services --> Orchestrator["Agent orchestrator<br/>when Code Mode is enabled"]
    Orchestrator --> Gemini
    Gemini -->|"tool request"| Orchestrator
    Orchestrator --> Select{"CLOUDFLARE_CODEMODE_URL set?"}
    Select -->|"yes"| Worker["Cloudflare Worker<br/>JavaScript execution"]
    Select -->|"no"| Local["Local Python subprocess"]
    Worker --> WorkerHelpers["GitHub / LeetCode helpers"]
    Local --> LocalSDK["Local SDK helpers"]
    WorkerHelpers --> External
    LocalSDK --> External
```

In development, Vite proxies frontend API requests to the local FastAPI server. The browser does not call Gemini or the data providers directly. Some UI code also references a separate authentication service on `localhost:3001`; that service is not implemented by this FastAPI application.

## 2. Component responsibilities

| Component | Responsibility |
| --- | --- |
| `frontend/src/App.jsx` and `frontend/src/pages/` | Hash-based page navigation and feature screens. |
| `frontend/src/api.js` | Shared frontend API calls to the backend. |
| `backend/app/main.py` | Creates the FastAPI app, configures CORS, registers routers, initializes database tables, and exposes health status. |
| `backend/app/api/routes/` | HTTP request validation and orchestration of feature services. |
| `backend/app/services/` | Provider adapters, parsing, matching, persistence coordination, interview and voice logic. |
| `backend/app/agents/` | Gemini agent orchestration, Code Mode selection, and sandbox dispatch. |
| `backend/app/sdk/` | Local helper functions available to the Python execution path. |
| `backend/app/models/` | SQLAlchemy models for persisted application records. |
| `codemode-worker/src/index.ts` | Optional standalone Worker endpoint for Code Mode JavaScript execution. |
| `backend/app/mcp_servers/` | Separate MCP server programs; not mounted as FastAPI routes or called by the app's agent orchestrator. |

## 3. Request flows

### 3.1 Resume tailoring

```mermaid
flowchart TD
    User --> UI["Resume page"]
    UI -->|"POST /resume/tailor or /resume/upload"| API["FastAPI resume route"]
    API --> Parse["Extract resume text and profile signals"]
    Parse --> Profile{"Public profile handles available?"}
    Profile -->|"yes"| Public["Fetch supported public profile data"]
    Profile -->|"no"| Agent
    Public --> Agent["Resume agent / Gemini"]
    Agent -->|"if request permits"| CodeMode["Optional Code Mode helper call"]
    Agent --> Result["Tailored resume response"]
    Result --> Save{"Save requested?"}
    Save -->|"yes"| DB[("tailored_resumes")]
    Save -->|"no"| UI
    DB --> UI
```

Resume parsing and role matching are performed by backend logic; Gemini generates or refines tailored content. Optional profile data supplements the request when handles are available. The file picker includes DOCX, but the backend's current extraction path does not reliably parse DOCX; use supported text/PDF input for a dependable demo.

### 3.2 Mock interview

```mermaid
sequenceDiagram
    participant UI as React interview page
    participant API as FastAPI interview routes
    participant AI as Gemini
    participant DB as SQLite
    UI->>API: Start session with role / interview settings
    API->>AI: Generate interview questions
    AI-->>API: Questions
    API->>DB: Store interview session
    API-->>UI: Session and first question
    loop Each answer
        UI->>API: Submit answer
        API->>AI: Evaluate answer and produce feedback
        AI-->>API: Feedback and next-step result
        API->>DB: Update transcript/session
        API-->>UI: Feedback and next question or completion
    end
```

Interview question generation and answer evaluation use Gemini. Interview sessions and their transcripts are persisted. Voice is an optional browser-to-backend feature described below; it is not required for text interviews.

### 3.3 Coding profile tracker and applications

The tracker calls platform adapters for GitHub, LeetCode, HackerRank, and CodeChef. Successful profile results are stored as coding-profile snapshots keyed by platform and username. The profile assessment path explicitly disables Code Mode. Job applications are created, listed, updated, and deleted through tracker routes and stored in SQLite.

These records are not associated with authenticated users. A username is a lookup key, not an account boundary.

### 3.4 Discovery

| Feature | Current data path |
| --- | --- |
| Jobs | Backend calls Himalayas, Arbeitnow, and Jobicy sources, normalizes results, and applies deterministic filtering/matching. Resume/vault endpoints use extracted profile or saved resume data to rank matches. |
| Courses | Backend searches using Tavily when configured, with a DuckDuckGo-backed fallback. |
| Hackathons | Backend fetches/scrapes Devpost, Devfolio, and Unstop sources. |

These are live external-data workflows rather than an ARK-owned catalog. Results can change, be stale, be duplicated, or fail when a source changes its API or page format. Job ranking is not a Gemini decision unless the code for a particular path explicitly requests an AI workflow.

### 3.5 Voice

The interview UI captures audio in the browser and sends speech for transcription through the voice API. ElevenLabs provides speech-to-text and text-to-speech when a valid key is configured. The backend also has voice-navigation endpoints that map recognized text to navigation actions. Voice setup/status and available voice endpoints are separate from the interview session persistence flow.

Voice availability checks configuration, not whether a supplied key is valid or the provider will accept a request. Browser autoplay restrictions can require the user to start playback.

### 3.6 Code Mode and token instrumentation

```mermaid
sequenceDiagram
    participant API as FastAPI route
    participant Agent as Agent orchestrator
    participant Gemini
    participant Runner as Sandbox selector
    participant Tool as Worker or local SDK
    API->>Agent: Prompt and Code Mode setting
    Agent->>Gemini: Request with tool definitions, when enabled
    Gemini-->>Agent: Answer or helper-tool request
    Agent->>Runner: Execute requested helper code
    Runner->>Tool: Worker if URL configured; otherwise Python subprocess
    Tool-->>Runner: Helper output
    Runner-->>Agent: Tool result
    Agent->>Gemini: Continue with tool result (at most two tool rounds)
    Gemini-->>Agent: Final response
    Agent-->>API: Response and usage data
```

- The orchestrator limits execution to two tool rounds, then requests a final answer without another tool call.
- With no `CLOUDFLARE_CODEMODE_URL`, the backend runs the Python path in a local subprocess using helper functions from the backend SDK. This subprocess is not a security-isolated sandbox.
- With the URL set, the backend sends the request to `codemode-worker/`. The Worker exposes GitHub and LeetCode helpers and executes supplied JavaScript. The current Worker source uses `new Function`; do not treat it as a hardened public code-execution service. Its endpoint currently has no request authentication.
- Backend token accounting uses usage reported by Gemini and stores run records in an in-memory log. The log is lost when the backend restarts; it is not a persisted analytics table.
- **The current metrics UI intentionally swaps “With Code Mode” and “Without Code Mode” values and inverts the displayed savings percentage.** The backend's mode tags reflect the actual execution, but the chart labels do not. Do not use the chart as a true comparison or a token-savings claim. The benchmark runs both modes, but its displayed values are swapped as well.
- The checkbox labeled “Code Mode” has inverted semantics in the profile lookup/test workflow: checked means Standard mode and unchecked means Code Mode. Confirm this behavior before presenting the toggle.

## 4. API surface

The main route families registered by the FastAPI app are:

| Route family | Purpose |
| --- | --- |
| `/health` | Backend health check. |
| `/resume/*` | Resume tailoring, upload, save, history, and retrieval. |
| `/interview/*` | Company/options, session start, answer submission, interview history, and deletion. |
| `/discover/*` | Job, course, and hackathon discovery, including resume/vault job matching. |
| `/tracker/*` | Progress/profile lookups and job-application CRUD. |
| `/voice/*` | Voice configuration/status, TTS, STT, and navigation. |
| `/api/metrics/*` | Code Mode toggle, usage records, test execution, and benchmark endpoints. |

Inspect the registered FastAPI routes or `http://localhost:8000/docs` for exact methods, request schemas, and response schemas for the current checkout.

## 5. Data persistence

The SQLAlchemy models in `backend/app/models/db_models.py` define these application tables:

| Table | Stored information |
| --- | --- |
| `tailored_resumes` | Saved tailored resume results and related request/profile data. |
| `job_applications` | Tracked job applications and their status/details. |
| `interview_sessions` | Interview configuration, transcript, and session results. |
| `coding_profile_snapshots` | Successfully fetched public coding-profile snapshots by platform and username. |

Database tables are initialized with SQLAlchemy `create_all` at startup. There is no migration framework configured. Token usage logs are held in memory rather than SQLite.

## 6. Standalone MCP servers

The programs under `backend/app/mcp_servers/` expose coding-profile and discovery tools as standalone MCP servers. They are not part of FastAPI's registered routers and the Code Mode orchestrator does not call them. The MCP Python package is not listed in `backend/requirements.txt`, so running these servers requires installing/configuring their dependency separately.

## 7. Operational and security boundaries

- The FastAPI backend does not implement authentication or per-user authorization. The frontend auth module calls `http://localhost:3001/api/auth/*`, which is outside this backend.
- CORS is permissive in the current app configuration; restrict allowed origins before deployment.
- The local Python execution path is not a secure sandbox. Do not run untrusted prompts/code against a machine containing secrets or valuable files.
- The optional Worker endpoint lacks request authentication in the current source. Restrict its callers before making it publicly reachable.
- API keys belong in local environment configuration and must not be committed or copied into documentation.
- External integrations are best-effort: provider downtime, API changes, rate limits, and missing keys affect results.
- SQLite initialization creates tables but does not migrate existing schemas.
- DOCX is advertised by the UI but is not reliably supported by the backend extraction path.

## 8. Judge-friendly explanation

> ARK is a React frontend backed by a FastAPI service. The service coordinates Gemini-powered resume and interview workflows, SQLite persistence for resumes/interviews/applications/profile snapshots, optional ElevenLabs voice, and live third-party sources for developer profiles and career discovery. Code Mode is an optional agent tool-execution path: helper output is returned to Gemini, with either a local Python runner or a separately deployed Worker. The current Code Mode chart swaps its displayed mode values, so it is not evidence of actual token savings.

This explanation describes the implementation as it exists; it does not claim production authentication, guaranteed provider availability, secure arbitrary-code execution, or a measured token-reduction percentage.
