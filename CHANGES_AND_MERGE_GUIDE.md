# ARK Changes & Teammate Merge Guide

This document summarizes all changes implemented on this branch and explains how to preserve every feature cleanly when merging or combining with a teammate's updates.

---

## 1. Summary of Changes Made

### A. ElevenLabs TTS, STT & Voice Navigation Routing
1. **Backend ElevenLabs Service (`backend/app/services/voice_service.py`)**
   - `text_to_speech_bytes` & `text_to_speech_base64`: Synthesizes speech via `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}` (`eleven_flash_v2_5` by default).
   - `speech_to_text`: Transcribes uploaded mic recordings (`webm`/`mp4`/`ogg`/`wav`) via `POST https://api.elevenlabs.io/v1/speech-to-text` (`scribe_v1` by default).
   - `list_voices`: Fetches available voices via `GET https://api.elevenlabs.io/v1/voices`.
   - `VoiceServiceError` surfaces clear HTTP status codes (`503` if `ELEVENLABS_API_KEY` is missing/placeholder, `4xx/502` on API errors).
2. **Backend Config (`backend/app/core/config.py`, `backend/.env.example`)**
   - Added `ELEVENLABS_MODEL_ID` (`eleven_flash_v2_5`) and `ELEVENLABS_STT_MODEL_ID` (`scribe_v1`) alongside `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`.
3. **Backend Voice Router (`backend/app/api/routes/voice.py`, registered in `backend/app/main.py`, schemas in `backend/app/models/schemas.py`)**
   - `GET /voice/status`: Reports whether `ELEVENLABS_API_KEY` is configured and active models/voice ID.
   - `GET /voice/voices`: Lists voices from ElevenLabs.
   - `POST /voice/tts`: Returns `audio/mpeg` bytes (or JSON `audio_base64` when `format: "base64"`).
   - `POST /voice/stt`: Accepts `multipart/form-data` audio file and returns transcribed text from ElevenLabs Scribe.
   - `POST /voice/navigate` & `POST /voice/navigate/audio`: Resolves spoken/typed commands to ARK routes (`home`, `resume`, `vault`, `interview`, `interviews`, `progress`, `courses`, `jobs`, `hackathons`, `login`) plus interview seed parameters (`company`, `round_type`), and returns an ElevenLabs TTS confirmation clip.
4. **Frontend Voice Hooks & Context (`frontend/src/api.js`, `frontend/src/hooks/useSpeech.js`, `frontend/src/hooks/useListen.js`, `frontend/src/voice.jsx`, `frontend/src/App.jsx`)**
   - `useSpeech.js` replaces `window.speechSynthesis` with ElevenLabs `/voice/tts` and `audio_base64` playback, wired to a Web Audio `AnalyserNode` for real audio-level `Orb` metering.
   - `useListen.js` replaces `window.SpeechRecognition` with `MediaRecorder` + ElevenLabs `/voice/stt` (and optional `onAudio` passthrough for single-round-trip `/voice/navigate/audio`), plus live mic `AnalyserNode` metering for the Koi `Orb`.
   - `VoiceProvider` (`voice.jsx`) wraps `App.jsx` so voice navigation audio, mute state, and `NAV_SEED_KEY` (`sessionStorage`) persist across route changes without overlapping audio.
   - Wired into `Landing.jsx` (replacing the old hardcoded demo timer) and the bottom voice orb in `Sidebar.jsx` for global voice navigation from any page.

### B. Mock Interview Greeting & Manual Start Flow (`frontend/src/pages/Interview.jsx`)
- Removed auto-start on page load and company/round switch.
- On entry, the interviewer greets the user (in chat and via ElevenLabs TTS when unmuted) and asks them to pick a company and round type on the right.
- Added a `.lobby-card` with a **Start Interview** button; the timer (`00:00`) and answer composer stay idle until the user clicks **Start Interview**.
- Switching company or round during/after an active session resets back to the ready-to-start prompt for the newly selected company.
- Plays ElevenLabs `audio_base64` (or `/voice/tts`) for start, follow-ups, and final report verdicts.

### C. UI Consistency, Fixed Window Sizing & Scrollability
- **`frontend/src/styles.css`**:
  - Locked `.shell` and `.stage` to `100dvh` so scrollable pages (`Progress`, `Courses`, `Hackathons`) scroll smoothly via `.stage`, while split-pane workspaces (`Interview`, `Resume`, `Vault`, `InterviewHistory`) use `.pond.pg.fixed-pg` with `min-height: 0` on flex/grid containers.
  - Narrowed the sidebar `.rail` to `38px` (`34px` on mobile) and scaled `.rb` (`28px`), icons (`14px` in `Sidebar.jsx`), `.logo` (`12px`), and the voice `<Orb>` (`18px`).
  - Fixed `.pond h1` `min-height` in `Landing.jsx` so rotating headlines do not shift the prompt card vertically.
- **`Vault.jsx` & `InterviewHistory.jsx`**: Replaced the inverted `.ivx` grid with `.split-view` (`340px minmax(0, 1fr)`) and independently scrollable `.split-list` and `.split-detail-body` panes.
- **`Resume.jsx`**: Added consistent `.pg-head`, replaced the unstable `aspect-ratio` `.a4` layout with `.rs-in` (`minmax(340px, 46%) minmax(0, 1fr)`), enabled vertical scrolling in `.sres` and `.rs-side`, and standardized readable `13.5px` resume preview typography.
- **`Progress.jsx`, `Courses.jsx`, `Hackathons.jsx`**: Preserved teammate's 4-platform public profile sync (`GitHub`, `LeetCode`, `HackerRank`, `CodeChef`) and balanced `.pgrid` to 4 columns (`repeat(4, minmax(0, 1fr))` with `.s3` spanning full width) and scrollable `.solves`; set `.hgrid` to `align-content: start` so cards/empty states don't stretch to `100vh`.

### D. One-Command Launchers (`start.sh`, `start.bat`, `backend/requirements.txt`, `README.md`)
- Added `start.sh` (macOS/Linux) and `start.bat` (Windows) to set up `backend/.venv`, install dependencies, initialize `backend/.env` from `.env.example`, start FastAPI (`:8000`) and Vite (`:5173`), and open the browser.
- Added `pypdf>=4.0.0` and `beautifulsoup4>=4.12.0` to `backend/requirements.txt` (required by existing `resume.py` and `ark_tools.py`).

### E. Live Job Discovery and Frontend Job Board
- Added `backend/app/services/job_sources.py`, `job_service.py`, and `resume_profile.py` to fetch and normalize listings from Himalayas, Arbeitnow, and Jobicy; filter and rank results; and extract resume skills/keywords.
- `POST /discover/jobs` accepts keyword/query, location, remote-only, skills, preferences, and result limit. It retains compatibility with the earlier `{query, aimed_role}` request.
- `POST /discover/jobs/from-resume` accepts a PDF or TXT resume, extracts a profile, and returns matching listings. All-provider outages return HTTP 502; partial provider failures are logged while available listings are used.
- Added `frontend/src/pages/Jobs.jsx`, linked from the sidebar and a visible **Find jobs** shortcut on the Landing page. The board supports keyword/location search, remote filtering, resume matching, match scores, and source links.
- Added `jobs` to voice route resolution so spoken/typed navigation can open the Jobs page.

---

## 2. How to Preserve These Features When Merging Teammate Changes

When pulling or merging work from your teammate's branch, protect these integration points:

1. **Keep `voice.router` registered in `backend/app/main.py`**
   - If your teammate adds new API routers to `main.py`, keep `from app.api.routes import ..., voice` and `app.include_router(voice.router)`.
   - Never delete `app/services/voice_service.py` or `app/api/routes/voice.py`, and keep `ELEVENLABS_MODEL_ID` and `ELEVENLABS_STT_MODEL_ID` in `backend/app/core/config.py` and `.env.example`.

2. **Preserve `VoiceProvider` in `frontend/src/App.jsx`**
   - If your teammate adds new pages/routes to `ROUTES` in `App.jsx`:
     1. Keep `<VoiceProvider onNavigate={go}>` wrapping `<div className="shell">`.
     2. Add any new route keys to `ROUTE_LABELS` and `resolve_navigation()` in `backend/app/api/routes/voice.py` so voice navigation supports their new pages too. The `jobs` route is already registered.

3. **Do not reintroduce browser `speechSynthesis` or `SpeechRecognition`**
   - Keep `frontend/src/hooks/useSpeech.js` (ElevenLabs TTS) and `frontend/src/hooks/useListen.js` (MediaRecorder + ElevenLabs STT) intact.
   - Any component wanting TTS/STT should call `useVoice()` (`speak`, `speakAudioBase64`, `stop`, `muted`) and `useListen()`, not `window.speechSynthesis` or `webkitSpeechRecognition`.

4. **Keep `Interview.jsx` lobby/start behavior & `NAV_SEED_KEY`**
   - If your teammate edits `Interview.jsx`, avoid adding back an unconditional `useEffect(() => { beginSession(...) }, [co, roundType])`—that would re-enable auto-starting on page load.
   - Keep `NAV_SEED_KEY` reading in `readSeed()` so voice commands like *"Practice a Google design interview"* pre-select the company/round in the lobby.

5. **Preserve layout CSS classes when adding or editing pages**
   - Wrap new workspace pages in `<section className="pond pg" ref={pond}><div className="pg-in">...</div></section>` (scrollable) or `<section className="pond pg fixed-pg" ref={pond}><div className="pg-in fixed">...</div></section>` (split-pane fixed viewport).
   - Keep `Jobs.jsx` registered in `frontend/src/App.jsx`, reachable from `Sidebar.jsx`, and exposed through the Landing page's **Find jobs** shortcut.
   - For two-column list + detail pages (like `Vault` / `InterviewHistory`), use `.split-view`, `.split-list`, and `.split-detail` / `.split-detail-body` instead of `.ivx` (which puts the fixed-width column on the right).
   - Keep `min-height: 0` on flex/grid containers that hold scrollable areas so inner scrolling stays functional.

6. **Keep `start.sh`, `start.bat`, and `requirements.txt` in sync**
   - If your teammate adds new Python imports or npm packages, add them to `backend/requirements.txt` or `frontend/package.json`. `start.sh` tracks the backend requirements and frontend package/lock files; `start.bat` verifies backend requirements and runs `npm install` when launched.
   - Keep `backend/.env` and `backend/ark.db` untracked (covered by `.gitignore`).
