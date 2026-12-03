import httpx

from app.core.config import settings


def get_github_stats(username: str) -> dict:
    if not username:
        return {"error": "No GitHub username provided"}
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "ARK-Tracker/1.0"}
    if settings.GITHUB_TOKEN and settings.GITHUB_TOKEN != "your_github_pat_optional":
        headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"
    try:
        with httpx.Client(timeout=10) as client:
            user_resp = client.get(f"https://api.github.com/users/{username}", headers=headers)
            if user_resp.status_code != 200:
                return {"username": username, "error": f"GitHub user not found ({user_resp.status_code})"}
            user = user_resp.json()
            repos_resp = client.get(
                f"https://api.github.com/users/{username}/repos?sort=updated&per_page=6",
                headers=headers,
            )
            repos = repos_resp.json() if repos_resp.status_code == 200 else []
            return {
                "username": user.get("login"),
                "name": user.get("name") or user.get("login"),
                "bio": user.get("bio") or "",
                "public_repos": user.get("public_repos", 0),
                "followers": user.get("followers", 0),
                "following": user.get("following", 0),
                "top_repos": [
                    {
                        "name": repo.get("name"),
                        "language": repo.get("language") or "Other",
                        "stars": repo.get("stargazers_count", 0),
                        "description": repo.get("description") or "",
                    }
                    for repo in repos
                    if isinstance(repo, dict)
                ],
            }
    except Exception as exc:
        return {"username": username, "error": str(exc)}
