import base64
from typing import Optional
import httpx

from app.core.config import settings


async def text_to_speech_base64(text: str) -> Optional[str]:
    """Convert interviewer text to base64 MP3 using ElevenLabs."""
    if not settings.ELEVENLABS_API_KEY:
        return None
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{settings.ELEVENLABS_VOICE_ID}"
    headers = {
        "xi-api-key": settings.ELEVENLABS_API_KEY,
        "Content-Type": "application/json",
    }
    payload = {
        "text": text[:1500],
        "model_id": "eleven_monolingual_v1",
    }
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(url, json=payload, headers=headers)
        if resp.status_code != 200:
            return None
        return base64.b64encode(resp.content).decode("utf-8")
