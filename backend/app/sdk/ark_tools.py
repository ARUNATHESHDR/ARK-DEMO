import re
import urllib.parse
from bs4 import BeautifulSoup
import httpx

from app.core.config import settings


def get_github_stats(username: str) -> dict:
    """Fetch public GitHub profile and top repositories."""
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
            u = user_resp.json()
            repos_resp = client.get(
                f"https://api.github.com/users/{username}/repos?sort=updated&per_page=6",
                headers=headers,
            )
            repos = repos_resp.json() if repos_resp.status_code == 200 else []
            return {
                "username": u.get("login"),
                "name": u.get("name") or u.get("login"),
                "bio": u.get("bio") or "",
                "public_repos": u.get("public_repos", 0),
                "followers": u.get("followers", 0),
                "following": u.get("following", 0),
                "top_repos": [
                    {
                        "name": r.get("name"),
                        "language": r.get("language") or "Other",
                        "stars": r.get("stargazers_count", 0),
                        "description": r.get("description") or "",
                    }
                    for r in repos
                    if isinstance(r, dict)
                ],
            }
    except Exception as e:
        return {"username": username, "error": str(e)}


def get_leetcode_stats(username: str) -> dict:
    """Fetch LeetCode solved problem counts via public GraphQL endpoint."""
    if not username:
        return {"error": "No LeetCode username provided"}
    query = """
    query getUserProfile($username: String!) {
      matchedUser(username: $username) {
        username
        submitStats: submitStatsGlobal {
          acSubmissionNum { difficulty count }
        }
      }
    }
    """
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.post(
                "https://leetcode.com/graphql",
                json={"query": query, "variables": {"username": username}},
                headers={"Content-Type": "application/json", "User-Agent": "ARK-Tracker/1.0"},
            )
            if resp.status_code != 200:
                return {"username": username, "error": f"LeetCode request failed ({resp.status_code})"}
            data = resp.json().get("data", {}).get("matchedUser")
            if not data:
                return {"username": username, "error": f"LeetCode user {username} not found"}
            
            stats = data["submitStats"]["acSubmissionNum"]
            # Breakdown: All, Easy, Medium, Hard
            breakdown = {item["difficulty"]: item["count"] for item in stats}
            return {
                "username": data["username"],
                "total_solved": breakdown.get("All", 0),
                "easy": breakdown.get("Easy", 0),
                "medium": breakdown.get("Medium", 0),
                "hard": breakdown.get("Hard", 0),
                "raw": stats,
            }
    except Exception as e:
        return {"username": username, "error": str(e)}


def get_hackerrank_stats(username: str) -> dict:
    """Fetch HackerRank public profile summary."""
    if not username:
        return {"error": "No HackerRank username provided"}
    url = f"https://www.hackerrank.com/rest/contests/master/hackers/{username}/profile"
    badges_url = f"https://www.hackerrank.com/rest/hackers/{username}/badges"
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.get(url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            if resp.status_code != 200:
                return {"username": username, "error": f"HackerRank profile unavailable ({resp.status_code})"}
            model = resp.json().get("model", {})
            
            badges_resp = client.get(badges_url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            badges_data = badges_resp.json().get("models", []) if badges_resp.status_code == 200 else []
            badges = [
                {"badge": b.get("badge_name"), "stars": b.get("stars", 0)}
                for b in badges_data
            ]
            return {
                "username": model.get("username", username),
                "name": model.get("name") or username,
                "country": model.get("country") or "",
                "followers_count": model.get("followers_count", 0),
                "badges": badges,
                "badge_count": len(badges),
            }
    except Exception as e:
        return {"username": username, "error": str(e)}


def get_codechef_stats(username: str) -> dict:
    """Fetch CodeChef rating and solved problems by scraping the public profile."""
    if not username:
        return {"error": "No CodeChef username provided"}
    url = f"https://www.codechef.com/users/{username}"
    try:
        with httpx.Client(timeout=12, follow_redirects=True) as client:
            resp = client.get(url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            if resp.status_code != 200:
                return {"username": username, "error": f"CodeChef user {username} not found"}
            soup = BeautifulSoup(resp.text, "html.parser")
            rating_div = soup.find("div", class_="rating-number")
            rating = rating_div.text.strip() if rating_div else "Unrated"
            stars_span = soup.find("span", class_="rating")
            stars = stars_span.text.strip() if stars_span else ""
            problems_header = soup.find(string=re.compile(r"Total Problems Solved", re.I))
            solved_count = "N/A"
            if problems_header and problems_header.parent:
                solved_count = problems_header.parent.text.strip()
            return {
                "username": username,
                "profile_url": url,
                "rating": rating,
                "stars": stars,
                "solved_info": solved_count,
            }
    except Exception as e:
        return {"username": username, "error": str(e)}


def web_search(query: str, max_results: int = 6) -> list[dict]:
    """Search the web using Tavily API if configured, otherwise using DuckDuckGo HTML scraping."""
    # 1. Try Tavily if key present
    if settings.TAVILY_API_KEY and settings.TAVILY_API_KEY != "your_tavily_api_key_here":
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.post(
                    "https://api.tavily.com/search",
                    json={
                        "api_key": settings.TAVILY_API_KEY,
                        "query": query,
                        "max_results": max_results,
                    },
                )
                if resp.status_code == 200:
                    results = resp.json().get("results", [])
                    return [
                        {"title": r.get("title"), "url": r.get("url"), "snippet": (r.get("content") or "")[:300]}
                        for r in results
                    ]
        except Exception:
            pass

    # 2. Universal DuckDuckGo HTML fallback (zero external API keys needed)
    try:
        url = "https://html.duckduckgo.com/html/"
        data = {"q": query}
        headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}
        with httpx.Client(timeout=12, follow_redirects=True) as client:
            resp = client.post(url, data=data, headers=headers)
            if resp.status_code != 200:
                return [{"error": f"Search fallback failed ({resp.status_code})"}]
            soup = BeautifulSoup(resp.text, "html.parser")
            results = []
            for r in soup.select(".result")[:max_results]:
                title_el = r.select_one(".result__title a")
                snippet_el = r.select_one(".result__snippet")
                if not title_el:
                    continue
                raw_url = title_el.get("href", "")
                parsed_url = raw_url
                if "uddg=" in raw_url:
                    parsed_qs = urllib.parse.parse_qs(urllib.parse.urlparse(raw_url).query)
                    parsed_url = parsed_qs.get("uddg", [raw_url])[0]
                results.append({
                    "title": title_el.get_text(strip=True),
                    "url": parsed_url,
                    "snippet": snippet_el.get_text(strip=True) if snippet_el else "",
                })
            return results or [{"title": "No results found", "url": "", "snippet": f"No matches for {query}"}]
    except Exception as e:
        return [{"error": f"Search error: {str(e)}"}]
