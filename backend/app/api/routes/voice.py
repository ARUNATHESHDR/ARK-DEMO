import asyncio
import json
import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile

from app.agents.orchestrator import run_agent
from app.core.config import settings
from app.models.schemas import (
    STTResponse,
    TTSRequest,
    VoiceNavigateRequest,
    VoiceNavigateResponse,
)
from app.services.voice_service import (
    VoiceServiceError,
    is_elevenlabs_configured,
    list_voices,
    speech_to_text,
    text_to_speech_base64,
    text_to_speech_bytes,
)

router = APIRouter(prefix="/voice", tags=["Voice (ElevenLabs)"])

MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB upload safety cap

ROUTE_LABELS = {
    "home": "Base Camp",
    "resume": "Resume Tailor",
    "vault": "Tailored Resume Vault",
    "interview": "Mock Interview",
    "interviews": "Interview History",
    "progress": "Progress Tracker",
    "courses": "Courses & Skills",
    "jobs": "Job Discovery",
    "hackathons": "Hackathons",
    "login": "Profile & Account",
}

KNOWN_COMPANIES = ("Google", "Amazon", "Stripe", "Microsoft", "Uber", "Meta", "Netflix", "Apple")


def _raise_voice_http(err: VoiceServiceError) -> None:
    raise HTTPException(status_code=err.status_code, detail=err.detail)


def _extract_interview_params(lower_text: str) -> Dict[str, Any]:
    params: Dict[str, Any] = {}
    for company in KNOWN_COMPANIES:
        if re.search(rf"\b{re.escape(company.lower())}\b", lower_text):
            params["company"] = company
            break
    if re.search(r"\b(system\s*design|design)\b", lower_text):
        params["round_type"] = "design"
    elif re.search(r"\b(behavior|behavioral|hr|leadership)\b", lower_text):
        params["round_type"] = "behavioral"
    elif re.search(r"\b(coding|dsa|algorithm|algorithms|oa)\b", lower_text):
        params["round_type"] = "coding"
    return params


async def resolve_navigation(transcript: str) -> Dict[str, Any]:
    """Map a spoken or typed command to an ARK page route and optional parameters."""
    text = (transcript or "").strip()
    lower = text.lower()
    params: Dict[str, Any] = {}

    if not lower:
        return {
            "route": "home",
            "label": ROUTE_LABELS["home"],
            "reply": "I didn't catch a command. You can ask to open resume tailor, job discovery, mock interviews, progress, courses, or hackathons.",
            "params": params,
        }

    if re.search(r"\b(interview history|past interview|previous interview|saved interview|interview log)\b", lower):
        route = "interviews"
    elif re.search(r"\b(interview|mock|practice|coding round|system design|behavioral)\b", lower):
        route = "interview"
        params = _extract_interview_params(lower)
    elif re.search(r"\b(vault|saved resume|tailored resume|resume history|stored resume)\b", lower):
        route = "vault"
    elif re.search(r"\b(resume|cv|tailor)\b", lower):
        route = "resume"
    elif re.search(r"\b(progress|climb|leetcode|github|codechef|hackerrank|tracker|stats|analytics)\b", lower):
        route = "progress"
    elif re.search(r"\b(hackathon|hackathons|devpost|devfolio|unstop|competition|events?)\b", lower):
        route = "hackathons"
    elif re.search(r"\b(job|jobs|career|careers|employment|vacancies)\b", lower):
        route = "jobs"
    elif re.search(r"\b(course|courses|learn|certification|udemy|coursera|freecodecamp|study|skill)\b", lower):
        route = "courses"
    elif re.search(r"\b(login|sign\s*in|sign\s*up|signup|profile|account)\b", lower):
        route = "login"
    elif re.search(r"\b(home|base\s*camp|landing|dashboard|main)\b", lower):
        route = "home"
    else:
        route = await _llm_route_fallback(text)

    label = ROUTE_LABELS.get(route, "Base Camp")
    if route == "interview" and params.get("company"):
        round_lbl = f" {params['round_type']}" if params.get("round_type") else ""
        reply = f"Opening your {params['company']}{round_lbl} mock interview."
    else:
        reply = f"Opening {label}."

    return {
        "route": route,
        "label": label,
        "reply": reply,
        "params": params,
    }


async def _llm_route_fallback(text: str) -> str:
    if not settings.GROQ_API_KEY:
        return "courses"
    prompt = (
        "Classify the user's navigation command into exactly one route key from this list: "
        "home, resume, vault, interview, interviews, progress, courses, jobs, hackathons, login.\n"
        f"Command: {text[:300]}\n"
        'Return ONLY JSON: {"route": "<key>"}'
    )
    try:
        raw = await asyncio.to_thread(run_agent, prompt=prompt, skills=[], use_code_mode=False)
        match = re.search(r"\{.*\}", raw or "", re.DOTALL)
        if match:
            parsed = json.loads(match.group(0))
            candidate = str(parsed.get("route") or "").strip().lower()
            if candidate in ROUTE_LABELS:
                return candidate
    except Exception:
        pass
    return "courses"


@router.get("/status")
async def voice_status():
    return {
        "configured": is_elevenlabs_configured(),
        "provider": "elevenlabs",
        "voice_id": settings.ELEVENLABS_VOICE_ID,
        "tts_model": settings.ELEVENLABS_MODEL_ID,
        "stt_model": settings.ELEVENLABS_STT_MODEL_ID,
    }


@router.get("/voices")
async def get_voices():
    try:
        voices = await list_voices()
    except VoiceServiceError as err:
        _raise_voice_http(err)
    return {"voices": voices, "default_voice_id": settings.ELEVENLABS_VOICE_ID}


@router.post("/tts")
async def text_to_speech(req: TTSRequest):
    try:
        if req.format.lower() == "base64":
            audio_bytes = await text_to_speech_bytes(
                text=req.text,
                voice_id=req.voice_id,
                model_id=req.model_id,
            )
            import base64

            return {
                "audio_base64": base64.b64encode(audio_bytes).decode("utf-8"),
                "content_type": "audio/mpeg",
                "voice_id": req.voice_id or settings.ELEVENLABS_VOICE_ID,
                "provider": "elevenlabs",
            }
        audio_bytes = await text_to_speech_bytes(
            text=req.text,
            voice_id=req.voice_id,
            model_id=req.model_id,
        )
    except VoiceServiceError as err:
        _raise_voice_http(err)

    return Response(content=audio_bytes, media_type="audio/mpeg")


@router.post("/stt", response_model=STTResponse)
async def speech_to_text_route(
    file: UploadFile = File(...),
    language_code: Optional[str] = Form(None),
):
    audio_bytes = await file.read()
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file is too large (max 25 MB).")
    try:
        result = await speech_to_text(
            audio_bytes=audio_bytes,
            filename=file.filename or "recording.webm",
            content_type=file.content_type or "audio/webm",
            language_code=language_code,
        )
    except VoiceServiceError as err:
        _raise_voice_http(err)

    return STTResponse(
        text=result["text"],
        language_code=result.get("language_code"),
        model_id=result["model_id"],
    )


@router.post("/navigate", response_model=VoiceNavigateResponse)
async def voice_navigate_text(req: VoiceNavigateRequest):
    resolved = await resolve_navigation(req.text)
    audio_b64 = (
        await text_to_speech_base64(resolved["reply"])
        if req.with_voice and resolved["reply"]
        else None
    )
    return VoiceNavigateResponse(
        transcript=req.text.strip(),
        route=resolved["route"],
        label=resolved["label"],
        reply=resolved["reply"],
        params=resolved["params"],
        audio_base64=audio_b64,
    )


@router.post("/navigate/audio", response_model=VoiceNavigateResponse)
async def voice_navigate_audio(
    file: UploadFile = File(...),
    with_voice: bool = Form(True),
    language_code: Optional[str] = Form(None),
):
    audio_bytes = await file.read()
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file is too large (max 25 MB).")
    try:
        stt = await speech_to_text(
            audio_bytes=audio_bytes,
            filename=file.filename or "recording.webm",
            content_type=file.content_type or "audio/webm",
            language_code=language_code,
        )
    except VoiceServiceError as err:
        _raise_voice_http(err)

    transcript = stt["text"]
    resolved = await resolve_navigation(transcript)
    audio_b64 = (
        await text_to_speech_base64(resolved["reply"])
        if with_voice and resolved["reply"]
        else None
    )
    return VoiceNavigateResponse(
        transcript=transcript,
        route=resolved["route"],
        label=resolved["label"],
        reply=resolved["reply"],
        params=resolved["params"],
        audio_base64=audio_b64,
    )
