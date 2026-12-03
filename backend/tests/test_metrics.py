import asyncio
import unittest
from unittest.mock import patch

from app.api.routes.metrics import get_token_metrics


class MetricsRouteTests(unittest.TestCase):
    def test_usage_history_returns_plain_averages(self):
        history = [
            {"total_tokens": 500, "latency_ms": 100},
            {"total_tokens": 1500, "latency_ms": 300},
        ]

        with patch("app.api.routes.metrics.TOKEN_USAGE_LOG", history):
            result = asyncio.run(get_token_metrics())

        self.assertEqual(result["history"], history)
        self.assertEqual(result["summary"]["run_count"], 2)
        self.assertEqual(result["summary"]["avg_tokens"], 1000)
        self.assertEqual(result["summary"]["avg_latency_ms"], 200)
        self.assertNotIn("executor", result)
        self.assertNotIn("benchmark", result)


if __name__ == "__main__":
    unittest.main()
