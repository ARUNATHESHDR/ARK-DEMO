import urllib.parse

import httpx
from bs4 import BeautifulSoup

from app.core.config import settings


def web_search(query: str, max_results: int = 6) -> list[dict]:
    if settings.TAVILY_API_KEY and settings.TAVILY_API_KEY != "your_tavily_api_key_here":
        try:
            with httpx.Client(timeout=15) as client:
                response = client.post(
                    "https://api.tavily.com/search",
                    json={
                        "api_key": settings.TAVILY_API_KEY,
                        "query": query,
                        "max_results": max_results,
                    },
                )
                if response.status_code == 200:
                    results = response.json().get("results", [])
                    return [
                        {
                            "title": result.get("title"),
                            "url": result.get("url"),
                            "snippet": (result.get("content") or "")[:300],
                        }
                        for result in results
                    ]
        except Exception:
            pass

    try:
        url = "https://html.duckduckgo.com/html/"
        headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}
        with httpx.Client(timeout=12, follow_redirects=True) as client:
            response = client.post(url, data={"q": query}, headers=headers)
            if response.status_code != 200:
                return [{"error": f"Search fallback failed ({response.status_code})"}]
            soup = BeautifulSoup(response.text, "html.parser")
            results = []
            for result in soup.select(".result")[:max_results]:
                title_element = result.select_one(".result__title a")
                snippet_element = result.select_one(".result__snippet")
                if not title_element:
                    continue
                raw_url = title_element.get("href", "")
                parsed_url = raw_url
                if "uddg=" in raw_url:
                    parsed_query = urllib.parse.parse_qs(urllib.parse.urlparse(raw_url).query)
                    parsed_url = parsed_query.get("uddg", [raw_url])[0]
                results.append({
                    "title": title_element.get_text(strip=True),
                    "url": parsed_url,
                    "snippet": snippet_element.get_text(strip=True) if snippet_element else "",
                })
            return results or [{"title": "No results found", "url": "", "snippet": f"No matches for {query}"}]
    except Exception as exc:
        return [{"error": f"Search error: {str(exc)}"}]
