import asyncio
import json
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

server_params = StdioServerParameters(
    command="python",
    args=["server.py"],
)

async def main():
    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()

            result = await session.call_tool(
                "rank_jobs",
                arguments={
                    "skills": ["Python", "SQL", "Pandas", "Excel"],
                    "preferences": ["remote", "India"],
                    "keyword": "Data Analyst",
                    "limit": 10
                }
            )

            print("\nTop ranked jobs:\n")

            for content in result.content:
                if not hasattr(content, "text"):
                    continue

                try:
                    data = json.loads(content.text)

                    if isinstance(data, dict):
                        jobs = [data]
                    elif isinstance(data, list):
                        jobs = data
                    else:
                        jobs = []

                    for i, job in enumerate(jobs, 1):
                        if not isinstance(job, dict):
                            continue

                        print(f"{i}. {job.get('title')} — {job.get('company')}")
                        print(f"   Match score: {job.get('match_score')}%")
                        print(f"   Location: {job.get('location')}")
                        print(f"   Matched skills: {', '.join(job.get('matched_skills', []))}")
                        print(f"   URL: {job.get('url')}")
                        print()

                except json.JSONDecodeError:
                    print(content.text)

asyncio.run(main())