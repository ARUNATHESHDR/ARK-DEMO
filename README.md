# ARK — AI Career, Interview & Developer Growth System

**ARK** is a full-stack AI-powered career assistant designed to help developers tailor resumes, practice voice-enabled mock interviews, discover jobs/hackathons/courses, and track coding progress across platforms.

---

## Tech Stack

* **Backend:** FastAPI (Python 3), SQLAlchemy (Async) + SQLite (`aiosqlite`)
* **LLM & Agent:** Groq API with a custom `execute_python` Code Mode tool (subprocess execution; not a security-isolated sandbox)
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
│   │   │   ├── orchestrator.py   # Groq LLM loop + Code Mode tool calling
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
ARK exposes one Groq function tool, `execute_python`. When Code Mode is enabled, the model can write Python that imports the profile and search helpers from `app.sdk.ark_tools`; the orchestrator runs it in a subprocess and returns its output to Groq. This is a custom tool loop, not an MCP client.

Code Mode is enabled on the resume-tailoring path. Tracker, hackathon/course discovery, and interview routes bypass it; job discovery calls its provider services directly. The subprocess has a timeout but is not strongly isolated from its filesystem or network; do not treat it as a secure sandbox. Token savings are not established—the measured comparisons recorded in `WORKFLOW_REPORT.md` used more tokens for the tested Code Mode cases.

---

## Feature Workflows

1. **Resume Tailoring (`/resume/tailor`, `/resume/history`)**
   * User submits their existing resume, aimed role, and optional GitHub/LeetCode usernames.
   * Agent loads `resume_tailor` + `researcher` skills and enables Code Mode for optional platform lookups; route-level tool reliability has not been established. Tailored resumes are stored in SQLite.
2. **Mock Interviews (`/interview/start`, `/interview/answer`)**
   * User selects `oa` or `technical` round, aimed role, and optional resume.
   * Agent loads `interviewer` (+ `researcher`) skills, asks questions, scores answers (`0-10`), gives strengths/gaps feedback, and optionally returns ElevenLabs base64 MP3 audio.
3. **Job Discovery (`/discover/jobs`)**
   * Aggregates live listings from Himalayas, Arbeitnow, and Jobicy, with keyword, location, remote-only, and optional skills/preferences ranking filters.
   * `/discover/jobs/from-resume` extracts skills from an uploaded PDF or text resume and ranks matching listings. Partial provider failures are logged while available listings are returned; if all providers fail, the API returns HTTP 502.
   * Open the job board from the sidebar's briefcase icon or the **Find jobs** home shortcut. It supports keyword/location search, remote filtering, and resume matching.
4. **Course & Certification Discovery (`/discover/courses`)**
   * Uses the search adapter and researcher prompt; the route does not enable Code Mode.
5. **Hackathon Discovery (`/discover/hackathons`)**
   * Uses the search adapter and researcher prompt; the route does not enable Code Mode.
6. **Coding Progress Tracker (`/tracker/progress`)**
   * Accepts optional GitHub, LeetCode, CodeChef, and HackerRank usernames. Submitted handles are fetched by the direct SDK adapters; successful stats are upserted into `coding_profile_snapshots`. `GET /tracker/profiles/{platform}/{username}` exposes a saved snapshot. The AI assessment runs with Code Mode disabled.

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

This sets up `backend/.venv`, installs/verifies backend and frontend dependencies, creates `backend/.env` from `.env.example` if needed (add your `GROQ_API_KEY` and optional `ELEVENLABS_API_KEY`), starts FastAPI (`:8000`) and Vite (`:5173`), and opens the app in your browser. On macOS/Linux, `start.sh` checks that both services become healthy; on Windows, use `start.bat`.

### Backend (Manual)
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Add GROQ_API_KEY, TAVILY_API_KEY, ELEVENLABS_API_KEY
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```
