import re

import httpx
from bs4 import BeautifulSoup


def get_codechef_stats(username: str) -> dict:
    if not username:
        return {"error": "No CodeChef username provided"}
    url = f"https://www.codechef.com/users/{username}"
    try:
        with httpx.Client(timeout=12, follow_redirects=True) as client:
            response = client.get(url, headers={"User-Agent": "Mozilla/5.0 ARK-Tracker/1.0"})
            if response.status_code != 200:
                return {"username": username, "error": f"CodeChef user {username} not found"}
            soup = BeautifulSoup(response.text, "html.parser")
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
    except Exception as exc:
        return {"username": username, "error": str(exc)}
