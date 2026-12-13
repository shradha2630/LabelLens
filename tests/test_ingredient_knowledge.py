import unittest

from knowledge.services.ingredient_knowledge import explain_ingredient


class IngredientKnowledgeTests(unittest.TestCase):
    def test_ordinary_ingredients_and_indian_aliases_are_recognized(self):
        for wording, canonical in [
            ("sugar", "sugar"),
            ("Salt", "salt"),
            ("maida", "refined wheat flour"),
            ("atta", "wheat flour (atta)"),
            ("suji", "semolina"),
        ]:
            with self.subTest(wording=wording):
                explanation = explain_ingredient(wording)
                self.assertEqual(explanation["status"], "known")
                self.assertEqual(explanation["recognition_state"], "recognized")
                self.assertEqual(explanation["canonical_name"], canonical)
                self.assertEqual(explanation["input"], wording)

    def test_parenthetical_synonym_can_match_without_replacing_original_wording(self):
        explanation = explain_ingredient("Wheat flour (atta)")

        self.assertEqual(explanation["status"], "known")
        self.assertEqual(explanation["canonical_name"], "wheat flour (atta)")
        self.assertEqual(explanation["input"], "Wheat flour (atta)")

    def test_conflicting_parenthetical_terms_remain_ambiguous(self):
        explanation = explain_ingredient("sugar (salt)")

        self.assertEqual(explanation["status"], "ambiguous")
        self.assertEqual(explanation["recognition_state"], "ambiguous")
        self.assertIsNone(explanation.get("canonical_name"))
        self.assertEqual(set(explanation["suggestions"]), {"sugar", "salt"})

    def test_close_ocr_spelling_is_suggested_but_never_auto_matched(self):
        explanation = explain_ingredient("suggar")

        self.assertEqual(explanation["status"], "ambiguous")
        self.assertEqual(explanation["recognition_state"], "ambiguous")
        self.assertIsNone(explanation.get("canonical_name"))
        self.assertIn("sugar", explanation["suggestions"])

    def test_unknown_ingredient_is_not_guessed(self):
        explanation = explain_ingredient("mystery botanical extract")

        self.assertEqual(explanation["status"], "not_in_database")
        self.assertEqual(explanation["recognition_state"], "not_yet_covered")
        self.assertIsNone(explanation.get("canonical_name"))
        self.assertEqual(explanation["source_references"] if "source_references" in explanation else [], [])

    def test_recognized_ingredient_has_only_registered_scoped_sources(self):
        explanation = explain_ingredient("maida")
        references = explanation["source_references"]

        self.assertTrue(references)
        self.assertTrue(all(reference.get("id") and reference.get("scope") for reference in references))
        self.assertTrue(all(reference.get("official_url", "").startswith("https://") for reference in references))
        self.assertIn("fssai_cereal_standards_chapter_2_4", {reference["id"] for reference in references})


if __name__ == "__main__":
    unittest.main()
