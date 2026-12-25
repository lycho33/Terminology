"""Model endpoint contracts. Use a mock HTTP client and no live model or database."""

import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from api.main import app


class ModelTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        factory = self.enterContext(patch("api.main.httpx.AsyncClient", autospec=True))
        self.model = factory.return_value.__aenter__.return_value
        self.request = httpx.Request("GET", "https://model.invalid/")

    def test_health_returns_model_json(self):
        self.model.get.return_value = httpx.Response(
            200, json={"status": "ok"}, request=self.request
        )
        response = self.client.get("/model/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.model.get.assert_awaited_once_with("http://llama-cpp:9000/health")

    def test_chat_sends_trimmed_prompt_and_returns_created(self):
        reply = {"choices": [{"message": {"content": "answer"}}]}
        self.model.post.return_value = httpx.Response(
            200, json=reply, request=self.request
        )
        response = self.client.post("/model/chat", json={"prompt": "  question  "})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), reply)
        self.model.post.assert_awaited_once_with(
            "http://host.docker.internal:9001/v1/chat/completions",
            json={
                "messages": [{"role": "user", "content": "question"}],
                "model": "ai/gemma4",
                "max_tokens": 8192,
                "stream": False,
            },
        )

    def test_model_routes_preserve_upstream_status_and_connection_errors(self):
        for route, call in [("health", self.model.get), ("chat", self.model.post)]:
            for outcome, code, message in [
                (
                    httpx.Response(429, text="busy", request=self.request),
                    429,
                    "Model API error: busy",
                ),
                (httpx.ConnectError("offline"), 503, "Model API is unavailable"),
            ]:
                with self.subTest(route=route, code=code):
                    call.side_effect = [outcome]
                    if route == "health":
                        response = self.client.get("/model/health")
                    else:
                        response = self.client.post(
                            "/model/chat", json={"prompt": "hello"}
                        )
                    self.assertEqual(response.status_code, code)
                    self.assertEqual(response.json(), {"detail": message})

    def test_only_chat_has_a_distinct_timeout_error(self):
        self.model.get.side_effect = httpx.ReadTimeout("slow")
        self.model.post.side_effect = httpx.ReadTimeout("slow")

        health = self.client.get("/model/health")
        self.assertEqual(health.status_code, 503)
        self.assertEqual(health.json(), {"detail": "Model API is unavailable"})

        chat = self.client.post("/model/chat", json={"prompt": "hello"})
        self.assertEqual(chat.status_code, 504)
        self.assertEqual(chat.json(), {"detail": "Model API timed out"})
