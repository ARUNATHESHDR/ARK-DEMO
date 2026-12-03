# ARK

ARK is a full-stack career and developer-growth demo built with React, Vite, FastAPI, Gemini, SQLite, and optional ElevenLabs voice capabilities.

## Features

- Resume parsing and role-specific tailoring
- Mock coding, system-design, and behavioral interviews
- GitHub, LeetCode, HackerRank, and CodeChef progress tracking
- Job, course, and hackathon discovery
- Job application tracking with statuses and notes
- Saved resume history and resume-based job matching
- Text and voice navigation
- Repository commit categorization and README update simulation
- HTTP observability and Gemini usage history

## Stack

| Area | Implementation |
| --- | --- |
| Frontend | React 18, Vite 5, hash-based routing |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy async |
| Database | SQLite through aiosqlite |
| AI | Gemini OpenAI-compatible chat completion API |
| Voice | ElevenLabs REST APIs |
| Standalone tools | Job MCP server and standalone profile/discovery MCP entry points |

## Quick Start

Requirements:

- Python 3.10+
- Node.js and npm

Create the backend environment file:

```bash
cp backend/.env.example backend/.env
```

macOS/Linux:

```bash
./start.sh
```

Windows:

```bat
start.bat
```

The launch scripts start:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- API documentation: `http://localhost:8000/docs`

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | AI features | Authenticates Gemini requests |
| `GEMINI_MODEL` | No | Gemini model name |
| `ELEVENLABS_API_KEY` | Voice | Enables ElevenLabs text-to-speech and speech-to-text |
| `ELEVENLABS_VOICE_ID` | No | Default ElevenLabs voice |
| `ELEVENLABS_MODEL_ID` | No | Default text-to-speech model |
| `ELEVENLABS_STT_MODEL_ID` | No | Default speech-to-text model |
| `TAVILY_API_KEY` | Optional | Enables Tavily web search |
| `GITHUB_TOKEN` | Optional | Raises GitHub API limits |
| `DATABASE_URL` | No | Async SQLAlchemy database URL |

Do not commit real API keys. `backend/.env` is ignored by Git.

## API Areas

| Prefix | Responsibility |
| --- | --- |
| `/resume` | Resume upload, tailoring, saved versions, and history |
| `/interview` | Interview sessions, answers, reports, and history |
| `/tracker` | Coding profiles and application CRUD |
| `/discover` | Jobs, courses, and hackathon discovery |
| `/voice` | Voice status, TTS, STT, and navigation |
| `/api/metrics` | In-memory Gemini usage history |
| `/api/observability` | HTTP request metrics and reset |
| `/api/whackiest` | Commit convention and README update simulation |
| `/health` | Backend liveness |

## Validation

Backend tests:

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```

Job MCP tests:

```bash
cd job_mcp
python test_mcp.py
python test_sources.py
```

Frontend build:

```bash
cd frontend
npm run build
```

## Current Demo Constraints

- The backend has no authentication or per-user ownership.
- SQLite is initialized with `create_all`; no migration framework is configured.
- Live listings and platform profiles depend on third-party availability.
- Gemini usage and HTTP observability data are stored in memory and reset when the backend restarts.
- The standalone MCP servers are not mounted into FastAPI.
