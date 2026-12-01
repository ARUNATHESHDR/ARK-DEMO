# ARK — AI Career, Interview & Developer Growth System

**ARK** is a full-stack AI-powered career assistant designed to help developers tailor resumes, practice voice-enabled mock interviews, discover jobs/hackathons/courses, and track coding progress across platforms.

---

## Tech Stack

* **Backend:** FastAPI (Python 3), SQLAlchemy (Async) + SQLite (`aiosqlite`)
* **LLM & Agent:** Google Gemini API (`GEMINI_API_KEY`, `GEMINI_MODEL`) with agent tool calling
* **Voice:** ElevenLabs Text-to-Speech (TTS), Speech-to-Text (STT), and route navigation
* **Web Research & Platform Integrations:** Tavily Search API, GitHub REST API, LeetCode GraphQL, CodeChef & HackerRank profile adapters
* **Frontend:** React + Vite (`frontend/`)

---

## Architecture Overview

```text
Ark/
├── backend/                  # FastAPI Backend
│   ├── app/
│   │   ├── main.py           # FastAPI entrypoint & CORS
│   │   ├── core/             # Config (.env) & Async SQLite DB
│   │   ├── models/           # SQLAlchemy DB models & Pydantic schemas
│   │   ├── agents/
│   │   │   ├── orchestrator.py   # Gemini LLM loop + Code Mode tool calling
│   │   │   ├── sandbox.py        # Subprocess Python sandbox runner
│   │   │   └── skills/           # Modular agent personas
│   │   │       ├── resume_tailor.md   (20+ yrs Principal SWE)
│   │   │       ├── interviewer.md     (20+ yrs Tech/HR Interviewer)
│   │   │       └── researcher.md      (Web & Platform Researcher)
│   │   ├── sdk/
│   │   │   └── ark_tools.py  # Typed Python SDK for Code Mode
│   │   ├── services/             # Job providers/ranking, resume profiling, and voice
│   │   └── api/routes/           # /resume, /interview, /discover, /tracker, /voice
│   └── requirements.txt
└── frontend/                 # React + Vite UI
    └── src/pages/Jobs.jsx    # Live job board and resume matching UI
```

### How Code Mode Works
The agent calls Google's Gemini OpenAI-compatible endpoint at `generativelanguage.googleapis.com`, using `GEMINI_API_KEY` and `GEMINI_MODEL`. Agent workflows share a configurable Code Mode flag and expose an `execute_python` function tool. When `CLOUDFLARE_CODEMODE_URL` is configured, generated code is sent to the Cloudflare Worker; otherwise it runs in the local Python subprocess. The local subprocess is not security-isolated and must not be treated as a secure sandbox. Job discovery uses provider services directly and does not call the LLM.

---

## Feature Workflows

1. **Resume Tailoring (`/resume/tailor`, `/resume/history`)**
   * User submits their existing resume, aimed role, and optional GitHub/LeetCode usernames.
   * Agent loads `resume_tailor` + `researcher` skills and can use Code Mode for optional platform lookups. Tailored resumes are stored in SQLite.
2. **Mock Interviews (`/interview/start`, `/interview/answer`)**
   * User selects `oa` or `technical` round, aimed role, and optional resume.
   * Agent loads the `interviewer` skill, asks questions, scores answers (`0-10`), gives strengths/gaps feedback, and optionally returns ElevenLabs base64 MP3 audio.
3. **Job Discovery (`/discover/jobs`)**
   * Aggregates live listings from Himalayas, Arbeitnow, and Jobicy, with keyword, location, remote-only, and optional skills/preferences ranking filters.
   * `/discover/jobs/from-resume` extracts skills from an uploaded PDF or text resume and ranks matching listings. Partial provider failures are logged while available listings are returned; if all providers fail, the API returns HTTP 502.
   * Open the job board from the sidebar's briefcase icon or the **Find jobs** home shortcut. It supports keyword/location search, remote filtering, and resume matching.
4. **Course & Certification Discovery (`/discover/courses`)**
   * Uses the search adapter and researcher prompt.
5. **Hackathon Discovery (`/discover/hackathons`)**
   * Uses the search adapter and researcher prompt.
6. **Coding Progress Tracker (`/tracker/progress`)**
   * Accepts optional GitHub, LeetCode, CodeChef, and HackerRank usernames. Submitted handles are fetched by the direct SDK adapters; successful stats are upserted into `coding_profile_snapshots`. `GET /tracker/profiles/{platform}/{username}` exposes a saved snapshot. The AI assessment can use the shared Code Mode setting.

Profile snapshots are keyed globally by platform and username; ARK authentication and per-user ownership are not implemented.

Voice navigation supports the Jobs page as well as the other app routes. Job results come from external providers and their availability/freshness is not guaranteed; verify a posting on its source site before applying.

---

## Project Progress Checklist

### 1. Resume Tailoring
- [x] FastAPI `/resume/tailor` and `/resume/history` endpoints
- [x] `resume_tailor` skill prompt + SQLite storage (`TailoredResume`)
- [x] PDF/text resume upload & text extraction
- [ ] DOCX resume parsing
- [ ] Export tailored resume as downloadable PDF
- [x] Frontend UI integration

### 2. Mock Interviews (OA & Technical + Voice)
- [x] FastAPI `/interview/start` and `/interview/answer` endpoints
- [x] `interviewer` skill prompt + session transcript storage (`InterviewSession`)
- [x] ElevenLabs TTS integration (`voice_service.py`)
- [x] Browser Speech API voice input
- [x] Frontend voice interview room UI

### 3. Hackathon Discovery
- [x] FastAPI `/discover/hackathons` endpoint using the search adapter (Code Mode disabled)
- [x] Frontend hackathon feed
- [ ] Hackathon feed filters

### 4. Course & Certification Discovery
- [x] FastAPI `/discover/courses` endpoint using the search adapter (Code Mode disabled)
- [x] Frontend course recommendations UI

### 5. Job Discovery
- [x] FastAPI `/discover/jobs` endpoint with live listings, filters, and optional skills/preferences ranking
- [x] FastAPI `/discover/jobs/from-resume` endpoint with resume skill extraction and matching
- [x] Frontend job board UI with keyword search, remote/location filters, and resume matching

### 6. Coding Progress Tracker
- [x] FastAPI `/tracker/progress` endpoint
- [x] GitHub, LeetCode, CodeChef, and HackerRank adapters in `ark_tools.py`
- [x] Optional username entry and explicit Proceed action in the frontend
- [x] Successful profile snapshot persistence and retrieval endpoint
- [x] Frontend progress dashboard
- [ ] Per-account profile ownership (requires authentication)
- [ ] Verify live provider behavior and data freshness for all platforms

---

## Quick Start

### One-Command Launch (macOS / Linux / Windows)
- **macOS / Linux:** `./start.sh`
- **Windows:** `start.bat`

This sets up `backend/.venv`, installs/verifies backend and frontend dependencies, creates `backend/.env` from `.env.example` if needed (add your `GEMINI_API_KEY` and optional `ELEVENLABS_API_KEY`), starts FastAPI (`:8000`) and Vite (`:5173`), and opens the app in your browser. On macOS/Linux, `start.sh` checks that both services become healthy; on Windows, use `start.bat`.

The Vite development server proxies API requests to `http://127.0.0.1:8000`, avoiding browser cross-origin/localhost fetch failures. Set `ARK_BACKEND_URL` to change the development proxy target; production builds can set `VITE_API_BASE_URL` when the API is hosted on another origin.

### Backend (Manual)
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Add GEMINI_API_KEY, TAVILY_API_KEY, ELEVENLABS_API_KEY
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```


---

## Cloudflare Code Mode Setup (Token & Context Window Optimization)

ARK uses **Cloudflare Code Mode** to execute LLM-generated filtering scripts in an isolated Cloudflare Worker sandbox, keeping raw scraped payloads out of the LLM context window and reducing token usage by up to ~90%.

### Step 1: Deploy the Cloudflare Worker
1. Navigate to the `codemode-worker` directory:
   ```bash
   cd codemode-worker
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Log in to your free Cloudflare account (no credit card required):
   ```bash
   npx wrangler login
   ```
4. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
   *If prompted to register a `workers.dev` subdomain, press `y` and choose a subdomain name.*
5. Copy the live Worker URL printed in the terminal (e.g., `https://ark-codemode-worker.<your-subdomain>.workers.dev`).

### Step 2: Connect the Backend
Add the Worker URL to `backend/.env`:
```env
CLOUDFLARE_CODEMODE_URL=https://ark-codemode-worker.<your-subdomain>.workers.dev
```
*(If `CLOUDFLARE_CODEMODE_URL` is omitted, ARK automatically falls back to the local Python sandbox.)*

### Step 3: Verify & Benchmark Token Savings
1. Start the backend and frontend.
2. Open the **Progress** page in the UI.
3. Click **Run Live Benchmark** to compare token usage **Without Code Mode** vs. **With Cloudflare Code Mode** and view the live savings graph.
