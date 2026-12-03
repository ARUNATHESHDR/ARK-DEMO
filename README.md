# ARK

ARK is a full-stack career preparation application with resume tailoring, mock interviews, coding-profile tracking, career discovery, application management, and optional voice navigation.

## Working Features

- Tailor PDF or text resumes for a role or company using Gemini
- Save and reopen tailored resumes
- Search jobs from Himalayas, Arbeitnow, and Jobicy
- Match resume skills to live job listings
- Discover courses and hackathons
- Track GitHub, LeetCode, HackerRank, and CodeChef profiles
- Run coding, system-design, and behavioral interview sessions
- Save, filter, and update job applications
- Navigate ARK by text or ElevenLabs speech-to-text
- Use ElevenLabs text-to-speech for interview and navigation responses

## Stack

| Area | Technology |
| --- | --- |
| Frontend | React 18, Vite 5 |
| Backend | Python, FastAPI, Pydantic |
| Database | SQLite through SQLAlchemy async and aiosqlite |
| AI | Gemini OpenAI-compatible API |
| Voice | ElevenLabs REST API |

## Start

Requirements:

- Python 3.10+
- Node.js and npm

Create the local environment file:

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

Services:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:8000`
- API docs: `http://localhost:8000/docs`

## Environment

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Enables Gemini interview and resume features |
| `GEMINI_MODEL` | Overrides the Gemini model |
| `ELEVENLABS_API_KEY` | Enables ElevenLabs voice features |
| `ELEVENLABS_VOICE_ID` | Default voice |
| `ELEVENLABS_MODEL_ID` | Text-to-speech model |
| `ELEVENLABS_STT_MODEL_ID` | Speech-to-text model |
| `TAVILY_API_KEY` | Optional course and roadmap search provider |
| `GITHUB_TOKEN` | Optional GitHub API authentication |
| `DATABASE_URL` | Optional SQLAlchemy database URL |

Do not commit real API keys.

## API

| Prefix | Responsibility |
| --- | --- |
| `/resume` | PDF/text parsing, tailoring, saved resumes, and history |
| `/interview` | Interview sessions, answers, reports, and history |
| `/tracker` | Coding profiles and applications |
| `/discover` | Live jobs, courses, and hackathons |
| `/voice` | Voice status, TTS, STT, and navigation |
| `/health` | Backend liveness |

## Validation

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```

```bash
cd frontend
npm run build
```

## Demo Constraints

- The demo has no authentication or per-user record isolation.
- SQLite is created with `create_all`; no migration framework is configured.
- External listing and profile results depend on provider availability.
- Voice features require valid ElevenLabs credentials.
