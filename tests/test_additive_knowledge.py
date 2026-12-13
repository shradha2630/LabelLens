import unittest

from knowledge.services.additive_knowledge import explain_additives


class DemoAdditiveCatalogueTests(unittest.TestCase):
    def test_demo_ins_codes_resolve_to_explanations_and_registered_sources(self):
        inputs = ["INS 422", "INS 330", "INS 202", "INS 223", "INS 102"]
        explanations = explain_additives(inputs)

        self.assertEqual([item["canonical_name"] for item in explanations], [
            "Glycerol", "Citric acid", "Potassium sorbate", "Sodium metabisulphite", "Tartrazine"
        ])
        self.assertEqual(explanations[0]["functional_categories"], ["humectant"])
        self.assertIn("retain moisture", explanations[0]["what_it_does"])
        self.assertIn("acidity regulator", explanations[1]["functional_categories"])
        self.assertIn("certain yeasts and moulds", explanations[2]["what_it_does"])
        self.assertIn("preservative", explanations[3]["functional_categories"])
        self.assertIn("antioxidant", explanations[3]["functional_categories"])
        self.assertTrue(any("sulphite-sensitive" in text for text in explanations[3]["considerations"]))
        self.assertIn("colour", explanations[4]["functional_categories"])
        self.assertIn("synthetic food colour", explanations[4]["what_it_does"])
        self.assertTrue(all(item["source_references"] for item in explanations))
        self.assertTrue(all(source.get("official_url", "").startswith("https://")
                            for item in explanations for source in item["source_references"]))

    def test_demo_raising_agent_subtypes_resolve_without_dropping_roman_suffixes(self):
        explanations = explain_additives(["Raising agents [INS 450(i), INS 450(vii), INS 503(ii)]"])
        self.assertEqual([(item["ins_number"], item["canonical_name"]) for item in explanations], [
            ("450(i)", "Disodium diphosphate"),
            ("450(vii)", "Calcium dihydrogen diphosphate"),
            ("503(ii)", "Ammonium hydrogen carbonate"),
        ])
        self.assertTrue(all(item["status"] == "known" and item["source_references"] for item in explanations))


if __name__ == "__main__":
    unittest.main()
