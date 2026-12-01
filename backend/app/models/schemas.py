from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, Field, field_validator


# ---- Tracker / Progress ----
CodingPlatform = Literal["github", "leetcode", "hackerrank", "codechef"]


class TrackerRequest(BaseModel):
    github_username: Optional[str] = None
    leetcode_username: Optional[str] = None
    codechef_username: Optional[str] = None
    hackerrank_username: Optional[str] = None


class TrackerResponse(BaseModel):
    github: Optional[Dict[str, Any]] = None
    leetcode: Optional[Dict[str, Any]] = None
    codechef: Optional[Dict[str, Any]] = None
    hackerrank: Optional[Dict[str, Any]] = None
    ai_analysis: str


class CodingProfileSnapshotResponse(BaseModel):
    platform: CodingPlatform
    username: str
    stats: Dict[str, Any]
    fetched_at: datetime


# ---- Resume ----
class ResumeTailorRequest(BaseModel):
    aimed_role: str
    target_company: Optional[str] = ""
    resume_text: str
    github_username: Optional[str] = None
    leetcode_username: Optional[str] = None
    job_description: Optional[str] = ""
    use_code_mode: Optional[bool] = None


class SuggestionItem(BaseModel):
    id: str
    title: str
    why: str
    course: bool = False


class RoadmapSource(BaseModel):
    title: str
    url: str
    snippet: str = ""


class ResumeTailorResponse(BaseModel):
    id: int
    aimed_role: str
    summary_original: str
    summary_tailored: str
    matched_skills: List[str]
    added_skills: List[str]
    skill_gaps: List[str]
    bullet_improvements: List[Dict[str, str]]
    suggestions: List[SuggestionItem]
    full_tailored_text: str
    roadmap_sources: List[RoadmapSource] = Field(default_factory=list)


class SaveTailoredResumeRequest(BaseModel):
    aimed_role: str
    target_company: Optional[str] = ""
    tailored_text: str
    applied_edits: Optional[str] = ""


# ---- Interview ----
class InterviewStartRequest(BaseModel):
    aimed_role: str
    company: Optional[str] = "Google"
    round_type: str = "coding"  # coding, design, behavioral
    resume_text: Optional[str] = None
    with_voice: bool = False


class InterviewStartResponse(BaseModel):
    session_id: int
    company: str
    round_type: str
    question_index: int
    total_questions: int
    interviewer_message: str
    audio_base64: Optional[str] = None
    degraded: bool = False
    notice: Optional[str] = None


class InterviewAnswerRequest(BaseModel):
    session_id: int
    answer_text: str
    with_voice: bool = False


class InterviewAnswerResponse(BaseModel):
    session_id: int
    question_index: int
    is_finished: bool
    feedback: str
    score: int
    next_question: Optional[str] = None
    final_report: Optional[Dict[str, Any]] = None
    audio_base64: Optional[str] = None
    degraded: bool = False
    notice: Optional[str] = None


# ---- Discovery ----
class DiscoveryRequest(BaseModel):
    query: str
    aimed_role: Optional[str] = None
    platform: Optional[str] = None
    location: Optional[str] = Field(default=None, max_length=120)

# ---- Job Search ----
class JobSearchRequest(BaseModel):
    keyword: str = ""
    query: Optional[str] = None
    aimed_role: Optional[str] = None
    location: str = ""
    remote_only: bool = False
    skills: List[str] = Field(default_factory=list)
    preferences: List[str] = Field(default_factory=list)
    limit: int = 20


class VaultJobSearchRequest(BaseModel):
    resume_id: int
    location: str = ""
    remote_only: bool = False
    limit: int = 20


# ---- Job Application Tracker ----
ApplicationStatus = Literal[
    "Saved",
    "Applied",
    "Interview",
    "Assessment",
    "Offer",
    "Rejected",
    "Withdrawn",
]


class JobApplicationCreate(BaseModel):
    job_title: str
    company: str = ""
    job_url: str
    source: str = ""
    location: str = ""
    description: str = ""
    status: ApplicationStatus = "Saved"
    date_applied: Optional[str] = None
    notes: str = ""

    @field_validator("job_title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("job_title cannot be empty")
        return cleaned

    @field_validator("date_applied")
    @classmethod
    def validate_date_applied(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        date.fromisoformat(v.strip())
        return v.strip()


class JobApplicationUpdate(BaseModel):
    status: Optional[ApplicationStatus] = None
    date_applied: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("date_applied")
    @classmethod
    def validate_date_applied(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return ""
        date.fromisoformat(cleaned)
        return cleaned


# ---- Voice (ElevenLabs TTS / STT / Navigation) ----
class TTSRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None
    model_id: Optional[str] = None
    format: str = "mp3"


class STTResponse(BaseModel):
    text: str
    language_code: Optional[str] = None
    model_id: str
    provider: str = "elevenlabs"


class VoiceNavigateRequest(BaseModel):
    text: str
    with_voice: bool = True


class VoiceNavigateResponse(BaseModel):
    transcript: str
    route: str
    label: str
    reply: str
    params: Dict[str, Any] = {}
    audio_base64: Optional[str] = None
    provider: str = "elevenlabs"
