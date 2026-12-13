"""API contract tests. Gemini is configured with a dummy key and never called."""

import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import dotenv

# Prevent the app's normal dotenv hook from opening any .env file in tests.
dotenv.load_dotenv = lambda *args, **kwargs: False
os.environ["GEMINI_API_KEY"] = "unit-test-dummy-key"

from fastapi.testclient import TestClient

import backend
from gemini_ocr import validate_extraction


class BackendApiContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(backend.app)

    def setUp(self):
        with backend._RATE_LIMIT_LOCK:
            backend._RATE_LIMIT_HITS.clear()
        self.grounding_patch = patch.object(backend, "ground_with_google_search", return_value={
            "status": "unavailable", "answer": "", "sources": [], "search_suggestions": None,
        })
        self.grounding_patch.start()
        self.addCleanup(self.grounding_patch.stop)

    @staticmethod
    def analysis_fixture():
        return {
            "product_name": "Example packet",
            "ingredients": {"raw_text": "Wheat flour, salt", "items": ["Wheat flour", "salt"]},
            "allergens": {"declared_contains": ["Wheat"], "may_contain": ["Milk"], "raw_text": "Contains wheat; may contain milk"},
            "nutrition": {
                "serving_size": "25 g", "servings_per_pack": "4",
                "per_100g": [{"nutrient": "Energy (kcal)", "amount": "420 kcal"}],
                "per_serving": [{"nutrient": "Protein (g)", "amount": "5 g"}],
                "percent_rda": [],
            },
            "other_label_information": {
                "manufacturer": "Example Foods", "marketed_by": "Example Retail",
                "packed_by": "Example Packer", "imported_by": None,
                "manufacturing_date": "01/2026", "expiry_date": None,
                "best_before_date": "6 months from manufacture", "batch_number": "B42",
                "fssai_license_number": "12345678901234", "fssai_license_numbers": ["12345678901234"],
                "other_text": [],
            },
            "front_of_pack_claims": ["Example claim"],
            "uncertain_fields": [],
        }

    @staticmethod
    def png_upload(field, filename):
        png_bytes = b"\x89PNG\r\n\x1a\n" + bytes(24)
        return (field, (filename, png_bytes, "image/png"))

    def mock_extraction(self, extraction, captured=None):
        def generate(image_parts, instructions):
            if captured is not None:
                captured["image_parts"] = image_parts
                captured["instructions"] = instructions
            return SimpleNamespace(text=json.dumps(extraction))
        return patch.object(backend, "generate_with_retry", side_effect=generate)

    def test_analyse_accepts_two_packet_images_and_uses_back_for_all_back_label_sections(self):
        captured = {}
        with self.mock_extraction(self.analysis_fixture(), captured):
            response = self.client.post("/api/analyse", files=[
                self.png_upload("front", "front.png"),
                self.png_upload("back", "back.png"),
            ])

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["images_received"], 2)
        self.assertEqual(len(captured["image_parts"]), 2)
        self.assertIn("Back of packet", captured["instructions"])
        self.assertIn("complete ingredients list AND the entire nutrition table", captured["instructions"])
        self.assertIn("manufacturer, marketer, packer, importer, batch", captured["instructions"])
        self.assertEqual(payload["data"]["ingredients"]["items"], ["Wheat flour", "salt"])
        self.assertEqual(payload["data"]["nutrition"]["per_100g"][0]["amount"], "420 kcal")
        self.assertEqual(payload["data"]["other_label_information"]["batch_number"], "B42")

    def test_analyse_allows_either_packet_side_but_rejects_no_images(self):
        with self.mock_extraction(self.analysis_fixture()):
            front_only = self.client.post("/api/analyse", files=[self.png_upload("front", "front.png")])
            back_only = self.client.post("/api/analyse", files=[self.png_upload("back", "back.png")])

        self.assertEqual(front_only.status_code, 200)
        self.assertEqual(front_only.json()["images_received"], 1)
        self.assertEqual(back_only.status_code, 200)
        self.assertEqual(back_only.json()["images_received"], 1)
        with patch.object(backend, "generate_with_retry") as generator:
            missing = self.client.post("/api/analyse", files={})
        self.assertEqual(missing.status_code, 400)
        generator.assert_not_called()

    def test_analyse_preserves_unclear_sections_and_partial_nutrition_table(self):
        extraction = self.analysis_fixture()
        extraction["ingredients"]["items"] = []
        extraction["ingredients"]["raw_text"] = None
        extraction["nutrition"]["per_100g"] = [
            {"nutrient": "Energy (kcal)", "amount": "420 kcal"},
            {"nutrient": "Sodium (mg)", "amount": None},
        ]
        extraction["uncertain_fields"] = ["ingredients.raw_text", "nutrition.per_100g.1.amount"]
        with self.mock_extraction(extraction):
            response = self.client.post("/api/analyse", files=[self.png_upload("back", "back.png")])

        self.assertEqual(response.status_code, 200)
        payload = response.json()["data"]
        self.assertIsNone(payload["ingredients"]["raw_text"])
        self.assertEqual(payload["ingredients"]["items"], [])
        self.assertEqual(payload["nutrition"]["per_100g"][0]["amount"], "420 kcal")
        self.assertIsNone(payload["nutrition"]["per_100g"][1]["amount"])
        self.assertEqual(payload["uncertain_fields"], ["ingredients.raw_text", "nutrition.per_100g.1.amount"])

    def test_analyse_retains_legacy_separate_back_closeup_fields(self):
        captured = {}
        with self.mock_extraction(self.analysis_fixture(), captured):
            response = self.client.post("/api/analyse", files=[
                self.png_upload("front", "front.png"),
                self.png_upload("ingredients", "ingredients.png"),
                self.png_upload("nutrition", "nutrition.png"),
            ])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["images_received"], 3)
        self.assertIn("Legacy ingredients close-up", captured["instructions"])
        self.assertIn("Legacy nutrition facts close-up", captured["instructions"])

    def test_existing_understand_request_and_response_contract_remain_available(self):
        response = self.client.post(
            "/api/understand",
            json={"ingredients": ["refined wheat flour", "citric acid"]},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertEqual(payload["total_ingredients"], 2)
        self.assertIn("known_ingredients", payload)
        self.assertIn("ingredient_explanations", payload)
        self.assertIn("additive_explanations", payload)
        self.assertEqual(payload["ingredient_explanations"][0]["status"], "known")

    def test_understand_recognizes_indian_flour_aliases_and_ins_codes_without_changing_contract(self):
        response = self.client.post(
            "/api/understand",
            json={"ingredients": ["maida", "atta", "INS 330", "monosodium glutamate"]},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["total_ingredients"], 4)
        self.assertEqual(
            [item["input"] for item in payload["ingredient_explanations"]],
            ["maida", "atta", "INS 330", "monosodium glutamate"],
        )
        self.assertEqual(payload["ingredient_explanations"][0]["canonical_name"], "refined wheat flour")
        self.assertEqual(payload["ingredient_explanations"][1]["canonical_name"], "wheat flour (atta)")
        code_match = next(item for item in payload["additive_explanations"] if item["input"] == "INS 330")
        self.assertEqual(code_match["canonical_name"], "Citric acid")
        self.assertEqual(code_match["matched_by"], "ins_number")
        self.assertTrue(code_match["source_references"])
        msg_match = next(item for item in payload["additive_explanations"] if item["input"] == "monosodium glutamate")
        self.assertEqual(msg_match["canonical_name"], "Monosodium L-glutamate")
        codex_reference = next(source for source in msg_match["source_references"] if source["id"] == "codex_general_standard_food_additives_gsfa")
        self.assertIn("additiveId=", codex_reference["official_url"])

    def test_nutrition_endpoint_returns_exact_matches_and_source_metadata(self):
        response = self.client.post(
            "/api/nutrition/understand",
            json={"nutrition": {
                "serving_size": "30 g",
                "per_serving": [{"nutrient": "Energy (kcal)", "amount": "42"}],
            }},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertEqual(payload["total_values"], 2)
        self.assertEqual(payload["known_values"], 2)
        guidance = payload["nutrition_explanations"]
        self.assertEqual({item["canonical_name"] for item in guidance}, {"Serving size", "Energy"})
        self.assertTrue(all(item["source_references"] for item in guidance))

    def test_nutrition_endpoint_rejects_missing_or_malformed_contract(self):
        missing = self.client.post("/api/nutrition/understand", json={})
        malformed = self.client.post(
            "/api/nutrition/understand",
            json={"nutrition": {"per_serving": "not a list"}},
        )

        self.assertEqual(missing.status_code, 400)
        self.assertEqual(malformed.status_code, 400)

    def test_ask_endpoint_returns_only_registered_sources_and_present_label_paths(self):
        generated = {
            "answer": "The extracted label lists 10 kcal per 100 g.",
            "evidence_paths": ["nutrition.per_100g.0"],
            "source_ids": ["who_healthy_diet_guidance"],
        }
        label = {
            "product_name": "Example",
            "ingredients": {"items": ["salt"], "raw_text": "Salt"},
            "nutrition": {
                "per_100g": [{"nutrient": "Energy (kcal)", "amount": "10"}],
                "per_serving": [],
                "percent_rda": [],
            },
        }
        with patch.object(backend, "generate_grounded_answer", return_value=generated):
            response = self.client.post("/api/ask", json={
                "question": "How much energy is listed?",
                "label": label,
                "response_language": "English (India)",
            })

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["answer"], generated["answer"])
        self.assertEqual(payload["evidence_paths"], generated["evidence_paths"])
        self.assertEqual(payload["source_references"][0]["id"], "who_healthy_diet_guidance")
        self.assertTrue(payload["source_references"][0]["official_url"])

    def test_ask_difference_between_total_and_added_sugars_uses_label_and_general_references(self):
        label = {"nutrition": {
            "per_serving": [
                {"nutrient": "Total Sugars", "amount": "12 g"},
                {"nutrient": "Added Sugars", "amount": "5 g"},
            ],
            "per_100g": [], "percent_rda": [],
        }, "uncertain_fields": ["nutrition.per_serving.1"]}
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {
                "answer": "From this package: total sugars are 12 g and added sugars are 5 g per serving; the added value is OCR-uncertain. General reference guidance: FSSAI defines sugars as all monosaccharides and disaccharides and added sugars as those added to foods and beverages.",
                "evidence_paths": ["nutrition.per_serving.0", "nutrition.per_serving.1"],
                "source_ids": ["fssai_labelling_display_regulations_2020"],
            }

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "What is the difference between total sugars and added sugars?",
                "label": label,
            })

        self.assertEqual(response.status_code, 200)
        self.assertIn("From this package", response.json()["answer"])
        self.assertEqual(response.json()["evidence_paths"], ["nutrition.per_serving.0", "nutrition.per_serving.1"])
        self.assertEqual(response.json()["source_references"][0]["id"], "fssai_labelling_display_regulations_2020")
        general = captured["general_reference_guidance"]
        self.assertEqual({item["canonical_name"] for item in general}, {"Total Sugars", "Added Sugars"})
        selected_added_sugar = next(item for item in captured["label_evidence"] if item["path"] == "nutrition.per_serving.1")
        self.assertEqual(selected_added_sugar["value"]["amount"], "5 g")
        self.assertEqual(selected_added_sugar["state"], "uncertain")

    def test_ask_explanation_of_sodium_includes_general_knowledge_and_scan_value(self):
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {"answer": "From this package: sodium is 120 mg per serving. General reference guidance: sodium and salt are different measurements.",
                    "evidence_paths": ["nutrition.per_serving.0"],
                    "source_ids": ["who_healthy_diet_guidance"]}

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "Explain sodium",
                "label": {"nutrition": {
                    "per_serving": [{"nutrient": "Sodium", "amount": "120 mg"}],
                    "per_100g": [], "percent_rda": [],
                }},
            })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(captured["general_reference_guidance"][0]["canonical_name"], "Sodium")
        selected_value = next(item for item in captured["label_evidence"] if item["path"] == "nutrition.per_serving.0")
        self.assertEqual(selected_value["value"], {"nutrient": "Sodium", "amount": "120 mg"})
        self.assertEqual(response.json()["source_references"][0]["id"], "who_healthy_diet_guidance")

    def test_ask_specific_nutrition_value_question_remains_label_fact_focused(self):
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {"answer": "The selected package lists sodium as 120 mg per serving.",
                    "evidence_paths": ["nutrition.per_serving.0"], "source_ids": []}

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "How much sodium is listed per serving?",
                "label": {"nutrition": {
                    "per_serving": [{"nutrient": "Sodium", "amount": "120 mg"}],
                    "per_100g": [], "percent_rda": [],
                }},
            })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(captured["general_reference_guidance"], [])
        selected_value = next(item for item in captured["label_evidence"] if item["path"] == "nutrition.per_serving.0")
        self.assertEqual(selected_value["value"]["amount"], "120 mg")

    def test_ask_combined_label_fact_and_explanation_provides_both_evidence_types(self):
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {"answer": "From this package: sodium is 120 mg per serving. General reference guidance: sodium and salt are different measurements.",
                    "evidence_paths": ["nutrition.per_serving.0"],
                    "source_ids": ["who_healthy_diet_guidance"]}

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "What does the sodium value mean?",
                "label": {"nutrition": {
                    "per_serving": [{"nutrient": "Sodium", "amount": "120 mg"}],
                    "per_100g": [], "percent_rda": [],
                }},
            })

        self.assertEqual(response.status_code, 200)
        self.assertTrue(captured["general_reference_guidance"])
        selected_value = next(item for item in captured["label_evidence"] if item["path"] == "nutrition.per_serving.0")
        self.assertEqual(selected_value["value"]["amount"], "120 mg")
        self.assertIn("From this package", response.json()["answer"])

    def test_ask_unsupported_general_question_does_not_generate_unsourced_explanation(self):
        with patch.object(backend, "generate_grounded_answer") as generator:
            response = self.client.post("/api/ask", json={
                "question": "What are the benefits of magnesium?",
                "label": {},
            })

        self.assertEqual(response.status_code, 200)
        self.assertIn("registered guidance catalogue does not contain", response.json()["answer"])
        self.assertEqual(response.json()["grounding_status"], "unavailable")
        self.assertEqual(response.json()["source_references"], [])
        generator.assert_not_called()

    def test_ask_selects_a_relevant_nutrition_row_from_a_large_label(self):
        label = {
            "product_name": "Example",
            "ingredients": {"raw_text": "x" * 70000, "items": ["unrelated " + ("x" * 700) for _ in range(60)]},
            "nutrition": {
                "per_serving": [
                    {"nutrient": f"Unlisted nutrient {index}", "amount": f"{index} mg"}
                    for index in range(40)
                ] + [{"nutrient": "Sodium", "amount": "120 mg"}],
                "per_100g": [],
                "percent_rda": [],
            },
            "other_label_information": {"other_text": ["irrelevant package text " + ("z" * 500) for _ in range(40)]},
            "uncertain_fields": ["nutrition.per_serving.40"],
        }
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {
                "answer": "The label extraction lists 120 mg sodium per serving, marked uncertain.",
                "evidence_paths": ["nutrition.per_serving.40"],
                "source_ids": [],
            }

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "How much sodium is listed per serving?",
                "label": label,
                "response_language": "English (India)",
            })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["evidence_paths"], ["nutrition.per_serving.40"])
        evidence = captured["label_evidence"]
        self.assertEqual(len([item for item in evidence if item["path"].startswith("nutrition.per_serving.")]), 1)
        row = next(item for item in evidence if item["path"] == "nutrition.per_serving.40")
        self.assertEqual(row["value"], {"nutrient": "Sodium", "amount": "120 mg"})
        self.assertEqual(row["state"], "uncertain")
        self.assertNotIn("irrelevant package text", str(captured))

    def test_ask_selects_one_matching_item_from_a_long_ingredient_list(self):
        items = [f"ingredientcode{index:03d} " + ("x" * 600) for index in range(80)]
        label = {"ingredients": {"raw_text": "; ".join(items), "items": items}}
        captured = {}

        def generated(question, context, language):
            captured.update(context)
            return {"answer": "The selected scan includes ingredientcode079.",
                    "evidence_paths": ["ingredients.items.79"], "source_ids": []}

        with patch.object(backend, "generate_grounded_answer", side_effect=generated):
            response = self.client.post("/api/ask", json={
                "question": "What is ingredientcode079?", "label": label,
            })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(captured["label_evidence"], [{
            "path": "ingredients.items.79", "value": items[79], "state": "extracted",
        }])
        self.assertFalse(captured["selection"]["ingredients_complete"])
        self.assertTrue(captured["selection"]["notes"])

    def test_ask_large_complete_ingredient_request_returns_explicit_insufficiency(self):
        items = [f"ingredient{index:03d} " + ("x" * 550) for index in range(80)]
        with patch.object(backend, "generate_grounded_answer") as generator:
            response = self.client.post("/api/ask", json={
                "question": "List all ingredients", "label": {"ingredients": {"items": items}},
            })

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertIn("too extensive", payload["answer"])
        self.assertEqual(payload["evidence_paths"], [])
        generator.assert_not_called()

    def test_ask_missing_nutrition_field_explains_insufficient_evidence(self):
        with patch.object(backend, "generate_grounded_answer") as generator:
            response = self.client.post("/api/ask", json={
                "question": "How much sugar is listed per serving?",
                "label": {"nutrition": {"per_serving": [], "per_100g": [], "percent_rda": []}},
            })

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertIn("does not contain readable extracted evidence", payload["answer"])
        generator.assert_not_called()

    def test_ask_endpoint_rejects_fabricated_evidence_references(self):
        generated = {
            "answer": "Unsupported answer.",
            "evidence_paths": ["nutrition.per_100g.99"],
            "source_ids": ["fabricated_source"],
        }
        with patch.object(backend, "generate_grounded_answer", return_value=generated):
            response = self.client.post("/api/ask", json={
                "question": "How much energy is listed?",
                "label": {"nutrition": {
                    "per_100g": [{"nutrient": "Energy (kcal)", "amount": "10 kcal"}],
                    "per_serving": [], "percent_rda": [],
                }},
            })

        self.assertEqual(response.status_code, 502)

    def test_ask_endpoint_validates_language_and_question_before_generation(self):
        with patch.object(backend, "generate_grounded_answer") as generator:
            response = self.client.post("/api/ask", json={
                "question": "Question",
                "label": {},
                "response_language": "Unsupported",
            })

        self.assertEqual(response.status_code, 400)
        generator.assert_not_called()

    def test_claim_reference_endpoint_is_explicitly_reference_only(self):
        response = self.client.get("/api/claims/references")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "reference_only")
        self.assertEqual(payload["assessment_status"], "not_assessed")
        self.assertEqual(payload["references"][0]["id"], "fssai_advertising_claims_regulations_2018")
        self.assertTrue(payload["references"][0]["limitations"])

    def test_ask_uses_grounded_sources_and_suggestions_for_current_questions(self):
        grounded = {
            "status": "grounded",
            "answer": "Current public guidance describes sodium as a mineral found in salt.",
            "sources": [{
                "id": "google-search:https://www.who.int/example",
                "title": "WHO sodium guidance",
                "official_url": "https://www.who.int/example",
                "source_quality": "official_or_scientific_reference",
                "verification_status": "returned_by_google_search_not_independently_reviewed",
            }],
            "search_suggestions": '<div class="suggestions">Google Search</div>',
        }
        with patch.object(backend, "ground_with_google_search", return_value=grounded) as search:
            response = self.client.post("/api/ask", json={
                "question": "What is the latest sodium guidance?",
                "label": {"nutrition": {"per_serving": [{"nutrient": "Sodium", "amount": "120 mg"}], "per_100g": [], "percent_rda": []}},
            })
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["grounding_status"], "grounded")
        self.assertEqual(payload["search_suggestions"], grounded["search_suggestions"])
        self.assertEqual(payload["grounded_source_references"], grounded["sources"])
        self.assertIn("nutrition.per_serving.0", payload["evidence_paths"])
        self.assertEqual(search.call_args.args[1], "nutrition")

    def test_claim_research_is_reference_only_and_never_makes_a_verdict(self):
        grounded = {
            "status": "grounded", "answer": "The official source describes claim criteria.",
            "sources": [{"id": "google-search:https://fssai.gov.in/example", "title": "FSSAI", "official_url": "https://fssai.gov.in/example"}],
            "search_suggestions": '<div>Search</div>',
        }
        with patch.object(backend, "ground_with_google_search", return_value=grounded):
            response = self.client.post("/api/claims/research", json={"claims": ["No added sugar"]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["assessment_status"], "not_assessed")
        self.assertEqual(response.json()["source_references"], grounded["sources"])

    def test_claim_research_validates_claim_input_before_search(self):
        response = self.client.post("/api/claims/research", json={"claims": [" "]})
        self.assertEqual(response.status_code, 400)

    def test_unresolved_ingredient_uses_search_as_supplement_without_changing_match_status(self):
        grounded = {
            "status": "grounded", "answer": "General reference context for the requested term.",
            "sources": [{"id": "google-search:https://www.fao.org/example", "title": "FAO", "official_url": "https://www.fao.org/example"}],
            "search_suggestions": "<div>Search</div>",
            "grounding_metadata": {"web_search_queries": ["label term"], "grounding_supports": []},
        }
        with patch.object(backend, "ground_with_google_search", return_value=grounded) as search:
            response = self.client.post("/api/understand", json={"ingredients": ["Rare label term"]})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["known_ingredients"], 0)
        self.assertEqual(payload["ingredient_explanations"][0]["status"], "not_in_database")
        self.assertEqual(payload["grounded_guidance"][0]["sources"], grounded["sources"])
        self.assertEqual(search.call_args.args[1], "ingredient")

    def test_unmatched_nutrition_term_uses_grounding_without_changing_extraction(self):
        grounded = {
            "status": "grounded", "answer": "Reference context only.",
            "sources": [{"id": "google-search:https://www.who.int/example", "title": "WHO", "official_url": "https://www.who.int/example"}],
            "search_suggestions": "<div>Search</div>", "grounding_metadata": {"web_search_queries": [], "grounding_supports": []},
        }
        nutrition = {"per_serving": [{"nutrient": "Trace X", "amount": "1 mg"}], "per_100g": [], "percent_rda": []}
        with patch.object(backend, "ground_with_google_search", return_value=grounded):
            response = self.client.post("/api/nutrition/understand", json={"nutrition": nutrition})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["nutrition_explanations"][0]["status"], "not_in_catalogue")
        self.assertEqual(payload["nutrition_explanations"][0]["label_value"]["amount"], "1 mg")
        self.assertEqual(payload["grounded_guidance"][0]["answer"], "Reference context only.")

    def test_search_grounding_has_a_separate_rate_limit(self):
        with patch.object(backend, "GOOGLE_SEARCH_RATE_LIMIT", 1):
            first = self.client.post("/api/claims/research", json={"claims": ["No added sugar"]})
            second = self.client.post("/api/claims/research", json={"claims": ["Low sodium"]})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)

    def test_question_topic_selects_a_restricted_grounding_source_policy(self):
        self.assertEqual(backend.grounding_category_for_question("What is the latest sodium guidance?"), "nutrition")
        self.assertEqual(backend.grounding_category_for_question("Is INS 330 permitted?"), "claims")
        self.assertEqual(backend.grounding_category_for_question("Explain an ingredient allergen"), "ingredient")
        self.assertEqual(backend.grounding_category_for_question("What is an emulsifier?"), "additive")

    def test_json_api_body_limit_is_enforced_before_endpoint_parsing(self):
        oversized = {"ingredients": ["x" * 270_000]}
        response = self.client.post("/api/understand", json=oversized)
        self.assertEqual(response.status_code, 413)

    def test_ingredient_request_limits_reject_unbounded_lists_and_entries(self):
        too_many = self.client.post(
            "/api/understand",
            json={"ingredients": ["salt"] * (backend.MAX_UNDERSTAND_INGREDIENTS + 1)},
        )
        too_long = self.client.post(
            "/api/understand",
            json={"ingredients": ["x" * (backend.MAX_UNDERSTAND_INGREDIENT_LENGTH + 1)]},
        )
        self.assertEqual(too_many.status_code, 400)
        self.assertEqual(too_long.status_code, 400)

    def test_configured_cors_origins_are_explicit_and_reject_wildcards(self):
        with patch.dict(os.environ, {"LABEL_LENS_CORS_ORIGINS": "https://app.example, *, http://localhost:4173/"}):
            self.assertEqual(
                backend.configured_cors_origins(),
                ["https://app.example", "http://localhost:4173"],
            )

    def test_ocr_validator_accepts_the_existing_extraction_shape(self):
        extraction = {
            "product_name": "Example",
            "ingredients": {"raw_text": "Salt", "items": ["Salt"]},
            "allergens": {"declared_contains": [], "may_contain": [], "raw_text": None},
            "nutrition": {
                "serving_size": None,
                "servings_per_pack": None,
                "per_100g": [{"nutrient": "Energy (kcal)", "amount": "10"}],
                "per_serving": [],
                "percent_rda": [],
            },
            "other_label_information": {"other_text": []},
            "uncertain_fields": [],
        }
        self.assertEqual(validate_extraction(extraction), [])

    def test_ocr_validator_rejects_missing_sections_and_wrong_container_types(self):
        self.assertIn("The extracted response must be a JSON object.", validate_extraction([]))
        errors = validate_extraction({
            "ingredients": {"items": "not a list"},
            "nutrition": {"per_serving": "not a list"},
        })
        self.assertIn("Missing section: other_label_information", errors)
        self.assertIn("Invalid nutrition field: per_serving", errors)

    def test_ocr_validator_keeps_legacy_shape_and_accepts_optional_claim_and_licence_fields(self):
        legacy = {
            "product_name": "Example",
            "ingredients": {"raw_text": "Salt", "items": ["Salt"]},
            "allergens": {"declared_contains": [], "may_contain": [], "raw_text": None},
            "nutrition": {"serving_size": None, "servings_per_pack": None, "per_100g": [], "per_serving": [], "percent_rda": []},
            "other_label_information": {"other_text": []},
            "uncertain_fields": [],
        }
        current = {
            **legacy,
            "front_of_pack_claims": ["No added sugar"],
            "other_label_information": {
                "other_text": [], "fssai_license_number": "12345678901234",
                "fssai_license_numbers": ["12345678901234"],
            },
        }
        malformed = {
            **current,
            "front_of_pack_claims": "No added sugar",
            "other_label_information": {**current["other_label_information"], "fssai_license_numbers": "not a list"},
        }

        self.assertEqual(validate_extraction(legacy), [])
        self.assertEqual(validate_extraction(current), [])
        self.assertIn("front_of_pack_claims must be a list of strings.", validate_extraction(malformed))
        self.assertIn("fssai_license_numbers must be a list of strings.", validate_extraction(malformed))


if __name__ == "__main__":
    unittest.main()
