# ARK

ARK is a career-preparation web application for developers. It brings resume tailoring, interview practice, coding-profile tracking, opportunity discovery, and application tracking into one workspace.

The application combines a React frontend with a FastAPI backend. Gemini powers resume and interview workflows, SQLite stores saved user data locally, and optional ElevenLabs integration provides speech features.

## What ARK Does

### Resume tailoring and saved resumes

- Accepts resume text or PDF/TXT uploads.
- Tailors resume content to an intended role, company, and optional job description.
- Returns a revised summary, matched skills, gaps, suggested changes, improved bullets, and a full Markdown resume.
- Uses resume and public profile details as evidence; role-roadmap references are supplemental guidance, not proof of candidate experience.
- Saves generated or edited versions to the Tailored Resume Vault.
- Supports discovering jobs from an uploaded resume or saved vault resume.

### Interview practice

- Starts coding, system-design, or behavioral sessions for a selected role and company.
- Generates up to three interview questions, optionally grounded in provided resume text.
- Evaluates answers one at a time and stores the transcript and feedback.
- Produces a final report with the average of answer scores, dimension scores, strengths, and suggested practice.
- Uses predefined questions when Gemini cannot generate questions. Answer scoring still requires a successful Gemini response.
- Can speak interviewer messages when ElevenLabs is configured.

### Coding progress

Fetches public profile information from:

- GitHub: profile summary and up to six recently updated public repositories.
- LeetCode: solved problem totals and difficulty breakdown.
- HackerRank: public profile and badge summary.
- CodeChef: public rating and solved-problem information.

Successful results are saved as snapshots and can be retrieved by platform and username. ARK can also ask Gemini to summarize the supplied profile results and suggest areas to practice.

### Career discovery

- Searches jobs from Himalayas, Arbeitnow, and Jobicy.
- Filters by keyword, location, and remote status; optionally ranks results by skills and preferences.
- Matches jobs against extracted skills and keywords from an uploaded or saved resume.
- Finds course links from Coursera, Udemy, and freeCodeCamp using web search.
- Retrieves hackathons from Devpost, Devfolio, and Unstop, with optional topic and location filtering.

Listings are collected from external sources and should be checked on the original provider before applying.

### Application tracking

Save job details and track applications through statuses such as Saved, Applied, Interview, Assessment, Offer, Rejected, or Withdrawn. Records support search, status filtering, application dates, and notes.

### Voice and navigation

When configured with ElevenLabs, ARK can transcribe speech, speak text, and navigate by spoken or typed commands. Common destinations are resolved with deterministic route matching; ambiguous commands can use Gemini.

## Architecture at a Glance

```text
React + Vite browser app
        │ JSON / multipart HTTP
        ▼
FastAPI routes ── Services ── external providers
        │                 ├── Gemini
        │                 ├── GitHub / LeetCode / HackerRank / CodeChef
        │                 ├── job and event sources / web search
        │                 └── ElevenLabs
        ▼
SQLite via SQLAlchemy async
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for component boundaries, data flows, service responsibilities, persistence, and deployment limitations.

## Technology

| Area | Technology |
| --- | --- |
| Frontend | React 18, Vite 5, JavaScript |
| Backend | Python, FastAPI, Pydantic |
| Persistence | SQLite, SQLAlchemy async, aiosqlite |
| AI | Gemini OpenAI-compatible chat-completion endpoint |
| HTTP clients | httpx |
| Resume parsing | pypdf and plain-text decoding |
| Web-page parsing | BeautifulSoup |
| Voice | ElevenLabs REST API |

## Requirements

- Python 3.10 or later
- Node.js and npm
- Gemini API key for AI-generated resume and interview features
- ElevenLabs API key for voice features

Some discovery and profile integrations call public external providers and may work without a key, subject to provider availability and rate limits.

## Quick Start

From the repository root, copy the example backend environment file:

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and add the keys for the features you want. Then launch both applications.

macOS/Linux:

```bash
./start.sh
```

Windows:

```bat
start.bat
```

The launch scripts create the Python virtual environment, install dependencies, create `backend/.env` from the example if needed, and start the backend and frontend.

| Service | Address |
| --- | --- |
| Frontend | `http://localhost:5173` |
| FastAPI backend | `http://localhost:8000` |
| Interactive API docs | `http://localhost:8000/docs` |
| OpenAPI schema | `http://localhost:8000/openapi.json` |

### Manual setup

Backend, from the repository root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Windows PowerShell activation:

```powershell
.\.venv\Scripts\Activate.ps1
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev -- --port 5173
```

The Vite development server proxies API requests to `http://127.0.0.1:8000` by default. Set `ARK_BACKEND_URL` before starting Vite to use a different backend origin. A deployed frontend can use `VITE_API_BASE_URL` to set the API base URL.

## Configuration

Settings are loaded from `backend/.env`. Unset values use the defaults shown below.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Empty | Authenticates Gemini requests. Required for AI-generated resume tailoring and interview generation/evaluation. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model used by the agent orchestrator. |
| `ELEVENLABS_API_KEY` | Empty | Enables speech-to-text, text-to-speech, and voice listing. |
| `ELEVENLABS_VOICE_ID` | `21m00Tcm4TlvDq8ikWAM` | Default voice for speech generation. |
| `ELEVENLABS_MODEL_ID` | `eleven_flash_v2_5` | Default text-to-speech model. |
| `ELEVENLABS_STT_MODEL_ID` | `scribe_v1` | Default speech-to-text model. |
| `TAVILY_API_KEY` | Empty | Preferred provider for web-search-backed course and roadmap references. DuckDuckGo HTML search is the fallback. |
| `GITHUB_TOKEN` | Empty | Optional GitHub API token to increase API limits. |
| `DATABASE_URL` | `sqlite+aiosqlite:///./ark.db` | Async SQLAlchemy database URL. |

Do not commit `backend/.env` or expose API keys in frontend code. The frontend should call the backend; provider credentials belong on the backend.

## API Reference

FastAPI exposes the complete request and response schemas at `/docs`. Main endpoints:

### Resume — `/resume`

| Method and path | Purpose |
| --- | --- |
| `POST /resume/tailor` | Tailor supplied resume text. |
| `POST /resume/upload` | Extract and tailor an uploaded resume. |
| `GET /resume/history` | List saved tailoring results. |
| `POST /resume/save` | Save an edited tailored resume. |
| `DELETE /resume/{resume_id}` | Delete a saved resume. |

### Interviews — `/interview`

| Method and path | Purpose |
| --- | --- |
| `GET /interview/companies` | List supported company presets. |
| `POST /interview/start` | Create a session and generate questions. |
| `POST /interview/answer` | Evaluate and save an answer; advances or completes the session. |
| `GET /interview/history` | List interview sessions. |
| `GET /interview/history/{session_id}` | Read one session and its report. |
| `DELETE /interview/history/{session_id}` | Delete a session. |

### Discovery — `/discover`

| Method and path | Purpose |
| --- | --- |
| `POST /discover/jobs` | Search and optionally rank job listings. |
| `POST /discover/jobs/from-resume` | Extract skills from an uploaded PDF and find matching jobs. |
| `POST /discover/jobs/from-vault` | Find jobs using a saved tailored resume. |
| `POST /discover/courses` | Search course links for a topic or role. |
| `POST /discover/hackathons` | Search hackathons by topic and optional location. |

### Progress and applications — `/tracker`

| Method and path | Purpose |
| --- | --- |
| `POST /tracker/progress` | Fetch coding profiles and request an AI assessment. |
| `GET /tracker/profiles/{platform}/{username}` | Retrieve a saved profile snapshot. |
| `GET /tracker/applications` | List applications; supports `status` and `q` query parameters. |
| `POST /tracker/applications` | Save a job application. |
| `PATCH /tracker/applications/{app_id}` | Update status, applied date, or notes. |
| `DELETE /tracker/applications/{app_id}` | Delete an application. |

### Voice — `/voice`

| Method and path | Purpose |
| --- | --- |
| `GET /voice/status` | Check voice configuration. |
| `GET /voice/voices` | List configured provider voices. |
| `POST /voice/tts` | Convert text to audio. |
| `POST /voice/stt` | Transcribe an audio upload. |
| `POST /voice/navigate` | Resolve typed navigation text. |
| `POST /voice/navigate/audio` | Transcribe audio and resolve its navigation command. |

`GET /health` is the backend liveness check.

## Project Layout

```text
backend/
  app/
    agents/             Gemini request orchestration and Markdown skill prompts
    api/routes/         HTTP endpoints for product features
    core/               Settings and async database lifecycle
    models/             Pydantic schemas and SQLAlchemy entities
    services/           Provider clients, job matching, resume profiling, voice
  tests/                Backend unit and behavior tests
frontend/
  src/
    components/         Shared interface components
    hooks/              Browser audio and visual interaction hooks
    pages/              Product screens
    api.js              Frontend-to-backend API client
    voice.jsx           Shared voice navigation context
  vite.config.js        Development server and backend proxy
start.sh                macOS/Linux launcher
start.bat               Windows launcher
```

## Tests and Build

Run the backend tests:

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```

Build the frontend:

```bash
cd frontend
npm run build
```

## Known Limitations

- There is no authentication or per-user authorization. Local records are shared by whoever uses the same database.
- The default database is local SQLite. Startup uses SQLAlchemy `create_all`; there is no migration system.
- CORS is permissive for development and must be restricted before public deployment.
- Job, event, course, coding-profile, and voice data depend on third-party APIs/pages, their rate limits, and their current response formats.
- PDF extraction works for text-based PDFs; scanned/image-only resumes need OCR, which is not included.
- Gemini output is model-generated and should be reviewed before using a resume or interview assessment.
- Speech features require working ElevenLabs credentials and microphone/browser support.
- This repository is a demo application, not a fully hardened multi-user production service.
