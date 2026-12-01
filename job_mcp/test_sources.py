import asyncio
from sources import fetch_himalayas, fetch_arbeitnow, fetch_jobicy

async def main():
    sources = [
        ("Himalayas", fetch_himalayas),
        ("Arbeitnow", fetch_arbeitnow),
        ("Jobicy", fetch_jobicy)
    ]

    for name, function in sources:
        try:
            jobs = await function()
            print(f"\n{name}: {len(jobs)} jobs")
            for job in jobs[:2]:
                print(job["title"], "-", job["company"])
        except Exception as e:
            print(f"\n{name} failed: {e}")

asyncio.run(main())