# ARK Project Architecture & MCP Server Guide

## 1. Directory Structure

The project has been organized with clear separation of concerns across the FastAPI web tier, the Multi-Agent AI tier, the Code Mode execution sandbox, the Platform SDKs, and the Model Context Protocol (MCP) servers:

```text
Ark/
├── .gitignore
├── README.md
├── progress.md
│
├── backend/
│   ├── app/
│   │   ├── main.py                     # FastAPI application entrypoint & middleware
│   │   │
│   │   ├── api/routes/                 # HTTP REST API routers
│   │   │   ├── resume.py               # Resume upload, tailoring, history, & vault
│   │   │   ├── interview.py            # Mock interview start, answer, voice & evaluation
│   │   │   ├── tracker.py              # LeetCode/GitHub/HackerRank progress endpoint
│   │   │   └── discovery.py            # Live search for hackathons, courses & jobs
│   │   │
│   │   ├── agents/                     # Multi-agent orchestration & Code Mode
│   │   │   ├── orchestrator.py         # Groq LLM agent loop with single-tool code dispatch
│   │   │   ├── sandbox.py              # Subprocess execution sandbox for Code Mode scripts
│   │   │   └── skills/                 # Agent system prompts (markdown format)
│   │   │       ├── interviewer.md      # 20+ years recruitment bar-raiser persona
│   │   │       ├── researcher.md       # Web researcher & data synthesizer persona
│   │   │       └── resume_tailor.md    # Senior Staff SWE resume tailoring persona
│   │   │
│   │   ├── mcp_servers/                # Standalone Model Context Protocol (MCP) Servers
│   │   │   ├── __init__.py             # MCP module exports
│   │   │   ├── coding_profiles_mcp.py  # MCP server for LeetCode, GitHub, HackerRank, CodeChef
│   │   │   └── discovery_mcp.py        # MCP server for Hackathons, Courses, and Jobs
│   │   │
│   │   ├── sdk/                        # Core platform fetchers & live scrapers
│   │   │   └── ark_tools.py            # Direct Python functions exposed to Code Mode & MCP
│   │   │
│   │   ├── services/                   # External media & AI services
│   │   │   └── voice_service.py        # ElevenLabs text-to-speech base64 audio pipeline
│   │   │
│   │   ├── models/                     # Data schemas & persistence
│   │   │   ├── db_models.py            # SQLAlchemy SQLite models (TailoredResume, InterviewSession)
│   │   │   └── schemas.py              # Pydantic request/response validation schemas
│   │   │
│   │   └── core/                       # Core configuration & database connection
│   │       ├── config.py               # Pydantic BaseSettings (.env reader)
│   │       └── database.py             # aiosqlite engine & sessionmaker
│   │
│   ├── requirements.txt                # Backend dependencies (fastapi, groq, mcp, sqlalchemy...)
│   └── ark.db                          # Local SQLite database
│
└── frontend/
    ├── src/
    │   ├── api.js                      # Centralized Fetch client connecting to FastAPI backend
    │   ├── App.jsx                     # Hash-based router & layout shell
    │   ├── main.jsx                    # React entrypoint
    │   ├── styles.css                  # UI styling & Koi/Pond aesthetic
    │   │
    │   ├── pages/                      # Application views
    │   │   ├── Landing.jsx             # Base camp & landing overview
    │   │   ├── Resume.jsx              # Resume upload & live highlighted diff tailor
    │   │   ├── Vault.jsx               # Dedicated Tailored Resume database vault & tracker
    │   │   ├── Interview.jsx           # Mock interview chat, technical scoring, audio orb
    │   │   ├── Progress.jsx            # Live GitHub/LeetCode climb dashboard & AI assessment
    │   │   ├── Courses.jsx             # Live course & certification discovery
    │   │   ├── Hackathons.jsx          # Live hackathon opportunity search
    │   │   └── Login.jsx               # Profile & user state
    │   │
    │   ├── components/                 # Reusable UI widgets (Orb, Sidebar, Mountain, etc.)
    │   └── hooks/                      # Custom hooks (useSpeech, usePond)
    ├── package.json
    └── vite.config.js
```

---

## 2. Standalone MCP Servers

The MCP servers are located in `backend/app/mcp_servers/`. They run standard MCP 2.x JSON-RPC servers over `stdio` and can be used directly with external tools like **Claude Desktop**, **Cursor**, or custom MCP clients.

### 1. `coding_profiles_mcp.py`
Exposes 4 live MCP tools:
- `fetch_leetcode_progress(username: str)`: Returns live count of Easy, Medium, and Hard solved problems.
- `fetch_github_profile(username: str)`: Returns public repos, stars, followers, and language breakdown.
- `fetch_hackerrank_badges(username: str)`: Returns badges earned and profile details.
- `fetch_codechef_rating(username: str)`: Returns competitive contest rating and star rank.

**How to run directly:**
```bash
cd backend
PYTHONPATH=. .venv/bin/python app/mcp_servers/coding_profiles_mcp.py
```

### 2. `discovery_mcp.py`
Exposes 3 live MCP tools:
- `search_upcoming_hackathons(query: str)`: Searches Devpost, Devfolio, and Unstop.
- `search_skill_courses(role_or_skill: str)`: Searches Coursera, Udemy, and freeCodeCamp.
- `search_job_postings(role: str, location: str)`: Searches software engineering positions across company career pages.

**How to run directly:**
```bash
cd backend
PYTHONPATH=. .venv/bin/python app/mcp_servers/discovery_mcp.py
```

### 3. Adding to Claude Desktop or Cursor (`claude_desktop_config.json`)

To connect these MCP servers to Claude Desktop, add them to your `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "ark-coding-profiles": {
      "command": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend/.venv/bin/python",
      "args": ["-m", "app.mcp_servers.coding_profiles_mcp"],
      "cwd": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend",
      "env": {
        "PYTHONPATH": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend"
      }
    },
    "ark-discovery": {
      "command": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend/.venv/bin/python",
      "args": ["-m", "app.mcp_servers.discovery_mcp"],
      "cwd": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend",
      "env": {
        "PYTHONPATH": "/Users/arunatheshdr/Downloads/myprojects/Ark/backend"
      }
    }
  }
}
```
