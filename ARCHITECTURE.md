# ARK Architecture

ARK is a React/Vite frontend backed by FastAPI, SQLite, Gemini, ElevenLabs, and external career-data providers.

## System Overview

```mermaid
flowchart LR
    Browser["React / Vite"] -->|"JSON or multipart HTTP"| API["FastAPI"]
    API --> Routes["Feature routes"]
    Routes --> Services["Provider and application services"]
    Routes --> Database[("SQLite")]
    Services --> Gemini["Gemini API"]
    Services --> Providers["GitHub, LeetCode, HackerRank, CodeChef, jobs, courses, hackathons"]
    Services --> Voice["ElevenLabs"]
```

## Frontend

The frontend uses hash routing and one shared sidebar. Feature pages are located in `frontend/src/pages/`. The shared API client in `frontend/src/api.js` handles JSON and multipart requests. Voice navigation is provided through `frontend/src/voice.jsx` and browser audio hooks.

## Backend

| Module | Responsibility |
| --- | --- |
| `backend/app/main.py` | FastAPI initialization and router registration |
| `backend/app/api/routes/` | Resume, interview, discovery, tracker, and voice endpoints |
| `backend/app/services/` | External-provider and application logic |
| `backend/app/agents/` | Gemini skill prompts and single-request orchestration |
| `backend/app/models/` | Pydantic schemas and SQLAlchemy models |
| `backend/app/core/` | Environment and database configuration |

## Core Flows

### Resume

PDF or text uploads are converted to plain resume text. The service extracts factual skill evidence, queries roadmap guidance, and sends the role and resume context to Gemini. Tailored results are persisted in SQLite and can be reopened or deleted.

### Interview

The backend creates an interview session and asks Gemini for three role-specific questions. Answers are evaluated individually, stored in the transcript, and summarized in a final report with real answer scores and model-generated dimensions.

### Discovery

Job results come from Himalayas, Arbeitnow, and Jobicy. Listings are normalized, deduplicated, filtered, and ranked by explicit resume skills and preferences. Course discovery uses Tavily or DuckDuckGo. Hackathons come directly from Devpost, Devfolio, and Unstop.

### Coding Progress

Dedicated service modules fetch GitHub, LeetCode, HackerRank, and CodeChef public profile data. Successful snapshots are cached in SQLite by platform and username.

### Applications

Applications are persisted with title, company, URL, source, location, status, dates, and notes. URLs and title/company combinations are deduplicated.

### Voice

ElevenLabs handles speech-to-text and text-to-speech. Spoken or typed navigation resolves to a registered page using deterministic matching followed by Gemini fallback.

## Agent Orchestration

The orchestrator loads Markdown skill prompts and makes one Gemini chat-completion request. It returns response text and basic token and latency usage for that request. It has no tool-call loop or generated-code execution path.

## Persistence

| Table | Contents |
| --- | --- |
| `tailored_resumes` | Original and tailored resume data |
| `job_applications` | Application details and status |
| `interview_sessions` | Questions, answers, feedback, and score |
| `coding_profile_snapshots` | Platform profile data |

SQLite schema setup uses `create_all`; no migration framework is configured.

## Deployment Constraints

- No authentication or per-user authorization
- Unrestricted CORS
- API keys from `backend/.env`
- Shared demo-local SQLite data
- External provider availability and rate limits
- No production migration or secret-management setup
