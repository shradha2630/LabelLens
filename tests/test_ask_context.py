"""Question-focused Ask evidence selection tests; no API or Gemini dependency."""

import unittest

from knowledge.services.ask_context import asks_general_nutrition_explanation, select_label_evidence


class AskContextSelectionTests(unittest.TestCase):
    def test_general_and_fact_question_intents_are_distinguished(self):
        self.assertTrue(asks_general_nutrition_explanation(
            "What is the difference between total sugars and added sugars?"
        ))
        self.assertTrue(asks_general_nutrition_explanation("Explain sodium"))
        self.assertFalse(asks_general_nutrition_explanation("How much sodium is listed per serving?"))
        self.assertTrue(asks_general_nutrition_explanation("What does the sodium value mean?"))

    def test_sugar_difference_question_selects_both_printed_rows_for_combined_answer(self):
        selected = select_label_evidence(
            "What is the difference between total sugars and added sugars?",
            {"nutrition": {
                "per_serving": [
                    {"nutrient": "Total Sugars", "amount": "12 g"},
                    {"nutrient": "Added Sugars", "amount": "5 g"},
                ],
                "per_100g": [], "percent_rda": [],
            }},
        )

        self.assertTrue(selected["asks_general_explanation"])
        rows = [item for item in selected["label_evidence"] if item["path"].startswith("nutrition.per_serving.")]
        self.assertEqual([item["path"] for item in rows], ["nutrition.per_serving.0", "nutrition.per_serving.1"])
        self.assertEqual([item["value"]["amount"] for item in rows], ["12 g", "5 g"])

    def test_large_label_keeps_only_requested_nutrition_value_and_original_path(self):
        label = {
            "ingredients": {"raw_text": "x" * 50000, "items": ["unrelated " + "x" * 500 for _ in range(50)]},
            "nutrition": {
                "per_serving": [
                    {"nutrient": "Energy (kcal)", "amount": "42 kcal"},
                    {"nutrient": "Sodium", "amount": "120 mg"},
                ],
                "per_100g": [],
                "percent_rda": [],
            },
            "other_label_information": {"other_text": ["z" * 1000 for _ in range(30)]},
        }

        selected = select_label_evidence("How much sodium per serving?", label)

        self.assertTrue(selected["has_relevant_value"])
        self.assertIn({
            "path": "nutrition.per_serving.1",
            "value": {"nutrient": "Sodium", "amount": "120 mg"},
            "state": "extracted",
        }, selected["label_evidence"])
        nutrition = [item for item in selected["label_evidence"] if item["path"].startswith("nutrition.per_serving.")]
        self.assertEqual([item["path"] for item in nutrition], ["nutrition.per_serving.1"])
        self.assertEqual(selected["nutrition_for_knowledge"]["per_serving"], [{"nutrient": "Sodium", "amount": "120 mg"}])
        self.assertNotIn("ingredients.raw_text", [item["path"] for item in selected["label_evidence"]])

    def test_nutrition_question_does_not_pull_matching_ingredient_synonym(self):
        selected = select_label_evidence(
            "How much sodium is in a serving?",
            {
                "ingredients": {"items": ["salt", "sodium benzoate"]},
                "nutrition": {
                    "per_serving": [{"nutrient": "Sodium", "amount": "25 mg"}],
                    "per_100g": [], "percent_rda": [],
                },
            },
        )

        paths = [item["path"] for item in selected["label_evidence"]]
        self.assertNotIn("ingredients.items.0", paths)
        self.assertIn("nutrition.per_serving.0", paths)

    def test_string_nutrition_rows_remain_selectable_with_original_paths(self):
        selected = select_label_evidence(
            "What is the sodium value per 100g?",
            {"nutrition": {"per_100g": ["Energy", "Sodium"], "per_serving": [], "percent_rda": []}},
        )

        self.assertIn({"path": "nutrition.per_100g.1", "value": "Sodium", "state": "extracted"}, selected["label_evidence"])

    def test_long_ingredient_list_selects_matching_entry_without_claiming_completeness(self):
        ingredients = [f"ingredientcode{index:03d} " + "x" * 600 for index in range(80)]
        selected = select_label_evidence(
            "What is ingredientcode079?",
            {"ingredients": {"raw_text": "; ".join(ingredients), "items": ingredients}},
        )

        self.assertEqual(selected["ingredient_names_for_knowledge"], [ingredients[79]])
        self.assertEqual(
            [item["path"] for item in selected["label_evidence"] if item["path"].startswith("ingredients.")],
            ["ingredients.items.79"],
        )
        self.assertFalse(selected["selection"]["ingredients_complete"])

    def test_all_ingredients_question_preserves_complete_list_for_budget_check(self):
        ingredients = ["ingredient " + "x" * 500 for _ in range(80)]
        selected = select_label_evidence("List all ingredients", {"ingredients": {"items": ingredients}})

        self.assertTrue(selected["has_relevant_value"])
        self.assertEqual(len(selected["ingredient_names_for_knowledge"]), 80)
        self.assertTrue(selected["selection"]["ingredients_complete"])

    def test_missing_requested_nutrition_is_not_reported_as_zero_or_present(self):
        selected = select_label_evidence(
            "How much sugar is listed per serving?",
            {"nutrition": {"per_serving": [], "per_100g": [], "percent_rda": []}},
        )

        self.assertFalse(selected["has_relevant_value"])
        self.assertEqual(selected["allowed_label_paths"], [])
        self.assertTrue(any(item["state"] == "not_extracted" for item in selected["label_evidence"]))

    def test_uncertainty_is_preserved_for_selected_value(self):
        selected = select_label_evidence(
            "How much sodium is listed per serving?",
            {
                "nutrition": {
                    "per_serving": [{"nutrient": "Sodium", "amount": "120 mg"}],
                    "per_100g": [], "percent_rda": [],
                },
                "uncertain_fields": ["nutrition.per_serving.0"],
            },
        )

        row = next(item for item in selected["label_evidence"] if item["path"] == "nutrition.per_serving.0")
        self.assertEqual(row["value"]["amount"], "120 mg")
        self.assertEqual(row["state"], "uncertain")
        self.assertIn("nutrition.per_serving.0", selected["allowed_label_paths"])


if __name__ == "__main__":
    unittest.main()
