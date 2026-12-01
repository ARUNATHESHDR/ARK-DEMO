import json
import unittest
from unittest.mock import patch

import httpx

from app.api.routes.resume import _search_roadmap_sources, parse_and_tailor


class FakeRoadmapResponse:
    def __init__(self, url):
        self.url = httpx.URL(url)
        self.text = "<html><body>Roadmap content: API design, databases.</body></html>"

    def raise_for_status(self):
        return None


class FakeHttpClient:
    def __init__(self, *args, **kwargs):
        pass

    def get(self, url):
        return FakeRoadmapResponse(url)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return None


def _agent_response():
    return json.dumps({
        "summary_original": "Software developer",
        "summary_tailored": "Software developer with API experience",
        "matched_skills": ["APIs"],
        "added_skills": [],
        "skill_gaps": ["Databases"],
        "bullet_improvements": [],
        "suggestions": [],
        "full_tailored_text": "Software developer resume",
    })


class ResumeRoadmapTests(unittest.TestCase):
    @patch("app.api.routes.resume.httpx.Client", FakeHttpClient)
    @patch("app.api.routes.resume.web_search")
    def test_role_search_fetches_and_filters_roadmap_pages(self, web_search):
        web_search.return_value = [
            {
                "title": "Backend Developer Roadmap",
                "url": "https://roadmap.sh/backend",
                "snippet": "Search result summary",
            },
            {
                "title": "Spoofed Roadmap",
                "url": "https://roadmap.sh.attacker.example/backend",
                "snippet": "Untrusted search result",
            },
            {
                "title": "Other source",
                "url": "https://example.com/backend",
                "snippet": "Not a roadmap page",
            },
        ]

        sources = _search_roadmap_sources("Backend Engineer")

        self.assertIn("site:roadmap.sh", web_search.call_args.args[0])
        self.assertIn("Backend Engineer", web_search.call_args.args[0])
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0]["url"], "https://roadmap.sh/backend")
        self.assertIn("API design", sources[0]["snippet"])

    @patch("app.api.routes.resume.run_agent", return_value=_agent_response())
    @patch(
        "app.api.routes.resume._search_roadmap_sources",
        return_value=[{
            "title": "Backend Developer Roadmap",
            "url": "https://roadmap.sh/backend",
            "snippet": "Backend skills include APIs and databases.",
        }],
    )
    def test_resume_prompt_uses_roadmap_and_preserves_job_description(
        self, search_sources, run_agent
    ):
        result = parse_and_tailor(
            aimed_role="Backend Engineer",
            target_company="",
            resume_text="Built REST APIs.",
            job_description="Must know database design.",
        )

        prompt = run_agent.call_args.kwargs["prompt"]
        self.assertIn("https://roadmap.sh/backend", prompt)
        self.assertIn("Backend skills include APIs and databases.", prompt)
        self.assertIn("Must know database design.", prompt)
        self.assertEqual(run_agent.call_args.kwargs["skills"], ["resume_tailor"])
        self.assertFalse(run_agent.call_args.kwargs["use_code_mode"])
        self.assertEqual(result["roadmap_sources"][0]["url"], "https://roadmap.sh/backend")

    @patch("app.api.routes.resume.run_agent", return_value=_agent_response())
    @patch("app.api.routes.resume._search_roadmap_sources", return_value=[])
    def test_missing_roadmap_results_are_reported_without_inventing_sources(
        self, search_sources, run_agent
    ):
        result = parse_and_tailor(
            aimed_role="Unlisted Role",
            target_company="",
            resume_text="A resume with no role requirements.",
        )

        self.assertEqual(result["roadmap_sources"], [])
        self.assertIn("If no roadmap.sh references were found", run_agent.call_args.kwargs["prompt"])


if __name__ == "__main__":
    unittest.main()
