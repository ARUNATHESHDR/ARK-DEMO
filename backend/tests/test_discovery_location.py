import unittest
from unittest.mock import patch

import httpx

from app.api.routes.discovery import (
    _fetch_devfolio,
    _fetch_devpost,
    _fetch_unstop,
    _filter_local_hackathons,
    find_hackathons,
)
from app.models.schemas import DiscoveryRequest


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class FakeHttpClient:
    def __init__(self):
        self.get_calls = []
        self.post_calls = []

    async def get(self, url, params=None):
        self.get_calls.append((url, params))
        if "devpost.com" in url:
            return FakeResponse({
                "hackathons": [{
                    "title": "Devpost AI Hack",
                    "url": "https://example.devpost.com/",
                    "displayed_location": {"location": "Online"},
                    "submission_period_dates": "Dec 1 - Dec 10, 2026",
                    "prize_amount": "$<span>1,000</span>",
                    "time_left_to_submission": "8 days left",
                    "themes": [{"name": "AI"}],
                }]
            })
        return FakeResponse({
            "data": {
                "data": [{
                    "title": "Unstop AI Hack",
                    "seo_url": "https://unstop.com/hackathons/unstop-ai-hack",
                    "region": "offline",
                    "address_with_country_logo": {
                        "city": "Bengaluru",
                        "state": "Karnataka",
                        "country": {"id": 94, "name": "India"},
                    },
                    "regn_open": 1,
                    "end_date": "2026-12-10T00:00:00+05:30",
                    "details": "<p>Build with AI</p>",
                    "tags": [{"name": "AI"}],
                    "prizes": [],
                }, {
                    "title": "Unstop AI Hack",
                    "seo_url": "https://unstop.com/hackathons/unstop-ai-hack-copy",
                    "region": "offline",
                    "address_with_country_logo": {
                        "city": "Bengaluru",
                        "state": "Karnataka",
                        "country": {"id": 94, "name": "India"},
                    },
                    "regn_open": 1,
                    "end_date": "2026-12-11T00:00:00+05:30",
                    "details": "<p>Build with AI</p>",
                    "tags": [{"name": "AI"}],
                    "prizes": [],
                }]
            }
        })

    async def post(self, url, json=None):
        self.post_calls.append((url, json))
        return FakeResponse({
            "hits": {
                "hits": [{
                    "_source": {
                        "name": "Devfolio AI Hack",
                        "slug": "devfolio-ai-hack",
                        "themes": [{"name": "AI"}],
                    }
                }]
            }
        })

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return None


class FakeHttpClientWithDevfolioFailure(FakeHttpClient):
    async def post(self, url, json=None):
        raise httpx.ConnectError("Devfolio unavailable", request=httpx.Request("POST", url))


class HackathonLocationFilterTests(unittest.TestCase):
    def setUp(self):
        self.events = [
            {"name": "City Hack", "location": "Bengaluru, India", "mode": "In-person"},
            {"name": "Hybrid City Hack", "location": "Bengaluru", "mode": "Hybrid"},
            {"name": "Online Hack", "location": "Online", "mode": "Online"},
            {"name": "Other City Hack", "location": "Mumbai, India", "mode": "In-person"},
        ]

    def test_keeps_local_in_person_and_hybrid_events(self):
        result = _filter_local_hackathons(self.events, "bengaluru, India")

        self.assertEqual(
            [event["name"] for event in result],
            ["City Hack", "Hybrid City Hack"],
        )

    def test_excludes_online_and_other_city_events(self):
        result = _filter_local_hackathons(self.events, "Bengaluru")

        self.assertNotIn("Online Hack", [event["name"] for event in result])
        self.assertNotIn("Other City Hack", [event["name"] for event in result])

    def test_empty_location_preserves_unfiltered_results(self):
        self.assertEqual(_filter_local_hackathons(self.events, ""), self.events)


class HackathonDiscoveryEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def test_empty_query_fetches_all_three_platform_apis(self):
        client = FakeHttpClient()
        with patch("app.api.routes.discovery.httpx.AsyncClient", return_value=client):
            response = await find_hackathons(DiscoveryRequest(query=""))

        self.assertEqual(response["search_limit_per_source"], 24)
        self.assertEqual(
            [event["platform"] for event in response["events"]],
            ["Devpost", "Devfolio", "Unstop"],
        )
        self.assertEqual(
            client.get_calls[0],
            (
                "https://devpost.com/api/hackathons",
                {"page": 1, "per_page": 24},
            ),
        )
        self.assertEqual(
            client.post_calls[0],
            (
                "https://api.devfolio.co/api/search/hackathons",
                {"type": "application_open", "from": 0, "size": 24},
            ),
        )
        self.assertEqual(
            client.get_calls[1],
            (
                "https://unstop.com/api/public/opportunity/search-result",
                {"opportunity": "hackathons", "page": 1, "per_page": 24},
            ),
        )

    async def test_location_search_scans_up_to_five_pages_per_platform(self):
        client = FakeHttpClient()
        with patch("app.api.routes.discovery.httpx.AsyncClient", return_value=client):
            response = await find_hackathons(
                DiscoveryRequest(query="", location="Bengaluru")
            )

        devpost_pages = [
            params["page"]
            for url, params in client.get_calls
            if "devpost.com" in url
        ]
        unstop_pages = [
            params["page"]
            for url, params in client.get_calls
            if "unstop.com" in url
        ]
        devfolio_offsets = [
            body["from"]
            for url, body in client.post_calls
            if "devfolio.co" in url
        ]

        self.assertEqual(devpost_pages, [1, 2, 3, 4, 5])
        self.assertEqual(unstop_pages, [1, 2, 3, 4, 5])
        self.assertEqual(devfolio_offsets, [0, 24, 48, 72, 96])
        self.assertEqual(response["search_limit_per_source"], 120)
        self.assertEqual([event["platform"] for event in response["events"]], ["Unstop"])

    async def test_direct_adapters_map_platform_fields(self):
        client = FakeHttpClient()

        devpost = await _fetch_devpost(client)
        devfolio = await _fetch_devfolio(client)
        unstop = await _fetch_unstop(client)

        self.assertEqual(devpost[0]["prize"], "$1,000")
        self.assertEqual(devpost[0]["mode"], "Online")
        self.assertEqual(
            devfolio[0]["url"],
            "https://devfolio.co/hackathon3/devfolio-ai-hack/overview",
        )
        self.assertEqual(unstop[0]["location"], "Bengaluru, Karnataka, India")
        self.assertEqual(unstop[0]["mode"], "In-person")
        self.assertEqual(unstop[0]["snippet"], "Build with AI")

    async def test_platform_failure_is_reported_without_losing_other_results(self):
        client = FakeHttpClientWithDevfolioFailure()
        with patch("app.api.routes.discovery.httpx.AsyncClient", return_value=client):
            response = await find_hackathons(DiscoveryRequest(query=""))

        self.assertEqual(response["source_errors"], ["Devfolio"])
        self.assertEqual(
            [event["platform"] for event in response["events"]],
            ["Devpost", "Unstop"],
        )


if __name__ == "__main__":
    unittest.main()
