#!/usr/bin/env python3
"""wHACKiest Personalized README Generator.

Analyzes repository structure, key manifests, and existing documentation to
generate or update a tailored README.md without generic boilerplate.
"""

import json
import os
import re
import urllib.error
import urllib.request

IGNORE_DIRS = {
    ".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", ".next"
}


def collect_repo_context(root="."):
    tree = []
    manifests = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in sorted(dirnames) if d not in IGNORE_DIRS]
        rel_dir = os.path.relpath(dirpath, root)
        if rel_dir.count(os.sep) > 2:
            continue
        for fname in sorted(filenames):
            rel_path = os.path.normpath(os.path.join(rel_dir, fname))
            tree.append(rel_path)
            if fname in ("package.json", "requirements.txt", "ARCHITECTURE.md", "README.md"):
                try:
                    with open(os.path.join(dirpath, fname), "r", encoding="utf-8", errors="replace") as f:
                        manifests[rel_path] = f.read()[:3000]
                except OSError:
                    pass
    return tree[:120], manifests


def generate_with_gemini(tree, manifests, existing_readme):
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        return None

    context_parts = [f"Repository files:\n" + "\n".join(tree)]
    for path, content in manifests.items():
        if path != "README.md":
            context_parts.append(f"\n--- {path} ---\n{content}")

    prompt = f"""You are generating a personalized README section for this repository.
Analyze the repository structure, tech stack, and purpose.
Adapt the documentation to fit this specific project type (e.g., AI/ML, Web App, Developer Tool, Multi-service Platform).
Preserve accurate existing details and setup commands.
Avoid generic filler. Output ONLY raw Markdown (no outer code fences).

Current README.md:
{existing_readme[:4000]}

{chr(10).join(context_parts)[:8000]}"""

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={api_key}"
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.3},
    }).encode("utf-8")

    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        text = re.sub(r"^```(?:markdown|md)?\s*|\s*```$", "", text)
        return text + "\n" if text else None
    except (urllib.error.URLError, KeyError, IndexError, json.JSONDecodeError, TimeoutError):
        return None


def main():
    root = os.getcwd()
    readme_path = os.path.join(root, "README.md")
    existing = ""
    if os.path.exists(readme_path):
        with open(readme_path, "r", encoding="utf-8", errors="replace") as f:
            existing = f.read()

    tree, manifests = collect_repo_context(root)
    updated = generate_with_gemini(tree, manifests, existing)

    if not updated:
        print("GEMINI_API_KEY not set or request failed; keeping existing README.md.")
        return

    if updated == existing:
        print("README.md is already up to date.")
        return

    start_marker = "<!-- WHACKIEST:START -->"
    end_marker = "<!-- WHACKIEST:END -->"
    if start_marker in existing and end_marker in existing:
        pattern = re.compile(
            re.escape(start_marker) + r".*?" + re.escape(end_marker),
            flags=re.DOTALL,
        )
        final_readme = pattern.sub(
            f"{start_marker}\n{updated.strip()}\n{end_marker}", existing, count=1
        )
    else:
        final_readme = updated

    with open(readme_path, "w", encoding="utf-8") as f:
        f.write(final_readme)
    print("Updated README.md with personalized documentation.")


if __name__ == "__main__":
    main()
