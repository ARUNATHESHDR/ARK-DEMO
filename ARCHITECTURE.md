# ARK Architecture

This document describes the implementation currently present in the repository. ARK is organized as a single-page React/Vite frontend, a FastAPI HTTP backend, provider/application services, a Gemini prompt orchestrator, and a SQLite database.

## System Context

```mermaid
flowchart LR
    User["User"] --> Browser["React 18 / Vite"]
    Browser -->|"JSON or multipart HTTP"| API["FastAPI"]
    API --> Routes["Feature routers"]
    Routes --> Services["Application and provider services"]
    Routes --> DB[("SQLite via SQLAlchemy async")]
    Services --> Gemini["Gemini API"]
    Services --> CodeProfiles["GitHub / LeetCode / HackerRank / CodeChef"]
    Services --> Discovery["Job boards / course search / hackathon providers"]
    Services --> ElevenLabs["ElevenLabs"]
```

The browser talks to FastAPI over HTTP. During Vite development, `/resume`, `/tracker`, `/interview`, `/discover`, and `/voice` are proxied to the backend origin configured by `ARK_BACKEND_URL`, defaulting to `http://127.0.0.1:8000`. In other deployments, `VITE_API_BASE_URL` can provide the backend base URL to the frontend API client.

## Repository Structure

```text
backend/app/
  agents/
    orchestrator.py        Single-request Gemini client and skill loader
    skills/                Interviewer, researcher, and resume-tailor prompts
  api/routes/
    discovery.py            Job, course, and hackathon endpoints
    interview.py            Interview lifecycle and report endpoints
    resume.py               Upload, tailoring, and saved resume endpoints
    tracker.py              Coding profiles and application endpoints
    voice.py                ElevenLabs and navigation endpoints
  core/
    config.py               Environment-backed settings
    database.py             Async engine, session dependency, table initialization
  models/
    db_models.py            SQLAlchemy persistence entities
    schemas.py              Pydantic API request/response models
  services/
    codechef.py             CodeChef profile client
    github.py               GitHub profile and repository client
    hackerrank.py           HackerRank profile and badge client
    job_service.py          Job normalization, filtering, matching, and ranking
    job_sources.py          Himalayas, Arbeitnow, and Jobicy adapters
    leetcode.py             LeetCode solved-count client
    resume_profile.py       Resume skill catalog, section extraction, and evidence
    voice_service.py        ElevenLabs TTS, STT, and voice-list service
    web_search.py           Tavily search with DuckDuckGo fallback
```

The frontend is organized into `src/pages/` for full screens, `src/components/` for shared visual components, `src/hooks/` for browser interactions, `src/api.js` for backend calls, and `src/voice.jsx` for the shared voice context.

## Startup and Configuration

`backend/app/main.py` creates the FastAPI application and registers the resume, interview, discovery, tracker, and voice routers. Its lifespan initializes database tables using SQLAlchemy metadata `create_all`.

`backend/app/core/config.py` loads settings from `backend/.env` and supports:

- Gemini API key and model
- ElevenLabs API key, voice, and model IDs
- Optional Tavily API key
- Optional GitHub API token
- Database URL

`start.sh` and `start.bat` create/install the backend and frontend environments as needed, create `backend/.env` from `.env.example` if missing, and start both development servers.

## Layer Responsibilities

### Frontend

- `App.jsx` maps hash routes to page components and provides the voice context.
- `api.js` centralizes request helpers for JSON and multipart requests and surfaces API errors.
- Page components own screen-level interaction and call backend APIs.
- `voice.jsx`, `useListen`, and `useSpeech` integrate microphone capture, transcription, navigation, and playback.
- Vite proxies local API traffic to FastAPI in development.

### API routes

Route modules validate incoming requests, call services or agents, coordinate database reads/writes, and format responses. They are registered directly in `main.py`.

### Services

Services isolate business and provider code from HTTP handling:

| Service | Responsibility |
| --- | --- |
| `github.py` | Requests a public GitHub user and up to six recently updated repositories; uses `GITHUB_TOKEN` if configured and normalizes selected profile/repository fields. |
| `leetcode.py` | Queries LeetCode’s public GraphQL endpoint and normalizes total, easy, medium, and hard solved counts. |
| `hackerrank.py` | Fetches a public HackerRank profile and badges, returning a normalized profile summary. |
| `codechef.py` | Parses public CodeChef profile HTML for rating, star label, and solved-problem text. |
| `job_sources.py` | Fetches jobs from Himalayas, Arbeitnow, and Jobicy and maps source-specific fields into common job records. |
| `job_service.py` | Combines and deduplicates job results, validates posting URLs, filters by query/location/remote state, extracts job requirements, and calculates deterministic match scores and explanations. |
| `resume_profile.py` | Identifies catalogued skills and role keywords, extracts common resume sections, and finds verbatim resume lines supporting skills. |
| `web_search.py` | Uses Tavily when configured; falls back to DuckDuckGo HTML search and returns normalized title, URL, and snippet records. |
| `voice_service.py` | Checks ElevenLabs configuration and implements voice listing, text-to-speech, and speech-to-text provider requests. |

Provider errors are returned or translated by the calling route according to the feature’s response contract. External services can change availability and response formats.

### Agent orchestration

`agents/orchestrator.py` loads requested Markdown skill files, sends one Gemini OpenAI-compatible chat-completion request, and returns generated text together with usage information such as token counts and request latency. The skill files define task-specific behavior for resume tailoring, interviewing, and research.

There is no code-execution runner, model tool-call loop, or persistent metrics dashboard in the current implementation.

## Feature Data Flows

### Resume tailoring and vault

1. A page sends resume text to `POST /resume/tailor` or a PDF/TXT file to `POST /resume/upload`.
2. The upload handler extracts PDF text with pypdf or decodes text input.
3. Resume tailoring optionally searches for roadmap.sh role references, then sends the role, company, job description, source references, and resume text to Gemini with the resume-tailor skill.
4. The response is parsed into summary, matched skills, gaps, bullet improvements, suggestions, and full tailored Markdown.
5. Tailored content and original resume text are saved to the `tailored_resumes` table.
6. `/resume/history`, `/resume/save`, and `DELETE /resume/{resume_id}` support retrieval, saving edited output, and deletion.

Resume-based discovery can also extract a profile locally from an uploaded PDF or retrieve the Markdown from a selected vault record before matching jobs.

### Interview session

1. `POST /interview/start` validates role, company, and round type and asks Gemini for three progressively challenging questions.
2. If question generation is unavailable, the route uses predefined questions and marks the session as degraded.
3. The session, questions, and transcript are stored in SQLite.
4. `POST /interview/answer` evaluates the current answer with Gemini. If scoring fails, it returns an error rather than saving a misleading score.
5. On the final answer, the route calculates the overall score from the answer scores and asks Gemini for dimension-based feedback.
6. History, detail, and deletion endpoints expose persisted sessions.

Text-to-speech is optional; the session and text interview flow do not require voice output.

### Job and event discovery

**Jobs:** the source adapters fetch Himalayas, Arbeitnow, and Jobicy concurrently. The job service filters invalid/homepage URLs, deduplicates by title/company, applies query/location/remote filters, extracts listing requirements, and ranks by skill, title, and preference matches. Resume matching uses explicit resume skills and keywords rather than generating candidate claims.

**Courses:** course discovery searches for results constrained to Coursera, Udemy, and freeCodeCamp domains. It rejects missing links, duplicate links, and search pages.

**Hackathons:** Devpost, Devfolio, and Unstop are fetched concurrently. Their records are mapped to a common shape and filtered by topic/location. A provider failure is reported without necessarily discarding successful results from other providers.

External listings remain provider-owned data; ARK does not verify their continued availability.

### Coding profiles and application tracker

`POST /tracker/progress` fetches the requested platform profiles. Successful profile snapshots are inserted or updated using the unique `(platform, username)` key. The returned profile data is sent to Gemini for a concise activity assessment.

The same router provides application CRUD. Application URLs are normalized to prevent duplicates; when a company is present, title/company duplicates are also rejected. Application listing supports status filtering and text search.

### Voice navigation

`POST /voice/navigate` resolves typed text; `POST /voice/navigate/audio` first transcribes an audio upload. Common destinations are matched deterministically, and interview commands can include a recognized company and round type. Unmatched commands are classified by Gemini when its key is configured. Optional speech output returns the spoken navigation response.

The voice service caps uploaded audio at 25 MB. Availability depends on ElevenLabs credentials and browser microphone support.

## API Route Map

| Prefix | Main operations |
| --- | --- |
| `/resume` | Tailoring, upload, history, save, delete |
| `/interview` | Company presets, start, answer, history, detail, delete |
| `/discover` | Jobs, resume/vault job matching, courses, hackathons |
| `/tracker` | Profile snapshots, profile refresh, application CRUD |
| `/voice` | Status, voices, TTS, STT, text/audio navigation |
| `/health` | Liveness |

FastAPI-generated request and response schemas are available at `/docs` and `/openapi.json`.

## Persistence Model

SQLite is the default store and is accessed asynchronously through SQLAlchemy.

| Table | Stored data |
| --- | --- |
| `tailored_resumes` | Target role/company, original resume text, tailored JSON, creation timestamp |
| `interview_sessions` | Role/company/round, question list, transcript, feedback summary, score, timestamp |
| `job_applications` | Job metadata, normalized URL, status, saved/applied dates, notes |
| `coding_profile_snapshots` | Platform, username, serialized profile response, fetch timestamp |

Tables are initialized with `create_all`. This creates missing tables but does not migrate or alter existing schemas.

## Important Operational Boundaries

- **No authentication or authorization:** APIs and records are not associated with individual users. Do not expose this demo as a shared public service without adding access control and data isolation.
- **CORS:** the FastAPI configuration currently permits all origins, methods, and headers for development convenience; restrict it for deployment.
- **Secrets:** provider credentials belong in backend environment configuration, never frontend bundles or committed files.
- **Persistence:** SQLite is configured for a local demo. Backups, concurrency needs, migrations, and production database operations are not addressed.
- **External dependencies:** provider limits, API changes, HTML changes, and network availability can affect discovery and profile pages.
- **Resume input:** pypdf extracts text from text-based PDFs. OCR for scanned image PDFs and robust DOCX parsing are not implemented.
- **Model output:** Gemini responses can be imperfect; review generated resumes and interview guidance before relying on them.
- **Voice:** speech features depend on ElevenLabs and browser audio permissions.
