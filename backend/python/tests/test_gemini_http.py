import unittest
from unittest.mock import patch

import httpx2
from fastapi.testclient import TestClient

from backend.python import main


class GeminiReadingTest(unittest.TestCase):
    def test_preview_url_and_provider_error_handling(self):
        preview_model = "gemini-3.1-flash-lite-preview"
        expected_path = f"/v1beta/models/{preview_model}:generateContent"
        client_type = main.genai.Client

        cases = (
            (200, None, 200),
            (400, "INVALID_ARGUMENT", 500),
            (404, "NOT_FOUND", 500),
            (429, "RESOURCE_EXHAUSTED", 429),
            (503, "UNAVAILABLE", 500),
        )
        for provider_code, provider_status, expected_code in cases:
            with self.subTest(provider_code=provider_code):
                request_paths = []

                def respond(request):
                    request_paths.append(request.url.path)
                    if provider_code == 200:
                        return httpx2.Response(
                            200,
                            json={"candidates": [{"content": {"parts": [{"text": "Test reading"}]}}]},
                        )
                    return httpx2.Response(
                        provider_code,
                        json={
                            "error": {
                                "code": provider_code,
                                "status": provider_status,
                                "message": "Upstream quota diagnostic mentions 429",
                            }
                        },
                    )

                with httpx2.Client(transport=httpx2.MockTransport(respond)) as transport_client:
                    def make_client(**kwargs):
                        kwargs["http_options"].httpx_client = transport_client
                        return client_type(**kwargs)

                    with (
                        patch.object(main.config, "GEMINI_API_KEY", "mock-gemini-key"),
                        patch.object(main.config, "GEMINI_MODEL", preview_model),
                        patch.object(main.config, "PYTHON_API_SHARED_SECRET", b"mock-gateway-secret"),
                        patch.object(main.genai, "Client", side_effect=make_client),
                        patch.object(main.logger, "exception"),
                        TestClient(main.app) as client,
                    ):
                        response = client.post(
                            "/api/v1/tarot-reading",
                            headers={"X-Python-API-Secret": "mock-gateway-secret"},
                            json={"question": "What should I focus on?", "cards": [{"name": "The Star"}]},
                        )

                self.assertEqual(request_paths, [expected_path], response.text)
                self.assertEqual(response.status_code, expected_code)
                if expected_code == 200:
                    self.assertEqual(response.json()["prediction"], "Test reading")


if __name__ == "__main__":
    unittest.main()
