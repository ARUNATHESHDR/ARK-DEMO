import httpx


def get_hackerrank_stats(username: str) -> dict:
    if not username:
        return {"error": "No HackerRank username provided"}
    url = f"https://www.hackerrank.com/rest/contests/master/hackers/{username}/profile"
    badges_url = f"https://www.hackerrank.com/rest/hackers/{username}/badges"
    try:
        with httpx.Client(timeout=10) as client:
            response = client.get(url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            if response.status_code != 200:
                return {"username": username, "error": f"HackerRank profile unavailable ({response.status_code})"}
            model = response.json().get("model", {})
            badges_response = client.get(badges_url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            badges_data = (
                badges_response.json().get("models", [])
                if badges_response.status_code == 200
                else []
            )
            badges = [
                {"badge": badge.get("badge_name"), "stars": badge.get("stars", 0)}
                for badge in badges_data
            ]
            return {
                "username": model.get("username", username),
                "name": model.get("name") or username,
                "country": model.get("country") or "",
                "followers_count": model.get("followers_count", 0),
                "badges": badges,
                "badge_count": len(badges),
            }
    except Exception as exc:
        return {"username": username, "error": str(exc)}
