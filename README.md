# ARK - AI Career, Interview & Developer Growth System

ARK is a React and FastAPI prototype for resume tailoring, mock interviews, developer-profile tracking, and career-resource discovery. It combines local application data with external provider APIs and Gemini-powered workflows. It is a demo application, not a production multi-user service.

## What it does

- Tailors a resume for a target role and keeps saved resume versions.
- Runs mock interviews, records answers and feedback, and can use ElevenLabs for speech input/output.
- Fetches public coding-profile statistics and tracks job applications.
- Searches job listings, courses, and hackathons from external sources.
- Offers an optional Code Mode path that lets the Gemini agent request data through helper tools.

Listings and profile statistics depend on external providers and may be incomplete, unavailable, or rate-limited. Gemini and voice features require their respective API keys.

## Architecture at a glance

```mermaid
flowchart LR
    Person[User] --> Browser["React + Vite browser app"]
    Browser -->|"HTTP / JSON / uploads"| API["FastAPI application"]
    API --> DB[("SQLite via SQLAlchemy")]
    API --> Services["Resume, interview, tracker, discovery and voice services"]
    Services --> Gemini["Gemini API"]
    Services --> Providers["External profile, job, course and hackathon providers"]
    Services --> ElevenLabs["ElevenLabs TTS / STT"]
    Services --> Agent["Code Mode orchestrator, when enabled"]
    Agent --> Gemini
    Gemini -->|"tool request"| Agent
    Agent --> Choice{"Cloudflare URL configured?"}
    Choice -->|"yes"| Worker["Cloudflare Worker - JavaScript"]
    Choice -->|"no"| Python["Local Python subprocess"]
    Worker --> PublicData["GitHub / LeetCode helpers"]
    Python --> SDK["Local profile/search helpers"]
    SDK --> Providers
```

For component boundaries, data flows, and caveats, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## Technology

- **Frontend:** React, Vite, hash-based navigation.
- **Backend:** Python, FastAPI, SQLAlchemy async, SQLite.
- **Generative AI:** Gemini through its OpenAI-compatible API endpoint.
- **Voice:** ElevenLabs speech-to-text and text-to-speech when configured.
- **Optional Code Mode execution:** local Python subprocess by default, or a separately deployed Cloudflare Worker when `CLOUDFLARE_CODEMODE_URL` is configured.

The app also consumes public APIs or web-search results from GitHub, LeetCode, HackerRank, CodeChef, Himalayas, Arbeitnow, Jobicy, Devpost, Devfolio, Unstop, Tavily, and DuckDuckGo, depending on the feature.

## Run locally

### Requirements

- Python 3.10+
- Node.js and npm
- API keys in `backend/.env` for the AI/voice providers you intend to use

### One-command launch

From the repository root:

```bash
# macOS / Linux
./start.sh

# Windows
start.bat
```

The scripts install or check dependencies and start the frontend and backend. Their behavior is not identical: `start.sh` performs backend health/readiness checks and opens the app; `start.bat` launches separate terminal windows and does not provide the same readiness checks.

### Configure keys

Copy `backend/.env.example` to `backend/.env` and set the keys you need. Never commit real keys.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini-backed resume and interview workflows, and other AI features. |
| `GEMINI_MODEL` | Model name used by the backend. |
| `ELEVENLABS_API_KEY` | Optional speech-to-text and text-to-speech. |
| `ELEVENLABS_VOICE_ID` | Optional voice selection. |
| `ELEVENLABS_MODEL_ID` | Optional ElevenLabs model selection. |
| `TAVILY_API_KEY` | Optional course/search provider; the implementation has a DuckDuckGo-backed fallback. |
| `GITHUB_TOKEN` | Optional GitHub API authentication to improve rate limits. |
| `DATABASE_URL` | SQLAlchemy database connection string. |
| `CODE_MODE_TIMEOUT_SEC` | Execution timeout for Code Mode. |
| `CLOUDFLARE_CODEMODE_URL` | Optional URL for a separately deployed Code Mode Worker. This is not currently listed in `.env.example`; add it to `backend/.env` only if using that Worker. |

### Manual launch

Backend, from `backend/`:

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Frontend, from `frontend/` in another terminal:

```bash
npm install
npm run dev
```

The frontend development server proxies API requests to the local backend. The backend's interactive API documentation is available at `http://localhost:8000/docs` while it is running.

## Main request flows

- **Resume:** the browser submits resume text or a supported file and target-role details. The backend extracts a profile, may fetch public profile data, calls Gemini for tailoring, and can save the result to SQLite.
- **Mock interview:** the backend creates questions and evaluates submitted answers with Gemini. Interview sessions and transcripts are persisted. ElevenLabs speech features are optional.
- **Tracker:** public coding-profile adapters fetch platform statistics; successful snapshots and job-application records are stored in SQLite.
- **Discovery:** job, course, and hackathon results come from external sources and are normalized or filtered by backend services. They are not generated or independently verified by ARK.
- **Code Mode:** when the applicable request enables it, the orchestrator lets Gemini request helper-tool execution and returns the helper output to the model. Execution uses a local Python subprocess unless the optional Cloudflare Worker URL is set.

## Important limitations and demo accuracy

- **No backend authentication or per-user data ownership:** the FastAPI application does not implement user login or associate stored records with authenticated users. The frontend auth module calls `http://localhost:3001/api/auth/*`, which is not served by this FastAPI app.
- **Persistence:** SQLite stores tailored resumes, job applications, interview sessions, and coding-profile snapshots. Tables are created at startup; no database migration workflow is configured.
- **File formats:** the resume UI advertises DOCX selection, but the backend's current extraction path does not reliably parse DOCX. Use supported text/PDF input for a dependable demo.
- **Code Mode is not a security boundary:** local execution runs in a Python subprocess and is not an isolated sandbox. The Worker is separate from the FastAPI app; protect its endpoint before exposing it publicly.
- **MCP is separate:** the files under `backend/app/mcp_servers/` are standalone MCP server entry points. They are not invoked by the FastAPI application, and the MCP package is not included in the backend requirements file.
- **Token chart is intentionally misleading in the current UI:** the Code Mode metrics screen swaps the displayed “With” and “Without” values and inverts the displayed savings percentage. The backend records usage with the actual mode, but the chart must not be presented as a true mode-by-mode comparison. The usage log is in memory and clears when the backend restarts. The checkbox labeled “Code Mode” also has inverted semantics in the profile lookup/test flow: checked means Standard mode; unchecked means Code Mode.
- **No verified savings claim:** token use varies by request. The project does not establish a general percentage reduction, and the current chart is not suitable evidence for one.

For a judge presentation, describe ARK as an integrated prototype: a React client calls a FastAPI backend, which coordinates database persistence, Gemini workflows, optional voice services, and external data providers. Treat generated recommendations and third-party data as demo outputs rather than guaranteed or independently verified results.

## Optional Cloudflare Code Mode

The local Python route is the default when `CLOUDFLARE_CODEMODE_URL` is absent. To use the Worker instead:

1. Deploy the Worker in `codemode-worker/` using its Wrangler configuration and deployment instructions.
2. Set `CLOUDFLARE_CODEMODE_URL` in `backend/.env` to the deployed Worker URL.
3. Restart the backend and verify the Code Mode request path before demonstrating it.

The Worker currently exposes GitHub and LeetCode helpers. It is a separate deployment and is not required for the rest of ARK. Do not expose an unauthenticated execution endpoint to untrusted callers.

## Project layout

```text
backend/
  app/
    agents/          Gemini orchestration and Code Mode execution
    api/routes/      FastAPI endpoints
    models/          SQLAlchemy models
    services/        Resume, discovery, interview, voice and provider logic
    sdk/             Local helper tools
    mcp_servers/     Standalone MCP server entry points
frontend/
  src/               React pages, components, hooks and API client
codemode-worker/
  src/               Optional Cloudflare Worker
start.sh
start.bat
README.md
ARCHITECTURE.md
```
