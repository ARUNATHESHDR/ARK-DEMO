import asyncio
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

async def main():
    server = StdioServerParameters(
        command="python",
        args=["server.py"]
    )

    async with stdio_client(server) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()

            # 1. Save application
            saved = await session.call_tool(
                "save_application",
                arguments={
                    "job_title": "Data Analyst Intern",
                    "company": "Example Company",
                    "job_url": "https://example.com/job/123",
                    "notes": "Test application"
                }
            )

            for content in saved.content:
                if hasattr(content, "text"):
                    print("\nSAVE RESULT:")
                    print(content.text)

            # 2. List applications
            listed = await session.call_tool(
                "list_applications",
                arguments={}
            )

            for content in listed.content:
                if hasattr(content, "text"):
                    print("\nLIST RESULT:")
                    print(content.text)

            # 3. Update application status
            updated = await session.call_tool(
                "update_application_status",
                arguments={
                    "application_id": 1,
                    "status": "applied"
                }
            )

            for content in updated.content:
                if hasattr(content, "text"):
                    print("\nUPDATE RESULT:")
                    print(content.text)

            # 4. List again
            listed_again = await session.call_tool(
                "list_applications",
                arguments={}
            )

            for content in listed_again.content:
                if hasattr(content, "text"):
                    print("\nFINAL LIST:")
                    print(content.text)

asyncio.run(main())