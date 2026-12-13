import unittest
from unittest.mock import patch

from knowledge.services import nutrition_knowledge as service


class NutritionKnowledgeTests(unittest.TestCase):
    def test_exact_label_name_returns_guidance_and_registered_sources(self):
        result = service.explain_nutrition({
            "per_serving": [{"nutrient": " Energy (kcal) ", "amount": "42 kcal"}],
        })

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["status"], "known")
        self.assertEqual(result[0]["canonical_name"], "Energy")
        self.assertEqual(result[0]["label_value"]["amount"], "42 kcal")
        self.assertTrue(result[0]["explanation"])
        self.assertGreaterEqual(len(result[0]["source_references"]), 1)
        self.assertTrue(all(source.get("id") for source in result[0]["source_references"]))
        self.assertTrue(all(source.get("scope") for source in result[0]["source_references"]))

    def test_exact_bambino_panel_variants_resolve_without_rewriting_the_label(self):
        labels = ["Proteins (g)", "Total Carbohydrates (g)", "Total Sugar (g)", "Added Sugar (g)"]
        result = service.explain_nutrition({
            "per_100g": [{"nutrient": label, "amount": "1 g"} for label in labels],
        })

        self.assertEqual([item["status"] for item in result], ["known"] * len(labels))
        self.assertEqual([item["input"] for item in result], labels)
        self.assertEqual({item["canonical_name"] for item in result}, {"Protein", "Carbohydrate", "Total Sugars", "Added Sugars"})

    def test_scalar_label_guidance_uses_supported_field_mapping(self):
        result = service.explain_nutrition({"serving_size": "30 g"})

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["status"], "known")
        self.assertEqual(result[0]["canonical_name"], "Serving size")
        self.assertEqual(result[0]["label_value"], "30 g")

    def test_unknown_label_is_not_fuzzy_matched(self):
        result = service.explain_nutrition({
            "per_100g": [{"nutrient": "Protein isolate", "amount": "4 g"}],
        })

        self.assertEqual(result[0]["status"], "not_in_catalogue")
        self.assertIsNone(result[0]["canonical_name"])
        self.assertEqual(result[0]["source_references"], [])

    def test_ambiguous_exact_term_does_not_choose_an_entry(self):
        catalogue = [
            {"id": "one", "canonical_name": "Nutrient A", "aliases": ["Shared"], "recognized_label_names": [], "explanation": "A", "what_label_value_tells": "A"},
            {"id": "two", "canonical_name": "Nutrient B", "aliases": ["Shared"], "recognized_label_names": [], "explanation": "B", "what_label_value_tells": "B"},
        ]
        with patch.object(service, "load_nutrition_catalogue", return_value=catalogue), patch.object(service, "load_source_registry", return_value={}):
            result = service.explain_nutrition({"per_100g": [{"nutrient": "Shared", "amount": "1"}]})

        self.assertEqual(result[0]["status"], "ambiguous")
        self.assertIsNone(result[0]["canonical_name"])

    def test_malformed_nutrition_rows_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "per_100g must be a list"):
            service.explain_nutrition({"per_100g": "not a list"})

    def test_source_references_with_unregistered_ids_are_omitted(self):
        entry = {
            "source_references": [{"source_id": "missing", "scope": "test"}],
        }
        self.assertEqual(service.resolve_source_references(entry, {}), [])

    def test_general_sugar_guidance_resolves_both_entries_and_registered_fssai_source(self):
        guidance = service.resolve_general_nutrition_guidance(
            "What is the difference between total sugars and added sugars?"
        )

        self.assertEqual(
            {item["canonical_name"] for item in guidance},
            {"Total Sugars", "Added Sugars"},
        )
        for item in guidance:
            self.assertIn("monosaccharides", item["explanation"])
            self.assertIn("fssai_labelling_display_regulations_2020", {
                source["id"] for source in item["source_references"]
            })
            self.assertIn("Regulation 5(3)(a)(i)", str(item["source_references"]))

    def test_general_sodium_guidance_is_registered(self):
        guidance = service.resolve_general_nutrition_guidance("Explain sodium")

        self.assertEqual(len(guidance), 1)
        self.assertEqual(guidance[0]["canonical_name"], "Sodium")
        self.assertIn("different measurements", guidance[0]["explanation"])
        self.assertTrue(guidance[0]["source_references"])

    def test_unsupported_general_topic_has_no_resolved_catalogue_guidance(self):
        self.assertEqual(
            service.resolve_general_nutrition_guidance("What are the benefits of magnesium?"),
            [],
        )


if __name__ == "__main__":
    unittest.main()
