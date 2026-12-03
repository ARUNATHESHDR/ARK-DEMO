import httpx


def get_leetcode_stats(username: str) -> dict:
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
            response = client.post(
                "https://leetcode.com/graphql",
                json={"query": query, "variables": {"username": username}},
                headers={"Content-Type": "application/json", "User-Agent": "ARK-Tracker/1.0"},
            )
            if response.status_code != 200:
                return {"username": username, "error": f"LeetCode request failed ({response.status_code})"}
            data = response.json().get("data", {}).get("matchedUser")
            if not data:
                return {"username": username, "error": f"LeetCode user {username} not found"}
            stats = data["submitStats"]["acSubmissionNum"]
            breakdown = {item["difficulty"]: item["count"] for item in stats}
            return {
                "username": data["username"],
                "total_solved": breakdown.get("All", 0),
                "easy": breakdown.get("Easy", 0),
                "medium": breakdown.get("Medium", 0),
                "hard": breakdown.get("Hard", 0),
                "raw": stats,
            }
    except Exception as exc:
        return {"username": username, "error": str(exc)}
