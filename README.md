# ARK — AI Career, Interview & Developer Growth System

**ARK** is a full-stack AI-powered career assistant designed to help developers tailor resumes, practice voice-enabled mock interviews, discover jobs/hackathons/courses, and track coding progress across platforms.

---

## Tech Stack

* **Backend:** FastAPI (Python 3), SQLAlchemy (Async) + SQLite (`aiosqlite`)
* **LLM & Agent:** Groq API (`llama-3.3-70b-versatile`) with **Code Mode** sandboxed execution
* **Voice:** ElevenLabs Text-to-Speech (TTS)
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
│   │   ├── services/
│   │   │   └── voice_service.py  # ElevenLabs TTS integration
│   │   └── api/routes/       # /resume, /interview, /discover, /tracker
│   └── requirements.txt
└── frontend/                 # React + Vite UI
```

### How Code Mode Works
Instead of injecting dozens of large JSON tool schemas into every Groq prompt, ARK exposes a **single tool** (`execute_python`) to the LLM:
1. The LLM writes a short Python script importing from `app.sdk.ark_tools`.
2. `sandbox.py` executes the script in an isolated subprocess with a strict timeout.
3. Large API responses (GitHub repos, LeetCode stats, Tavily search results) are filtered inside Python, and only the concise `print()` output is returned to the LLM—cutting context window usage and token costs significantly.

---

## Feature Workflows

1. **Resume Tailoring (`/resume/tailor`, `/resume/history`)**
   * User submits their existing resume, aimed role, and optional GitHub/LeetCode usernames.
   * Agent loads `resume_tailor` + `researcher` skills, fetches platform highlights via Code Mode, tailors the resume, and stores it in SQLite.
2. **Mock Interviews (`/interview/start`, `/interview/answer`)**
   * User selects `oa` or `technical` round, aimed role, and optional resume.
   * Agent loads `interviewer` (+ `researcher`) skills, asks questions, scores answers (`0-10`), gives strengths/gaps feedback, and optionally returns ElevenLabs base64 MP3 audio.
3. **Job Discovery (`/discover/jobs`)**
   * Agent uses `researcher` skill + Code Mode `web_search` to find postings across LinkedIn, Naukri, and company career pages.
4. **Course & Certification Discovery (`/discover/courses`)**
   * Agent searches Coursera, Udemy, and freeCodeCamp for courses matching the user's target role.
5. **Hackathon Discovery (`/discover/hackathons`)**
   * Agent searches Devpost, Devfolio, and Unstop for upcoming hackathons.
6. **Coding Progress Tracker (`/tracker/progress`)**
   * Agent queries GitHub, LeetCode, CodeChef, and HackerRank via Code Mode and generates a unified progress report.

---

## Project Progress Checklist

### 1. Resume Tailoring
- [x] FastAPI `/resume/tailor` and `/resume/history` endpoints
- [x] `resume_tailor` skill prompt + SQLite storage (`TailoredResume`)
- [ ] PDF/DOCX resume upload & parsing
- [ ] Export tailored resume as downloadable PDF
- [ ] Frontend UI integration

### 2. Mock Interviews (OA & Technical + Voice)
- [x] FastAPI `/interview/start` and `/interview/answer` endpoints
- [x] `interviewer` skill prompt + session transcript storage (`InterviewSession`)
- [x] ElevenLabs TTS integration (`voice_service.py`)
- [ ] Speech-to-Text (STT) for user voice answers
- [ ] Frontend voice interview room UI

### 3. Hackathon Discovery
- [x] FastAPI `/discover/hackathons` endpoint using Code Mode + Tavily
- [ ] Frontend hackathon feed & filters

### 4. Course & Certification Discovery
- [x] FastAPI `/discover/courses` endpoint using Code Mode + Tavily
- [ ] Frontend course recommendations UI

### 5. Job Discovery
- [x] FastAPI `/discover/jobs` endpoint using Code Mode + Tavily
- [ ] Frontend job board UI & resume-match scoring

### 6. Coding Progress Tracker
- [x] FastAPI `/tracker/progress` endpoint
- [x] GitHub, LeetCode, CodeChef, and HackerRank adapters in `ark_tools.py`
- [ ] Frontend progress dashboard & charts

---

## Quick Start

### One-Command Launch (macOS / Linux / Windows)
- **macOS / Linux:** `./start.sh`
- **Windows:** `start.bat`

This sets up `backend/.venv`, installs backend/frontend dependencies if needed, creates `backend/.env` from `.env.example` (add your `GROQ_API_KEY` and `ELEVENLABS_API_KEY`), starts both FastAPI (`:8000`) and Vite (`:5173`), and opens the app in your browser.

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
