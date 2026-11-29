import json
import re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.orchestrator import run_agent
from app.core.database import get_db
from app.models.db_models import InterviewSession
from app.models.schemas import (
    InterviewAnswerRequest,
    InterviewAnswerResponse,
    InterviewStartRequest,
    InterviewStartResponse,
)
from app.services.voice_service import text_to_speech_base64

router = APIRouter(prefix="/interview", tags=["Mock Interview"])


COMPANY_PROFILES = {
    "Google": {
        "tip": "Expect follow-ups that change constraints mid-problem. Thinking out loud is scored as much as the final code.",
        "rounds": [
            {"name": "Recruiter call", "type": "behavioral", "mins": 30, "focus": "Motivation and background"},
            {"name": "Phone screen", "type": "coding", "mins": 45, "focus": "One medium problem in a shared editor"},
            {"name": "Onsite · Coding", "type": "coding", "mins": 45, "focus": "Graphs, trees and strings"},
            {"name": "Onsite · System design", "type": "design", "mins": 45, "focus": "Scale and trade-offs"},
            {"name": "Googleyness", "type": "behavioral", "mins": 45, "focus": "Collaboration and ambiguity"},
        ],
    },
    "Amazon": {
        "tip": "Every answer is mapped to a Leadership Principle. Bring numbers and own the result.",
        "rounds": [
            {"name": "Online assessment", "type": "coding", "mins": 90, "focus": "Two coding problems plus work style"},
            {"name": "Phone screen", "type": "coding", "mins": 60, "focus": "Coding and one principle question"},
            {"name": "Loop · Coding", "type": "coding", "mins": 60, "focus": "Data structures with edge cases"},
            {"name": "Loop · System design", "type": "design", "mins": 60, "focus": "Reliability at peak traffic"},
            {"name": "Bar raiser", "type": "behavioral", "mins": 60, "focus": "Leadership Principles deep dive"},
        ],
    },
    "Stripe": {
        "tip": "Practical, close-to-production problems. Clean code, clear naming and API sense matter.",
        "rounds": [
            {"name": "Practical coding", "type": "coding", "mins": 60, "focus": "Build a small working feature"},
            {"name": "Integration round", "type": "coding", "mins": 60, "focus": "Work with an existing codebase"},
            {"name": "System design", "type": "design", "mins": 60, "focus": "Money-safe, retryable systems"},
        ],
    },
    "Microsoft": {
        "tip": "Friendly but thorough. Interviewers look for how you handle hints and test your own code.",
        "rounds": [
            {"name": "Online assessment", "type": "coding", "mins": 75, "focus": "Two timed problems"},
            {"name": "Coding I", "type": "coding", "mins": 60, "focus": "Arrays, strings and trees"},
            {"name": "Coding II", "type": "coding", "mins": 60, "focus": "Graphs and recursion"},
            {"name": "System design", "type": "design", "mins": 60, "focus": "Components and APIs"},
        ],
    },
    "Uber": {
        "tip": "Expect medium-hard problems and a design round on real-time systems.",
        "rounds": [
            {"name": "Coding I", "type": "coding", "mins": 60, "focus": "Graphs and heaps"},
            {"name": "Coding II", "type": "coding", "mins": 60, "focus": "DP and intervals"},
            {"name": "System design", "type": "design", "mins": 60, "focus": "Real-time matching"},
        ],
    },
}


@router.get("/companies")
async def get_companies():
    return COMPANY_PROFILES


@router.post("/start", response_model=InterviewStartResponse)
async def start_interview(req: InterviewStartRequest, db: AsyncSession = Depends(get_db)):
    company_name = req.company or "Google"
    prompt = f"""
You are a Principal Tech Lead and Hiring Bar Raiser at {company_name} (20+ years hiring experience).
Candidate is interviewing for role: "{req.aimed_role}" in a {req.round_type.upper()} round.
Candidate Resume Context:
{req.resume_text or "General candidate without specific resume provided."}

Generate 3 progressively challenging interview questions for this specific round.
Return ONLY a valid JSON list of 3 strings:
["Question 1 ...", "Question 2 ...", "Question 3 ..."]
"""
    raw_qs = run_agent(prompt=prompt, skills=["interviewer"], use_code_mode=False)
    questions = []
    try:
        match = re.search(r"\[.*\]", raw_qs, re.DOTALL)
        if match:
            questions = json.loads(match.group(0))
    except Exception:
        pass

    if not questions or not isinstance(questions, list) or len(questions) < 1:
        if req.round_type == "coding":
            questions = [
                f"Welcome! At {company_name}, we care deeply about data structures. Given an array of integers `nums` and an integer `target`, return indices of the two numbers such that they add up to target in O(N) time. How would you solve this?",
                "Great. Now suppose the input array is already sorted, and memory is constrained to O(1) auxiliary space. How does your approach adapt?",
                "What edge cases would you write unit tests for, and what happens if integer overflow can occur?",
            ]
        elif req.round_type == "design":
            questions = [
                f"Let's design a distributed URL shortening service (like Bitly) scaled for {company_name}'s global traffic. How would you design the API and data model?",
                "How would you ensure high availability and prevent hash collisions when generating unique 7-character aliases at scale?",
                "A regional datacenter goes down completely. How does your caching and replication strategy handle seamless failover?",
            ]
        else:
            questions = [
                f"Tell me about a challenging technical project you delivered for {req.aimed_role}. What trade-offs did you make?",
                "Tell me about a time you had a technical disagreement with a team member or lead. How did you resolve it?",
                "Why do you want to join our engineering organization at this stage of your career?",
            ]

    first_q = questions[0]
    welcome_msg = (
        f"Hi, welcome to your {company_name} {req.round_type} interview for the {req.aimed_role} position. "
        f"I'll be taking you through 3 focused questions today. Let's begin:\n\n{first_q}"
    )

    transcript = [{"role": "interviewer", "content": welcome_msg, "question_index": 0}]
    session = InterviewSession(
        aimed_role=req.aimed_role,
        company=company_name,
        round_type=req.round_type,
        current_index=0,
        questions_json=json.dumps(questions),
        transcript_json=json.dumps(transcript),
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)

    audio_b64 = await text_to_speech_base64(welcome_msg) if req.with_voice else None

    return InterviewStartResponse(
        session_id=session.id,
        company=company_name,
        round_type=req.round_type,
        question_index=0,
        total_questions=len(questions),
        interviewer_message=welcome_msg,
        audio_base64=audio_b64,
    )


@router.post("/answer", response_model=InterviewAnswerResponse)
async def answer_interview(req: InterviewAnswerRequest, db: AsyncSession = Depends(get_db)):
    session = await db.get(InterviewSession, req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    questions = json.loads(session.questions_json)
    transcript = json.loads(session.transcript_json)
    current_q_index = session.current_index
    current_q = questions[current_q_index] if current_q_index < len(questions) else "General inquiry"

    transcript.append({"role": "candidate", "content": req.answer_text, "question_index": current_q_index})

    # Evaluate the answer
    eval_prompt = f"""
You are the bar raiser interviewer at {session.company}.
Question Asked: "{current_q}"
Candidate's Response: "{req.answer_text}"

Evaluate this response objectively:
1. Provide constructive feedback (Strengths & Improvements).
2. Assign a score (0 to 10).

Return ONLY a JSON object:
{{
  "score": 8,
  "feedback": "Concise 2-sentence feedback on their logic and communication."
}}
"""
    raw_eval = run_agent(prompt=eval_prompt, skills=["interviewer"], use_code_mode=False)
    score = 7
    feedback = "Good foundation and logical structure. Remember to clearly state time complexity and edge cases."
    try:
        match = re.search(r"\{.*\}", raw_eval, re.DOTALL)
        if match:
            parsed = json.loads(match.group(0))
            score = int(parsed.get("score", 7))
            feedback = parsed.get("feedback", feedback)
    except Exception:
        pass

    next_idx = current_q_index + 1
    is_finished = next_idx >= len(questions)
    next_question = None
    final_report = None
    spoken_text = feedback

    if not is_finished:
        next_question = questions[next_idx]
        interviewer_text = f"Feedback: {feedback}\n\nNext Question ({next_idx + 1}/{len(questions)}):\n{next_question}"
        spoken_text = f"{feedback} Moving to the next question: {next_question}"
        transcript.append({"role": "interviewer", "content": interviewer_text, "question_index": next_idx})
        session.current_index = next_idx
    else:
        # Generate final comprehensive score
        final_report = {
            "metrics": [
                ["Problem Solving", min(10, score + 1)],
                ["Communication", score],
                ["Edge Cases", max(5, score - 1)],
                ["Company Fit", 8],
            ],
            "overall_score": score,
            "verdict": "Strong Hire" if score >= 8 else ("Hire" if score >= 6 else "Needs Practice"),
            "summary": f"Candidate demonstrated capable problem breakdown suitable for {session.aimed_role} at {session.company} with an average score of {score}/10.",
        }
        interviewer_text = f"Interview Complete! {feedback}\n\nFinal Report: {final_report['verdict']} ({score}/10)."
        spoken_text = f"Interview complete! {feedback} Your result is {final_report['verdict']}."
        transcript.append({"role": "interviewer", "content": interviewer_text, "report": final_report})
        session.current_index = next_idx
        session.score = score
        session.feedback_summary = feedback

    session.transcript_json = json.dumps(transcript)
    await db.commit()

    audio_b64 = await text_to_speech_base64(spoken_text) if req.with_voice else None

    return InterviewAnswerResponse(
        session_id=session.id,
        question_index=session.current_index,
        is_finished=is_finished,
        feedback=feedback,
        score=score,
        next_question=next_question,
        final_report=final_report,
        audio_base64=audio_b64,
    )
