#!/usr/bin/env python3
"""wHACKiest Intelligent Commit Classifier (prepare-commit-msg hook).

Analyzes staged git changes, classifies them into the wHACKiest commit
convention, generates a <prefix>: <description> message, and lets the
developer review, edit, or re-categorize before committing.
"""

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

CATEGORIES = {
    "whack": "New features",
    "unbreak": "Bug fixes",
    "polish": "UI/UX improvements",
    "brainwave": "AI/ML implementations",
    "experiment": "Experiments and prototypes",
    "blueprint": "Architecture and refactoring",
    "scribble": "Documentation",
    "tune": "Performance improvements",
    "checkpoint": "Testing and validation",
}


def run_git(args):
    return subprocess.check_output(
        ["git"] + args, stderr=subprocess.DEVNULL
    ).decode("utf-8", errors="replace")


def heuristic_classify(files, diff_text):
    """Deterministic fallback classifier when no LLM API key is available."""
    lower_files = [f.lower() for f in files]
    lower_diff = diff_text.lower()
    scores = {k: 0 for k in CATEGORIES}

    for f in lower_files:
        if f.endswith((".md", ".txt", ".rst")) or "readme" in f or "docs/" in f:
            scores["scribble"] += 3
        if "test" in f or "spec" in f or "__tests__" in f:
            scores["checkpoint"] += 3
        if f.endswith((".css", ".scss", ".html", ".svg")) or "frontend/src/components" in f or "frontend/src/pages" in f:
            scores["polish"] += 2
        if any(k in f for k in ("model", "llm", "ai", "ml", "agent", "embedding", "prompt", "voice")):
            scores["brainwave"] += 2
        if "experiment" in f or "proto" in f or "scratch" in f:
            scores["experiment"] += 3
        if "config" in f or "architecture" in f or "workflow" in f or ".github/" in f:
            scores["blueprint"] += 2

    if any(k in lower_diff for k in ("fix", "bug", "error", "crash", "timeout", "resolve", "patch", "issue")):
        scores["unbreak"] += 3
    if any(k in lower_diff for k in ("cache", "memo", "debounce", "throttle", "async", "parallel", "index", "perf")):
        scores["tune"] += 2
    if any(k in lower_diff for k in ("refactor", "rename", "extract", "cleanup", "restructure")):
        scores["blueprint"] += 2
    if any(k in lower_diff for k in ("def ", "function ", "export ", "class ", "app.")):
        scores["whack"] += 1

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    primary = ranked[0][0] if ranked[0][1] > 0 else "whack"
    secondary = [k for k, v in ranked[1:3] if v > 0 and v >= ranked[0][1] - 1]

    if len(files) == 1:
        target = os.path.basename(files[0])
        desc = f"update {target}"
    elif files:
        top_dir = files[0].split("/")[0] if "/" in files[0] else files[0]
        desc = f"update {len(files)} files in {top_dir}"
    else:
        desc = "update repository"

    return primary, desc, secondary


def llm_classify(stat_text, diff_text):
    """Classify staged changes using Gemini API if GEMINI_API_KEY is set."""
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        return None

    categories_str = "\n".join(f"- {k}: {v}" for k, v in CATEGORIES.items())
    prompt = f"""Analyze the following staged git diff and classify it using the wHACKiest commit convention.

Categories:
{categories_str}

Staged files summary:
{stat_text[:2000]}

Staged diff (truncated):
{diff_text[:6000]}

Respond ONLY with valid JSON (no markdown fences):
{{
  "prefix": "<one of the 9 prefixes>",
  "description": "<concise imperative description, max 60 chars, no trailing period>",
  "secondary": ["<optional other matching prefixes if ambiguous>"]
}}"""

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={api_key}"
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2},
    }).encode("utf-8")

    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
        parsed = json.loads(text)
        prefix = parsed.get("prefix", "").lower().strip()
        desc = parsed.get("description", "").strip().rstrip(".")
        secondary = [s for s in parsed.get("secondary", []) if s in CATEGORIES and s != prefix]
        if prefix in CATEGORIES and desc:
            return prefix, desc, secondary
    except (urllib.error.URLError, KeyError, IndexError, json.JSONDecodeError, TimeoutError):
        return None
    return None


def main():
    if len(sys.argv) < 2:
        sys.exit(0)

    commit_msg_file = sys.argv[1]
    commit_source = sys.argv[2] if len(sys.argv) > 2 else ""

    # Skip if user already provided -m, merge, squash, or amend
    if commit_source in ("message", "merge", "squash", "commit"):
        sys.exit(0)

    try:
        files_raw = run_git(["diff", "--cached", "--name-only"]).strip()
        if not files_raw:
            sys.exit(0)
        files = files_raw.splitlines()
        stat_text = run_git(["diff", "--cached", "--stat"])
        diff_text = run_git(["diff", "--cached"])
    except subprocess.CalledProcessError:
        sys.exit(0)

    result = llm_classify(stat_text, diff_text)
    source_label = "Gemini AI" if result else "Heuristic"
    if not result:
        result = heuristic_classify(files, diff_text)

    prefix, desc, secondary = result
    suggested = f"{prefix}: {desc}"

    # Interactive review via /dev/tty if available
    if os.path.exists("/dev/tty") and os.environ.get("WHACKIEST_NONINTERACTIVE") != "1":
        try:
            with open("/dev/tty", "r") as tty_in, open("/dev/tty", "w") as tty_out:
                tty_out.write(f"\n[wHACKiest Commit Classifier ({source_label})]\n")
                tty_out.write(f"Suggested: {suggested}\n")
                if secondary:
                    tty_out.write(f"Also touches: {', '.join(secondary)}\n")
                tty_out.write("Press [Enter] to accept, [e] to edit, [c] to change prefix, or [s] to skip: ")
                tty_out.flush()
                choice = tty_in.readline().strip().lower()

                if choice == "s":
                    sys.exit(0)
                elif choice == "e":
                    tty_out.write("Enter commit message: ")
                    tty_out.flush()
                    custom = tty_in.readline().strip()
                    if custom:
                        suggested = custom
                elif choice == "c":
                    tty_out.write(f"Prefixes ({', '.join(CATEGORIES.keys())}): ")
                    tty_out.flush()
                    new_prefix = tty_in.readline().strip().lower()
                    if new_prefix in CATEGORIES:
                        suggested = f"{new_prefix}: {desc}"
        except OSError:
            pass

    with open(commit_msg_file, "r", encoding="utf-8") as f:
        existing = f.read()

    with open(commit_msg_file, "w", encoding="utf-8") as f:
        f.write(f"{suggested}\n{existing}")


if __name__ == "__main__":
    main()
