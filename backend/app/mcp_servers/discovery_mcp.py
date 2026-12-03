"""
ARK Opportunity & Discovery MCP Server
Exposes tools for searching upcoming hackathons and professional courses/certifications.
Compliant with Model Context Protocol (MCP) 2.x standard.
"""
from mcp.server.mcpserver import MCPServer
from app.services.web_search import web_search

mcp = MCPServer("ARK Discovery MCP Server")


@mcp.tool()
def search_upcoming_hackathons(query: str = "technology AI Web3") -> list:
    """Search for upcoming hackathons across Devpost, Devfolio, and Unstop."""
    q = f"upcoming hackathons 2026 {query} Devpost Devfolio Unstop"
    return web_search(q, max_results=6)


@mcp.tool()
def search_skill_courses(role_or_skill: str) -> list:
    """Search for top courses, roadmaps and certifications across Coursera, Udemy, and freeCodeCamp."""
    q = f"best courses and certifications {role_or_skill} Coursera Udemy freeCodeCamp"
    return web_search(q, max_results=6)


@mcp.tool()
def search_job_postings(role: str, location: str = "") -> list:
    """Search for active software engineering job listings across company career boards and LinkedIn."""
    loc = f"in {location}" if location else ""
    q = f"hiring software engineer {role} {loc} careers jobs"
    return web_search(q, max_results=6)


if __name__ == "__main__":
    mcp.run()
