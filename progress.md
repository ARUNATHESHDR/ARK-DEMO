# ARK Project Progress & Honest Architecture Audit

Historical audit generated: November 29, 2026

Current implementation updated: December 1, 2026

This document combines a historical audit of the ARK codebase with the dated implementation update below. It distinguishes observed behavior from implemented-but-untested features and production gaps.

## Gemini provider update — December 1, 2026

- Agent requests now use Google's Gemini OpenAI-compatible endpoint with `GEMINI_API_KEY` and `GEMINI_MODEL`; Groq has been removed from runtime provider selection and dependencies.
- Code Mode remains controlled by the shared runtime flag. When `CLOUDFLARE_CODEMODE_URL` is configured, execution is sent to the Worker; otherwise the local Python subprocess is used.
- Groq references in the older audit sections below describe historical behavior only. The `.env` key was renamed without displaying its value; a valid Gemini API key from Google AI Studio is required.

## Implementation update — December 1, 2026

This update supersedes the older Progress Tracker and Code Mode statements below where they conflict. The older audit remains a historical snapshot.

- The Progress page now accepts optional GitHub, LeetCode, HackerRank, and CodeChef usernames and fetches only after the user clicks **Proceed**.
- `POST /tracker/progress` trims and skips blank handles, calls the existing SDK adapters directly, and upserts successful results into SQLite table `coding_profile_snapshots`, keyed by platform and username. Provider error results are returned but not stored.
- `GET /tracker/profiles/{platform}/{username}` retrieves a saved snapshot. The endpoint is available to other API clients, but no account ownership/authentication exists; snapshots are shared by platform and username.
- The tracker assessment uses the shared Code Mode setting. Successful profile snapshots remain global by platform and username; the app has no account ownership/authentication.
- Verification performed for the tracker update: frontend production build passed. An in-memory SQLite API test with mocked provider functions passed for blank handles, trimming, all four platform snapshots, retrieval, upsert, and provider-error handling. This did not verify live external provider calls or Gemini.

## Current implementation update — December 1, 2026

- Job discovery now fetches listings from Himalayas, Arbeitnow, and Jobicy. `POST /discover/jobs` supports keyword, location, remote-only, and optional skills/preferences ranking; `POST /discover/jobs/from-resume` extracts profile keywords from PDF/TXT uploads and ranks matching listings.
- The frontend job board is implemented in `frontend/src/pages/Jobs.jsx`, linked from the sidebar and the Landing page's visible **Find jobs** shortcut. Voice navigation recognizes job-search commands.
- Provider behavior is explicit: partial provider failures are logged while available results are returned; if all providers fail, the API responds with HTTP 502. Listing freshness and external-provider availability were not validated by these checks.
- Voice input/output uses `MediaRecorder` with `/voice/stt` and `/voice/tts`; ElevenLabs credentials are required, and successful live ElevenLabs use was not verified here.
- Verification for this update: frontend production build passed; browser smoke test confirmed the home shortcut opens `/#jobs`; backend syntax/OpenAPI checks and mocked job matching/provider-outage checks passed. No live job-provider calls were made.

---

## 1. How to Run the Project

From the repository root, the launch script is the simplest option:

```bash
./start.sh
```
On Windows, run `start.bat`. The scripts prepare dependencies, create `backend/.env` from `.env.example` if needed, and start both services. Add `GEMINI_API_KEY` and any other required provider keys in `backend/.env`.

For manual startup, use two terminals from the repository root:

### Backend (FastAPI)
```bash
cd backend
python3 -m venv .venv  # omit if the environment already exists
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # then add GEMINI_API_KEY and other required API keys
uvicorn app.main:app --reload --port 8000
```

### Frontend (React + Vite)
```bash
cd frontend
npm run dev
```

The frontend is at `http://localhost:5173`; backend API docs are at `http://localhost:8000/docs`.

---

## 2. Completely Honest Audit: What is 100% Real vs. What is Faked / Simplified

### Feature 1: Progress Tracker (GitHub, LeetCode, CodeChef, HackerRank)
* **Status**: **Profile fetch and persistence implemented; live-provider behavior still requires verification**
* **What is Real**:
  * User-entered handles are optional; blank values are skipped and submitted values are trimmed.
  * Successful adapter results are upserted into `coding_profile_snapshots` and can be retrieved by platform and username.
  * The frontend presents the returned profile data and the AI assessment.
* **What is Faked / Simplified**:
  * **CodeChef**: Done via HTML scraping. CodeChef frequently changes CSS classes, which can fail or get rate-limited.
  * **Historical Weekly Solves chart**: In the UI, the weekly solves chart is currently rendered from a static distribution rather than historic daily submission scraping (LeetCode does not provide an easy historical submission calendar through basic public GraphQL without cookies/session tokens).
  * Snapshots are shared by platform and username, not scoped to an authenticated ARK account.
  * Recent persistence tests used mocked provider functions; they did not verify live external calls or data freshness.

---

### Feature 2: Code Mode Agent (Cloudflare Worker with local fallback)
* **Status**: **Code execution observed; route reliability and isolation are limited**
* **What is Real**:
  * The Gemini model is given a single execution tool `execute_python`.
  * The LLM writes Python scripts that import `app.sdk.ark_tools` directly.
  * `backend/app/agents/sandbox.py` runs this script in a subprocess with `PYTHONPATH` set, executes it, captures stdout, and passes only the summary back to the model.
  * A prior standalone test observed generated Python call the LeetCode SDK helper and return a solved count.
* **What is Simplified / Caution**:
  * The runner uses `subprocess.run` with a timeout, but it is not an isolated WebAssembly (Wasm) or Docker jail. Model-generated Python has filesystem and network access; do not expose it to untrusted public inputs as a secure sandbox.

---

### Feature 3: Resume Tailoring
* **Status**: **REAL AI ENGINE, SIMPLIFIED FILE PARSING**
* **What is Real**:
  * You can paste any text resume, specify an aimed role and company, and click "Tailor Resume".
  * The Gemini agent parses the resume and the route enables Code Mode; generated output is converted to the expected resume response shape. A prior route audit observed repeated tool calls and syntax errors, so reliable tool execution on this route is not established.
  * Tailored resumes are stored in SQLite database `ark.db`.
  * You can download the tailored resume as a `.md` file.
* **What is Faked / Simplified**:
  * **Job URL Scraping**: If you paste a URL from LinkedIn or Workday, it does not currently deep-scrape behind job board authentication paywalls. It works best when you paste the job text or title directly.
  * **Complex PDF Formatting**: Uploading raw `.txt` files extracts cleanly. While `pypdf` is installed, full two-column visual PDF extraction with formatting preservation is simplified.

---

### Feature 4: Mock Interview with Voice
* **Status**: **AI interview flow implemented; ElevenLabs voice requires configuration and live service behavior remains unverified**
* **What is Real**:
  * Dynamically queries Gemini to generate 3 company-specific questions (Google, Amazon, Stripe, etc.) for Coding, System Design, or Behavioral.
  * Answer evaluation is 100% live: the LLM analyzes your answer, provides strengths/weaknesses, scores it out of 10, and renders a final Bar Raiser report.
  * Microphone recording uses `MediaRecorder` and sends audio to `/voice/stt`; route/voice commands use `/voice/navigate/audio`.
  * Speech output uses `/voice/tts` and audio returned by the interview API. A valid `ELEVENLABS_API_KEY` is required; live ElevenLabs playback was not verified in the latest checks.
* **What is Faked / Simplified**:
  * **Code Execution in Interview**: There is no live code runner (like Monaco editor with a Python/Java test suite) during the interview. The user explains or types their solution/pseudocode in text, and the LLM evaluates the logic.
  * **Fixed 3-Question Limit**: The interview hardcodes 3 questions per session rather than a continuous 45-minute branching conversation.

---

### Feature 5: Finding Hackathons (Devpost, Devfolio, Unstop)
* **Status**: **Search adapter plus LLM structuring; not Code Mode**
* **What is Real**:
  * Searches the live web using DuckDuckGo HTML scraping / Tavily API.
  * The Researcher LLM takes raw search results and structures them into event cards with dates, prize pools, and links.
  * The cards link directly to the real websites.
* **What is Faked / Simplified**:
  * There are no official public APIs for Devpost, Devfolio, or Unstop. We are relying on search indexing. Some cards may occasionally have approximate prize pools or dates if the search snippet lacks details.

---

### Feature 6: Finding Courses (Coursera, Udemy, freeCodeCamp)
* **Status**: **Search adapter plus LLM structuring; not Code Mode**
* **What is Real**:
  * Live search querying Coursera, Udemy, and freeCodeCamp based on the user's target role and skill gaps.
  * Clicking the card links out directly to the course or search query on that platform.
* **What is Faked / Simplified**:
  * Course progress tracking (e.g. "62% done") is not connected via OAuth to your personal Udemy/Coursera accounts (Udemy and Coursera do not provide free individual user learning APIs to third parties without an enterprise partner contract).

---

### Feature 7: Job Discovery
* **Status**: **Backend and frontend implemented; live listing freshness is not guaranteed**
* **What is Real**:
  * `/discover/jobs` fetches listings from Himalayas, Arbeitnow, and Jobicy and filters by keyword, location, and remote status; optional skills/preferences can rank results.
  * `/discover/jobs/from-resume` accepts PDF/TXT resume files, extracts a profile, and ranks matching listings.
  * The Jobs board is accessible from the sidebar and the Landing page's **Find jobs** shortcut. Resume matches display scores and matched terms.
* **What is Simplified / Caution**:
  * Resume skill extraction is based on text and a curated catalog; it is not OCR or a semantic LLM profile.
  * External providers can be unavailable or return stale listings. Check the original posting before applying.

---

## 3. What Needs to Be Done (Pending Features for Full Production)

| Priority | Feature / Gap | What is Missing |
| :--- | :--- | :--- |
| **High** | **Authentication & User Sessions** | Right now, there is a mock login page (`Login.jsx`). The backend does not yet enforce JWT tokens or user-specific rows in SQLite (all resumes and interviews are currently global). |
| **High** | **In-Browser Code Editor for OA** | Add a Monaco Editor (`@monaco-editor/react`) in `Interview.jsx` so candidates can write real Python/C++/Java code and run test cases during the Coding round. |
| **Medium** | **Dockerized Code Mode Sandbox** | Move `sandbox.py` from local `subprocess.run` to an isolated Docker container or Pyodide (Wasm) worker so users cannot execute unsafe local system commands. |
| **Medium** | **Full PDF Export** | Currently exports the tailored resume as Markdown (`.md`). Need a PDF generator (e.g. `weasyprint` or LaTeX) to output a formatted 1-page PDF. |
| **Medium** | **LeetCode History Scraping** | To show the 6-week climb chart with real numbers, write a targeted scraper for the user's LeetCode submission calendar. |
| **Low** | **ElevenLabs Voice Customization** | Add voice selection dropdown in the UI so the candidate can pick their interviewer's persona/accent. |

---

## 4. Summary Verdict

* **Is dummy/mock data removed?**: The audit observed several live API paths, but that does not prove every displayed value is live or accurate.
* **Is Code Mode working?**: The custom tool loop and standalone SDK execution were observed, but route reliability is limited and the subprocess is not isolated. It is enabled on resume tailoring, not tracker/discovery/interview. Token savings are not established.
* **Is the profile connection flow implemented?**: Yes. The UI submits optional usernames, successful provider results are saved and retrievable, and mocked-provider API tests plus a frontend build passed. Live provider behavior was not retested as part of this update.
