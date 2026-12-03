import unittest
from unittest.mock import patch

import httpx

from app.agents.orchestrator import run_agent_with_metrics
from app.core.config import settings


class FakeClient:
    def __init__(self, response):
        self.response = response
        self.request = None

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def post(self, url, *, headers, json):
        self.request = {"url": url, "headers": headers, "json": json}
        self.response.raise_for_status()
        return self.response


class GeminiOrchestratorTests(unittest.TestCase):
    def test_sends_one_request_and_returns_usage_and_latency(self):
        response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 4, "completion_tokens": 2, "total_tokens": 6},
                "choices": [{"message": {"content": "Gemini response"}}],
            },
            request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
        )
        client = FakeClient(response)

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch.object(settings, "GEMINI_MODEL", "gemini-test-model"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
        ):
            result = run_agent_with_metrics("test prompt", [])

        self.assertEqual(result["content"], "Gemini response")
        self.assertEqual(
            client.request["url"],
            "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        )
        self.assertEqual(client.request["headers"]["Authorization"], "Bearer test-gemini-key")
        self.assertEqual(client.request["json"]["model"], "gemini-test-model")
        self.assertNotIn("tools", client.request["json"])
        self.assertEqual(result["usage"]["llm_requests"], 1)
        self.assertTrue(result["usage"]["completed"])
        self.assertIn("latency_ms", result["usage"])

    def test_reports_missing_gemini_key_without_making_a_request(self):
        with (
            patch.object(settings, "GEMINI_API_KEY", ""),
            patch("app.agents.orchestrator.httpx.Client") as http_client,
        ):
            result = run_agent_with_metrics("test prompt", [])

        self.assertIn("GEMINI_API_KEY is not set", result["content"])
        http_client.assert_not_called()

    def test_reports_gemini_authentication_errors_clearly(self):
        request = httpx.Request("POST", "https://generativelanguage.googleapis.com")
        response = httpx.Response(
            401,
            json={"error": {"message": "Invalid API key"}},
            request=request,
        )
        client = FakeClient(response)

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
        ):
            result = run_agent_with_metrics("test prompt", [])

        self.assertIn("Gemini rejected GEMINI_API_KEY", result["content"])
        self.assertIn("Invalid API key", result["content"])
        self.assertNotIn("test-gemini-key", result["content"])


if __name__ == "__main__":
    unittest.main()
