import json
from datetime import datetime, timezone
from sqlalchemy import DateTime, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TailoredResume(Base):
    __tablename__ = "tailored_resumes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    aimed_role: Mapped[str] = mapped_column(String(200), index=True)
    target_company: Mapped[str] = mapped_column(String(200), default="")
    original_resume: Mapped[str] = mapped_column(Text)
    tailored_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class JobApplication(Base):
    __tablename__ = "job_applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    job_title: Mapped[str] = mapped_column(String(250), index=True)
    company: Mapped[str] = mapped_column(String(200), default="")
    job_url: Mapped[str] = mapped_column(String(1000), index=True)
    normalized_url: Mapped[str] = mapped_column(String(1000), unique=True, index=True)
    source: Mapped[str] = mapped_column(String(100), default="")
    location: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(50), default="Saved", index=True)
    date_saved: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    date_applied: Mapped[str | None] = mapped_column(String(30), nullable=True, default=None)
    notes: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class InterviewSession(Base):
    __tablename__ = "interview_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    aimed_role: Mapped[str] = mapped_column(String(200), index=True)
    company: Mapped[str] = mapped_column(String(100), default="Google")
    round_type: Mapped[str] = mapped_column(String(50), default="coding")
    current_index: Mapped[int] = mapped_column(Integer, default=0)
    questions_json: Mapped[str] = mapped_column(Text, default="[]")
    transcript_json: Mapped[str] = mapped_column(Text, default="[]")
    feedback_summary: Mapped[str] = mapped_column(Text, default="")
    score: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class CodingProfileSnapshot(Base):
    __tablename__ = "coding_profile_snapshots"
    __table_args__ = (
        UniqueConstraint("platform", "username", name="uq_coding_profile_platform_username"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), index=True)
    username: Mapped[str] = mapped_column(String(200), index=True)
    stats_json: Mapped[str] = mapped_column(Text)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
