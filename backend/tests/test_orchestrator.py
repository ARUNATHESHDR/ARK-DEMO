import json
import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException

from app.agents.orchestrator import run_agent_with_metrics
from app.api.routes.resume import parse_and_tailor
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


class SequencedFakeClient:
    def __init__(self, responses):
        self.responses = responses
        self.requests = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def post(self, url, *, headers, json):
        self.requests.append({"url": url, "headers": headers, "json": json})
        response = self.responses[len(self.requests) - 1]
        response.raise_for_status()
        return response


class GeminiOrchestratorTests(unittest.TestCase):
    def test_sends_requests_to_gemini_with_configured_model(self):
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
            result = run_agent_with_metrics("test prompt", [], use_code_mode=False)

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

    def test_reports_missing_gemini_key_without_making_a_request(self):
        with (
            patch.object(settings, "GEMINI_API_KEY", ""),
            patch("app.agents.orchestrator.httpx.Client") as http_client,
        ):
            result = run_agent_with_metrics("test prompt", [], use_code_mode=False)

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
            result = run_agent_with_metrics("test prompt", [], use_code_mode=False)

        self.assertIn("Gemini rejected GEMINI_API_KEY", result["content"])
        self.assertIn("Invalid API key", result["content"])
        self.assertNotIn("test-gemini-key", result["content"])

    def test_reports_non_object_provider_error_without_crashing(self):
        request = httpx.Request("POST", "https://generativelanguage.googleapis.com")
        response = httpx.Response(404, json=["Not Found"], request=request)
        client = FakeClient(response)

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
        ):
            result = run_agent_with_metrics("test prompt", [], use_code_mode=False)

        self.assertIn("LLM request failed (HTTP 404)", result["content"])
        self.assertIn("Not Found", result["content"])

    def test_code_mode_usage_accumulates_tokens_across_tool_turns(self):
        request = httpx.Request("POST", "https://generativelanguage.googleapis.com")
        tool_response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120},
                "choices": [{
                    "message": {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [{
                            "id": "call-1",
                            "type": "function",
                            "function": {
                                "name": "execute_python",
                                "arguments": '{"code":"print(1)"}',
                            },
                        }],
                    },
                }],
            },
            request=request,
        )
        final_response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 50, "completion_tokens": 10, "total_tokens": 60},
                "choices": [{"message": {"content": "Filtered result"}}],
            },
            request=request,
        )
        client = SequencedFakeClient([tool_response, final_response])

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
            patch("app.agents.orchestrator.execute_python_code", return_value="filtered"),
        ):
            result = run_agent_with_metrics("test prompt", [], use_code_mode=True)

        self.assertEqual(result["usage"]["prompt_tokens"], 150)
        self.assertEqual(result["usage"]["completion_tokens"], 30)
        self.assertEqual(result["usage"]["total_tokens"], 180)
        self.assertEqual(result["usage"]["llm_requests"], 2)
        self.assertEqual(len(client.requests), 2)

    def test_cloudflare_tool_schema_describes_javascript(self):
        response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 12},
                "choices": [{"message": {"content": "Done"}}],
            },
            request=httpx.Request("POST", "https://generativelanguage.googleapis.com"),
        )
        client = FakeClient(response)

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch.object(settings, "CLOUDFLARE_CODEMODE_URL", "https://worker.example"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
        ):
            run_agent_with_metrics("test prompt", [], use_code_mode=True)

        tool = client.request["json"]["tools"][0]["function"]
        self.assertEqual(tool["name"], "execute_code")
        self.assertIn("JavaScript", tool["description"])
        self.assertIn("execute_code", client.request["json"]["messages"][0]["content"])
        self.assertIn("Do NOT use Python syntax", client.request["json"]["messages"][0]["content"])

    def test_code_mode_allows_two_tool_rounds_then_returns_final_response(self):
        request = httpx.Request("POST", "https://generativelanguage.googleapis.com")

        def tool_response(call_id, code):
            tool_call = {
                "id": call_id,
                "type": "function",
                "function": {
                    "name": "execute_code",
                    "arguments": json.dumps({"code": code}),
                },
            }
            return httpx.Response(
                200,
                json={
                    "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120},
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": None,
                                "tool_calls": [tool_call],
                            }
                        }
                    ],
                },
                request=request,
            )

        final_response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 50, "completion_tokens": 10, "total_tokens": 60},
                "choices": [{"message": {"content": "Resume tailored"}}],
            },
            request=request,
        )
        client = SequencedFakeClient([
            tool_response("call-1", "print(1)"),
            tool_response("call-2", "print(2)"),
            final_response,
        ])

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
            patch("app.agents.orchestrator.execute_python_code", return_value="filtered") as execute,
        ):
            result = run_agent_with_metrics("test prompt", [], use_code_mode=True)

        self.assertTrue(result["usage"]["completed"])
        self.assertEqual(result["content"], "Resume tailored")
        self.assertEqual(result["usage"]["total_tokens"], 300)
        self.assertEqual(result["usage"]["llm_requests"], 3)
        self.assertEqual(len(client.requests), 3)
        self.assertEqual([call.args[0] for call in execute.call_args_list], ["print(1)", "print(2)"])
        final_request = client.requests[2]["json"]
        self.assertEqual(final_request["tool_choice"], "none")
        self.assertIn("Do not call or retry tools", final_request["messages"][-1]["content"])

    def test_code_mode_marks_run_incomplete_after_two_tool_rounds(self):
        request = httpx.Request("POST", "https://generativelanguage.googleapis.com")
        tool_response = httpx.Response(
            200,
            json={
                "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120},
                "choices": [{
                    "message": {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [{
                            "id": "call-1",
                            "type": "function",
                            "function": {"name": "execute_code", "arguments": '{"code":"print(1)"}'},
                        }],
                    },
                }],
            },
            request=request,
        )
        client = SequencedFakeClient([tool_response, tool_response, tool_response])

        with (
            patch.object(settings, "GEMINI_API_KEY", "test-gemini-key"),
            patch("app.agents.orchestrator.httpx.Client", return_value=client),
            patch("app.agents.orchestrator.execute_python_code", return_value="filtered") as execute,
        ):
            result = run_agent_with_metrics("test prompt", [], use_code_mode=True)

        self.assertFalse(result["usage"]["completed"])
        self.assertEqual(result["usage"]["stop_reason"], "tool_round_limit")
        self.assertEqual(result["usage"]["llm_requests"], 3)
        self.assertEqual(len(client.requests), 3)
        self.assertEqual(execute.call_count, 2)

    def test_resume_tailoring_returns_provider_failures_as_http_502(self):
        provider_error = "LLM request failed (HTTP 401): Gemini rejected GEMINI_API_KEY."

        with patch("app.api.routes.resume.run_agent", return_value=provider_error):
            with self.assertRaises(HTTPException) as raised:
                parse_and_tailor("Engineer", "", "Synthetic resume text")

        self.assertEqual(raised.exception.status_code, 502)
        self.assertEqual(raised.exception.detail, provider_error)

    def test_resume_tailoring_honors_explicit_code_mode_toggle_for_profiles(self):
        for enabled in (True, False):
            with self.subTest(enabled=enabled):
                with patch("app.api.routes.resume.run_agent", return_value="{}") as run_agent:
                    parse_and_tailor(
                        "Engineer",
                        "",
                        "Synthetic resume text",
                        github_username="dev",
                        use_code_mode=enabled,
                    )

                self.assertIs(run_agent.call_args.kwargs["use_code_mode"], enabled)

    def test_resume_tailoring_does_not_run_code_mode_without_profile_handles(self):
        with patch("app.api.routes.resume.run_agent", return_value="{}") as run_agent:
            parse_and_tailor(
                "Engineer",
                "",
                "Synthetic resume text",
                use_code_mode=True,
            )

        self.assertFalse(run_agent.call_args.kwargs["use_code_mode"])


if __name__ == "__main__":
    unittest.main()
