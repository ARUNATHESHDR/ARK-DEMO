from typing import Any, Dict, List, Optional
from pydantic import BaseModel


# ---- Tracker / Progress ----
class TrackerRequest(BaseModel):
    github_username: Optional[str] = "torvalds"
    leetcode_username: Optional[str] = "neal_wu"
    codechef_username: Optional[str] = None
    hackerrank_username: Optional[str] = None


class TrackerResponse(BaseModel):
    github: Optional[Dict[str, Any]] = None
    leetcode: Optional[Dict[str, Any]] = None
    codechef: Optional[Dict[str, Any]] = None
    hackerrank: Optional[Dict[str, Any]] = None
    ai_analysis: str


# ---- Resume ----
class ResumeTailorRequest(BaseModel):
    aimed_role: str
    target_company: Optional[str] = ""
    resume_text: str
    github_username: Optional[str] = None
    leetcode_username: Optional[str] = None
    job_description: Optional[str] = ""


class SuggestionItem(BaseModel):
    id: str
    title: str
    why: str
    course: bool = False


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


# ---- Discovery ----
class DiscoveryRequest(BaseModel):
    query: str
    aimed_role: Optional[str] = None
    platform: Optional[str] = None

# ---- Job Search ----
class JobSearchRequest(BaseModel):
    keyword: str = ""
    location: str = ""
    remote_only: bool = False
    skills: List[str] = []
    preferences: List[str] = []
    limit: int = 20
