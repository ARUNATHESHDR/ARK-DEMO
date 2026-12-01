import base64
from typing import Any, Dict, List, Optional
import httpx

from app.core.config import settings

ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1"
PLACEHOLDER_KEYS = {"", "your_elevenlabs_api_key_here", "your_api_key"}


class VoiceServiceError(Exception):
    """Raised when ElevenLabs TTS/STT cannot be completed."""

    def __init__(self, detail: str, status_code: int = 502):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def is_elevenlabs_configured() -> bool:
    key = (settings.ELEVENLABS_API_KEY or "").strip()
    return key not in PLACEHOLDER_KEYS


def _require_api_key() -> str:
    key = (settings.ELEVENLABS_API_KEY or "").strip()
    if key in PLACEHOLDER_KEYS:
        raise VoiceServiceError(
            "ELEVENLABS_API_KEY is not configured. Add your key to backend/.env.",
            status_code=503,
        )
    return key


def _extract_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        detail = data.get("detail")
        if isinstance(detail, dict):
            return str(detail.get("message") or detail.get("status") or resp.text)[:300]
        if isinstance(detail, str):
            return detail[:300]
    except Exception:
        pass
    return (resp.text or f"HTTP {resp.status_code}")[:300]


async def text_to_speech_bytes(
    text: str,
    voice_id: Optional[str] = None,
    model_id: Optional[str] = None,
) -> bytes:
    """Convert text to MP3 bytes using the ElevenLabs TTS API."""
    api_key = _require_api_key()
    clean_text = (text or "").strip()[:2500]
    if not clean_text:
        raise VoiceServiceError("Text for speech synthesis is empty.", status_code=400)

    vid = (voice_id or settings.ELEVENLABS_VOICE_ID or "21m00Tcm4TlvDq8ikWAM").strip()
    mid = (model_id or settings.ELEVENLABS_MODEL_ID or "eleven_flash_v2_5").strip()
    url = f"{ELEVENLABS_BASE_URL}/text-to-speech/{vid}"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": clean_text,
        "model_id": mid,
        "voice_settings": {
            "stability": 0.5,
            "similarity_boost": 0.75,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.post(url, json=payload, headers=headers)
    except httpx.HTTPError as exc:
        raise VoiceServiceError(f"Could not reach ElevenLabs TTS: {exc}", status_code=502) from exc

    if resp.status_code != 200:
        status = resp.status_code if 400 <= resp.status_code < 500 else 502
        raise VoiceServiceError(f"ElevenLabs TTS error ({resp.status_code}): {_extract_error(resp)}", status_code=status)

    return resp.content


async def text_to_speech_base64(
    text: str,
    voice_id: Optional[str] = None,
    model_id: Optional[str] = None,
) -> Optional[str]:
    """Convert text to base64 MP3 using ElevenLabs.

    Returns None when unconfigured or on transient errors so callers can still complete non-audio workflows.
    """
    try:
        audio = await text_to_speech_bytes(text=text, voice_id=voice_id, model_id=model_id)
    except VoiceServiceError:
        return None
    return base64.b64encode(audio).decode("utf-8")


async def speech_to_text(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    content_type: str = "audio/webm",
    language_code: Optional[str] = None,
) -> Dict[str, Any]:
    """Transcribe spoken audio bytes using ElevenLabs Scribe STT API."""
    api_key = _require_api_key()
    if not audio_bytes:
        raise VoiceServiceError("Uploaded audio recording is empty.", status_code=400)

    model_id = (settings.ELEVENLABS_STT_MODEL_ID or "scribe_v1").strip()
    url = f"{ELEVENLABS_BASE_URL}/speech-to-text"
    headers = {"xi-api-key": api_key}
    form_data: Dict[str, str] = {"model_id": model_id}
    if language_code:
        form_data["language_code"] = language_code.strip()

    files = {
        "file": (
            filename or "recording.webm",
            audio_bytes,
            content_type or "audio/webm",
        )
    }

    try:
        async with httpx.AsyncClient(timeout=35) as client:
            resp = await client.post(url, headers=headers, data=form_data, files=files)
    except httpx.HTTPError as exc:
        raise VoiceServiceError(f"Could not reach ElevenLabs STT: {exc}", status_code=502) from exc

    if resp.status_code != 200:
        status = resp.status_code if 400 <= resp.status_code < 500 else 502
        raise VoiceServiceError(f"ElevenLabs STT error ({resp.status_code}): {_extract_error(resp)}", status_code=status)

    data = resp.json()
    return {
        "text": (data.get("text") or "").strip(),
        "language_code": data.get("language_code"),
        "model_id": model_id,
    }


async def list_voices() -> List[Dict[str, Any]]:
    """Fetch available ElevenLabs voices for the configured API key."""
    api_key = _require_api_key()
    url = f"{ELEVENLABS_BASE_URL}/voices"
    headers = {"xi-api-key": api_key}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise VoiceServiceError(f"Could not reach ElevenLabs Voices: {exc}", status_code=502) from exc

    if resp.status_code != 200:
        status = resp.status_code if 400 <= resp.status_code < 500 else 502
        raise VoiceServiceError(f"ElevenLabs Voices error ({resp.status_code}): {_extract_error(resp)}", status_code=status)

    voices = resp.json().get("voices") or []
    return [
        {
            "voice_id": v.get("voice_id"),
            "name": v.get("name"),
            "category": v.get("category"),
            "labels": v.get("labels") or {},
        }
        for v in voices
        if isinstance(v, dict) and v.get("voice_id")
    ]
