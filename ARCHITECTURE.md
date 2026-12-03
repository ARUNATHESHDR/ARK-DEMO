# ARK Architecture

ARK is a full-stack demo with a React/Vite browser client and a FastAPI backend. SQLite provides local persistence; Gemini provides AI-generated text and evaluation; provider adapters supply live career, coding, and voice data.

## System Overview

```mermaid
flowchart LR
    Browser["React / Vite client"] -->|"JSON or multipart HTTP"| API["FastAPI application"]
    API --> Routers["Feature routers"]
    Routers --> Services["Provider and application services"]
    Routers --> DB[("SQLite via SQLAlchemy")]
    Services --> Gemini["Gemini API"]
    Services --> Providers["GitHub, LeetCode, HackerRank, CodeChef, job, course, hackathon and voice providers"]
```

## Component Boundaries

| Path | Responsibility |
| --- | --- |
| `frontend/src/App.jsx` | Hash routes and application providers |
| `frontend/src/api.js` | Shared backend API calls |
| `frontend/src/pages/` | Feature screens |
| `frontend/src/components/` | Shared UI components |
| `backend/app/main.py` | FastAPI lifespan, CORS, middleware, and routers |
| `backend/app/api/routes/` | HTTP validation and feature orchestration |
| `backend/app/services/` | External-provider and application services |
| `backend/app/agents/` | Gemini prompts, usage accounting, and skill loading |
| `backend/app/models/` | Pydantic schemas and SQLAlchemy entities |
| `backend/app/core/` | Environment settings and database lifecycle |
| `job_mcp/` | Separate MCP-style job search server |

## Request Flow

### Resume Tailoring

1. `/resume/tailor` accepts resume text and role metadata.
2. `/resume/upload` extracts text from PDF or text uploads.
3. The resume service identifies factual skills and sections.
4. Gemini receives the resume, role, company, job description, and optional profile context.
5. The response includes matched skills, gaps, suggestions, bullet improvements, and a full tailored draft.
6. Saved results are stored in SQLite and can be listed or deleted.

### Mock Interview

1. `/interview/start` creates an interview session.
2. Gemini generates three role-specific questions.
3. Each answer is scored against the question and persisted in the transcript.
4. The final route calculates an overall score and produces a report from all answers.
5. Session history and details are read from SQLite.

### Coding Profiles and Applications

The tracker uses dedicated service modules for GitHub, LeetCode, HackerRank, and CodeChef. Successful profile snapshots are cached by platform and username. Applications are independent SQLite records with status, dates, URL deduplication, source, location, and notes.

### Career Discovery

- Jobs come from Himalayas, Arbeitnow, and Jobicy, then pass through normalization and deterministic ranking.
- Courses use Tavily when configured and fall back to DuckDuckGo HTML search.
- Hackathons come from Devpost, Devfolio, and Unstop.
- Resume and vault searches extract technical profile signals and rank matching listings.

### Voice

Voice routes support ElevenLabs configuration checks, text-to-speech, speech-to-text, and text or audio navigation hints. Navigation first uses deterministic route matching and falls back to Gemini for ambiguous commands.

### Agent Orchestration

The orchestrator loads Markdown skill prompts and sends one Gemini chat completion request. It records prompt tokens, completion tokens, total tokens, request count, latency, completion state, and stop reason in memory.

Skill prompts cover resume tailoring, interview behavior, and research. There is no tool-call loop or generated-code execution path.

## Persistence

SQLite is the default database.

| Table | Data |
| --- | --- |
| `tailored_resumes` | Role, company, original resume text, tailored JSON, creation time |
| `job_applications` | Job details, status, dates, notes, normalized URL |
| `interview_sessions` | Role, company, round, questions, transcript, feedback, and score |
| `coding_profile_snapshots` | Platform, username, fetched statistics, and fetch time |

Database initialization calls SQLAlchemy `create_all`. No migration framework is configured.

## Metrics and Observability

The `/api/metrics/tokens` route returns the last 30 Gemini usage records and plain aggregate averages. The HTTP observability middleware records recent method, path, status, latency, and a short device identifier. Both stores are process-local.

## Standalone Components

### MCP Servers

`backend/app/mcp_servers/` contains standalone coding-profile and discovery MCP entry points. They are not imported by FastAPI.

`job_mcp/` is a separate FastMCP server that searches job providers over stdio.

## Security and Deployment Boundaries

- There is no backend authentication or authorization.
- CORS is unrestricted.
- API keys come from `backend/.env`.
- SQLite records have no user partition.
- Live results depend on third-party availability and provider limits.
- No migrations, TLS, secret manager, or production database are configured.
