"""Unit tests for Search grounding; the injected fake client never uses network."""

from types import SimpleNamespace as NS
import unittest
from unittest.mock import Mock

from knowledge.services.google_search_grounding import ground_with_google_search


def fake_response(*, metadata=True, suggestions=True, url="https://www.who.int/news-room/fact-sheets/detail/healthy-diet"):
    grounding = None
    if metadata:
        grounding = NS(
            grounding_chunks=[NS(web=NS(uri=url, title="WHO healthy diet"))],
            grounding_supports=[NS(segment=NS(text="A balanced diet includes varied foods."), grounding_chunk_indices=[0])],
            search_entry_point=NS(rendered_content='<div class="search" aria-label="Search suggestions"><a href="https://www.google.com/search?q=healthy+diet">Search</a></div>' if suggestions else None),
            web_search_queries=["healthy diet official guidance"],
        )
    return NS(text="Grounded explanation from authority.", candidates=[NS(grounding_metadata=grounding)])


class GoogleSearchGroundingTests(unittest.TestCase):
    def test_grounded_response_keeps_metadata_citations_and_google_suggestions(self):
        client = Mock()
        client.models.generate_content.return_value = fake_response()
        result = ground_with_google_search("Explain a food label term", "nutrition", client)
        self.assertEqual(result["status"], "grounded")
        self.assertEqual(result["answer"], "Grounded explanation from authority.")
        self.assertEqual(result["sources"][0]["official_url"], "https://www.who.int/news-room/fact-sheets/detail/healthy-diet")
        self.assertEqual(result["sources"][0]["verification_status"], "returned_by_google_search_not_independently_reviewed")
        self.assertIn("Search suggestions", result["search_suggestions"])
        call = client.models.generate_content.call_args
        self.assertEqual(call.kwargs["model"], "gemini-3.5-flash-lite")
        self.assertIsNotNone(call.kwargs["config"].tools[0].google_search)

    def test_missing_grounding_metadata_never_returns_model_text_as_grounded(self):
        client = Mock()
        client.models.generate_content.return_value = fake_response(metadata=False)
        result = ground_with_google_search("Explain a food label term", "nutrition", client)
        self.assertEqual(result["status"], "unverified")
        self.assertEqual(result["answer"], "")
        self.assertEqual(result["sources"], [])

    def test_missing_search_suggestions_falls_back_instead_of_showing_grounded_result(self):
        client = Mock()
        client.models.generate_content.return_value = fake_response(suggestions=False)
        result = ground_with_google_search("Explain a food label term", "nutrition", client)
        self.assertEqual(result["status"], "insufficient_sources")
        self.assertEqual(result["answer"], "")

    def test_non_authoritative_or_insecure_sources_are_not_citations(self):
        for url in ("https://example.com/food", "http://who.int/page", "https://who.int.evil.example/page"):
            client = Mock()
            client.models.generate_content.return_value = fake_response(url=url)
            result = ground_with_google_search("Explain a food label term", "nutrition", client)
            self.assertEqual(result["status"], "insufficient_sources")
            self.assertEqual(result["sources"], [])

    def test_claim_policy_only_accepts_fssai_sources(self):
        client = Mock()
        client.models.generate_content.return_value = fake_response()
        result = ground_with_google_search("Explain advertising rules", "claims", client)
        self.assertEqual(result["status"], "insufficient_sources")
        self.assertEqual(result["sources"], [])

    def test_provider_error_is_private_and_returns_fallback(self):
        client = Mock()
        client.models.generate_content.side_effect = RuntimeError("private payload and key-like error")
        result = ground_with_google_search("Explain a food label term", "nutrition", client)
        self.assertEqual(result, {"status": "unavailable", "answer": "", "sources": [], "search_suggestions": None, "grounding_metadata": None})

    def test_unknown_policy_does_not_call_provider(self):
        client = Mock()
        result = ground_with_google_search("test", "unrestricted", client)
        self.assertEqual(result["status"], "unavailable")
        client.models.generate_content.assert_not_called()


if __name__ == "__main__":
    unittest.main()
