# ARK

ARK is a full-stack career and developer-growth demo. It combines a React/Vite interface, a FastAPI backend, SQLite persistence, Gemini-backed workflows, optional ElevenLabs voice, external career-data sources, and an optional Code Mode tool-execution path.

For implementation boundaries and data flows, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## Features

- **Resume tailoring:** extract text from resume uploads or submitted text, compare profile signals with a role, call Gemini, and save tailored versions.
- **Mock interviews:** generate role-specific questions, accept answers, persist transcripts, and return Gemini feedback and a session report.
- **Coding progress:** fetch GitHub, LeetCode, HackerRank, and CodeChef profiles and cache successful profile snapshots.
- **Career discovery:** search jobs, courses, and hackathons through backend providers and adapters.
- **Application tracker:** create, filter, update, and delete job applications in SQLite.
- **Voice:** use ElevenLabs for text-to-speech, speech-to-text, and voice navigation when configured.
- **Code Mode:** let the Gemini agent execute focused helper code through a local Python subprocess or a separately deployed Cloudflare Worker.
- **Observability:** view in-memory HTTP traffic metrics and reset the dashboard counters.

## Stack

| Area | Implementation |
| --- | --- |
| Frontend | React 18, Vite 5, hash-based routing |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy async |
| Database | SQLite through `aiosqlite` |
| AI | Gemini OpenAI-compatible chat completion endpoint |
| Voice | ElevenLabs REST APIs |
| Optional execution | Local Python subprocess or Cloudflare Worker |
| Standalone tools | MCP server directories and a separate job MCP server |

## Quick start

Requirements:

- Python 3.10+
- Node.js and npm

Configure environment variables:

```bash
cp backend/.env.example backend/.env
```

Then edit `backend/.env`. The launch scripts will create this file automatically if it is absent.

Start everything on macOS/Linux:

```bash
./start.sh
```

Start on Windows:

```bat
start.bat
```

The scripts start:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- API documentation: `http://localhost:8000/docs`

### Manual setup

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Frontend in a second terminal:

```bash
cd frontend
npm install
npm run dev -- --port 5173
```

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | AI features | Authenticates Gemini chat and tool-use requests. |
| `GEMINI_MODEL` | No | Gemini model name; defaults to `gemini-3.5-flash-lite`. |
| `ELEVENLABS_API_KEY` | Voice | Enables ElevenLabs TTS/STT. |
| `ELEVENLABS_VOICE_ID` | No | Default voice ID. |
| `ELEVENLABS_MODEL_ID` | No | Default TTS model. |
| `ELEVENLABS_STT_MODEL_ID` | No | Default STT model. |
| `TAVILY_API_KEY` | Optional | Enables Tavily course discovery; otherwise DuckDuckGo is used. |
| `GITHUB_TOKEN` | Optional | Raises GitHub API limits where supported. |
| `DATABASE_URL` | No | Async SQLAlchemy database URL; defaults to `sqlite+aiosqlite:///./ark.db`. |
| `CODE_MODE_TIMEOUT_SEC` | No | Local or remote helper execution timeout; defaults to `10`. |
| `CLOUDFLARE_CODEMODE_URL` | Optional | Base URL or `/execute` URL of the deployed Code Mode Worker. |

Do not commit real API keys. `backend/.env` is ignored by Git.

## Main API areas

| Prefix | Responsibility |
| --- | --- |
| `/resume` | Tailoring, upload, save, history, and deletion |
| `/interview` | Companies, sessions, answers, history, and deletion |
| `/tracker` | Coding profiles, progress, and application CRUD |
| `/discover` | Hackathons, courses, and job discovery/ranking |
| `/voice` | Voice status, voices, TTS, STT, and navigation |
| `/api/metrics` | Code Mode toggle, token history, benchmark, and single test |
| `/api/observability` | HTTP request metrics and reset |
| `/api/whackiest` | W/HACKIEST simulation endpoint |
| `/health` | Backend liveness check |

## Repository layout

```text
backend/
  app/
    main.py                 FastAPI app and middleware
    api/routes/             HTTP route modules
    agents/                 Gemini orchestration and execution dispatch
    sdk/                    Python helper tools
    services/               Provider and application logic
    models/                 Pydantic schemas and SQLAlchemy models
    core/                   Settings and database lifecycle
    mcp_servers/            Standalone MCP server entry points
frontend/
  src/
    App.jsx                 Routes and providers
    api.js                  Backend API client
    pages/                  Feature screens
    components/             Shared UI
    hooks/                  Browser and voice helpers
codemode-worker/
  src/index.ts              Optional Cloudflare execution endpoint
job_mcp/
  server.py                 Standalone MCP job search server
  sources.py                Job-source adapters
scripts/                    Repository and commit utilities
```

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

## Current demo constraints

- ARK has no FastAPI authentication and stores application records without a per-user identity.
- The frontend login/auth module points to `http://localhost:3001`; this server is not implemented by the repository's FastAPI app.
- SQLite is created with `create_all`; no migration framework is configured.
- Resume upload support is strongest for text and PDF input. DOCX selection alone does not guarantee reliable extraction.
- External profile, job, course, hackathon, and voice results depend on third-party availability and credentials.
- The local Code Mode subprocess is not a hardened isolation boundary.
- The Cloudflare Worker endpoint executes JavaScript and has no authentication in the current source; restrict access before deployment.
- Standalone MCP servers are not mounted into or called by FastAPI.
- Token metrics are in memory and reset when the backend restarts. The Code Mode metrics UI has mode-label/value presentation issues; do not present it as a verified benchmark or savings claim.
