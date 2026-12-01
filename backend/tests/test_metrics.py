import asyncio
import unittest
from unittest.mock import patch

from app.api.routes.metrics import (
    BenchmarkRequest,
    get_token_metrics,
    run_codemode_benchmark,
)
from app.core.config import settings


class MetricsRouteTests(unittest.TestCase):
    def test_historical_averages_are_not_reported_as_savings(self):
        history = [
            {"code_mode": True, "total_tokens": 5000},
            {"code_mode": False, "total_tokens": 1000},
            {"code_mode": False, "total_tokens": 1500},
        ]

        with (
            patch("app.api.routes.metrics.TOKEN_USAGE_LOG", history),
            patch.object(settings, "CLOUDFLARE_CODEMODE_URL", ""),
        ):
            result = asyncio.run(get_token_metrics())

        self.assertEqual(result["summary"]["avg_tokens_with_code_mode"], 5000)
        self.assertEqual(result["summary"]["avg_tokens_without_code_mode"], 1250)
        self.assertNotIn("savings_percent", result["summary"])
        self.assertEqual(result["executor"], "Local Python subprocess")
        self.assertIn("not an apples-to-apples", result["comparison_note"])

    def test_benchmark_keeps_mode_labels_and_reports_signed_reduction(self):
        without_result = {
            "content": "standard response",
            "usage": {"total_tokens": 1354, "code_mode": False},
        }
        with_result = {
            "content": "tool response",
            "usage": {"total_tokens": 5141, "code_mode": True},
        }

        with (
            patch("app.api.routes.metrics.get_github_stats", return_value={"repos": 3}),
            patch("app.api.routes.metrics.get_leetcode_stats", return_value={"solved": 4}),
            patch("app.api.routes.metrics.web_search", return_value=[{"title": "job"}]),
            patch(
                "app.api.routes.metrics.run_agent_with_metrics",
                side_effect=[without_result, with_result],
            ) as run_agent,
            patch.object(settings, "CLOUDFLARE_CODEMODE_URL", ""),
        ):
            result = asyncio.run(run_codemode_benchmark(BenchmarkRequest()))

        self.assertEqual(result["without_code_mode"]["total_tokens"], 1354)
        self.assertEqual(result["with_code_mode"]["total_tokens"], 5141)
        self.assertEqual(result["token_reduction_percent"], -279.7)
        self.assertFalse(run_agent.call_args_list[0].kwargs["use_code_mode"])
        self.assertTrue(run_agent.call_args_list[1].kwargs["use_code_mode"])

    def test_cloudflare_benchmark_uses_only_worker_supported_tools(self):
        results = [
            {"content": "standard response", "usage": {"total_tokens": 100}},
            {"content": "tool response", "usage": {"total_tokens": 150}},
        ]

        with (
            patch("app.api.routes.metrics.get_github_stats", return_value={"repos": 3}),
            patch("app.api.routes.metrics.get_leetcode_stats", return_value={"solved": 4}),
            patch("app.api.routes.metrics.web_search") as search,
            patch(
                "app.api.routes.metrics.run_agent_with_metrics",
                side_effect=results,
            ) as run_agent,
            patch.object(settings, "CLOUDFLARE_CODEMODE_URL", "https://worker.example"),
        ):
            result = asyncio.run(run_codemode_benchmark(BenchmarkRequest()))

        search.assert_not_called()
        self.assertEqual(result["benchmark_scope"], "GitHub and LeetCode")
        self.assertNotIn("search", run_agent.call_args_list[1].kwargs["prompt"].lower())

    def test_incomplete_run_does_not_report_token_savings(self):
        results = [
            {
                "content": "standard response",
                "usage": {"total_tokens": 100, "completed": True},
            },
            {
                "content": "tool round limit",
                "usage": {
                    "total_tokens": 400,
                    "completed": False,
                    "stop_reason": "tool_round_limit",
                },
            },
        ]

        with (
            patch("app.api.routes.metrics.get_github_stats", return_value={"repos": 3}),
            patch("app.api.routes.metrics.get_leetcode_stats", return_value={"solved": 4}),
            patch("app.api.routes.metrics.web_search", return_value=[]),
            patch("app.api.routes.metrics.run_agent_with_metrics", side_effect=results),
            patch.object(settings, "CLOUDFLARE_CODEMODE_URL", ""),
        ):
            result = asyncio.run(run_codemode_benchmark(BenchmarkRequest()))

        self.assertFalse(result["completed"])
        self.assertIsNone(result["token_reduction_percent"])
        self.assertEqual(result["stop_reasons"]["with_code_mode"], "tool_round_limit")


if __name__ == "__main__":
    unittest.main()
