"""
ARK Competitive & Coding Profiles MCP Server
Exposes tools for querying LeetCode, GitHub, HackerRank, and CodeChef statistics.
Compliant with Model Context Protocol (MCP) 2.x standard.
"""
from mcp.server.mcpserver import MCPServer
from app.services.codechef import get_codechef_stats
from app.services.github import get_github_stats
from app.services.hackerrank import get_hackerrank_stats
from app.services.leetcode import get_leetcode_stats

mcp = MCPServer("ARK Coding Profiles MCP Server")


@mcp.tool()
def fetch_leetcode_progress(username: str) -> dict:
    """Fetch live solved problem counts across Easy, Medium, and Hard from LeetCode."""
    return get_leetcode_stats(username)


@mcp.tool()
def fetch_github_profile(username: str) -> dict:
    """Fetch public repositories, follower count, and top repos with star counts from GitHub."""
    return get_github_stats(username)


@mcp.tool()
def fetch_hackerrank_badges(username: str) -> dict:
    """Fetch HackerRank public profile and earned skill badges."""
    return get_hackerrank_stats(username)


@mcp.tool()
def fetch_codechef_rating(username: str) -> dict:
    """Fetch live contest rating and star ranking from CodeChef."""
    return get_codechef_stats(username)


if __name__ == "__main__":
    mcp.run()
