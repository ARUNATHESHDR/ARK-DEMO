from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(_ENV_PATH), env_file_encoding="utf-8", extra="ignore")

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    ELEVENLABS_API_KEY: str = ""
    ELEVENLABS_VOICE_ID: str = "21m00Tcm4TlvDq8ikWAM"
    ELEVENLABS_MODEL_ID: str = "eleven_flash_v2_5"
    ELEVENLABS_STT_MODEL_ID: str = "scribe_v1"
    TAVILY_API_KEY: str = ""
    GITHUB_TOKEN: str = ""
    DATABASE_URL: str = "sqlite+aiosqlite:///./ark.db"
    CODE_MODE_TIMEOUT_SEC: int = 10
    CLOUDFLARE_CODEMODE_URL: str = ""


settings = Settings()
