# LabelLens OCR Evaluation Report

Use one test record per packaged-food product. Compare the extraction with the physical packet and its submitted images. Evaluate transcription only; do not treat package claims as independently verified facts.

## Status Definitions

- **Correct**: The extracted text/value matches the visible printed label, including wording, ingredient order, units, and serving basis.
- **Incorrect**: The field is present in the extraction but differs from the visible printed label.
- **Missing**: The field is clearly visible in the submitted image but is absent from the extraction.
- **Uncertain**: The packet text or extraction is unclear, ambiguous, or explicitly marked uncertain. Do not resolve ambiguity by guessing.

If a value is not visible in any submitted image or does not apply, leave Status blank and explain that in Notes. Do not record an unseen value as zero.

## Test Record

| Item | Entry |
|---|---|
| Test image identifier |  |
| Product / packet reference |  |
| Front image filename |  |
| Ingredients/allergen image filename |  |
| Nutrition/manufacturer image filename |  |
| Evaluation date |  |

### Raw API Response

Preserve the `/api/analyse` response exactly as received, before frontend normalization. The current backend returns parsed extraction JSON under `data`; it does not retain Gemini's original text response. Do not reformat, rename properties, convert types, reorder arrays, or remove nulls in this copy.

```json
Paste the exact response JSON here.
```

### Field-by-Field Comparison

For nutrition, use a separate row for every nutrient and keep `per_100g`, `per_serving`, and `percent_rda` separate. Keep the printed units and extracted types exactly as observed. Repeat rows as needed.

| Field name | Printed label value | Extracted value | Status (Correct / Incorrect / Missing / Uncertain) | Notes |
|---|---|---|---|---|
| Product name (`data.product_name`) |  |  |  |  |
| Brand (record visible wording; no dedicated brand field) |  |  |  |  |
| Ingredients, raw wording (`data.ingredients.raw_text`) |  |  |  |  |
| Ingredients, ordered entries (`data.ingredients.items`) |  |  |  |  |
| INS/additive codes (record each code and its wording) |  |  |  |  |
| Nutrition per 100 g (`data.nutrition.per_100g`, nutrient: ___) |  |  |  |  |
| Nutrition per serving (`data.nutrition.per_serving`, nutrient: ___) |  |  |  |  |
| Percent RDA (`data.nutrition.percent_rda`, nutrient: ___) |  |  |  |  |
| Serving size and unit (`data.nutrition.serving_size`) |  |  |  |  |
| Servings per pack (`data.nutrition.servings_per_pack`) |  |  |  |  |
| Declared allergens (`data.allergens.declared_contains`) |  |  |  |  |
| Cross-contact warning (`data.allergens.may_contain`) |  |  |  |  |
| Allergen wording (`data.allergens.raw_text`) |  |  |  |  |
| Vegetarian/non-vegetarian symbol or declaration (visible wording/symbol) |  |  |  | No dedicated schema field; check `other_label_information.other_text` and the raw label. |
| Manufacturer (`data.other_label_information.manufacturer`) |  |  |  |  |
| FSSAI licence information (visible wording/number) |  |  |  | No dedicated schema field; check `other_label_information.other_text` and the raw label. |
| OCR uncertainty (`data.uncertain_fields`, field: ___) |  |  |  |  |
| Visible information missing from extraction (field: ___) |  |  |  | Only mark Missing when visible in a submitted image. |

## Test Three Labels Manually

1. Select three different packaged-food products with readable labels. Prefer variety in package shape and print layout, such as a pouch, a bottle/carton, and a box or wrapper. These are test categories, not expected products or expected OCR values.
2. Create a separate test record for each product. Give each a unique image identifier and record the front, ingredients/allergen, and nutrition/manufacturer image filenames. Do not mix images from different products in one scan because `/api/analyse` treats submitted images as views of the same product.
3. Use the existing LabelLens scan flow to upload or capture the views for one product, then submit that scan. Repeat independently for the other two products.
4. In browser DevTools, open **Network**, select that scan's `POST /api/analyse` request, and copy its response JSON into the matching Raw API Response block. This is the API JSON before the frontend normalizer; avoid copying the rendered dashboard as the extraction source.
5. Compare every field against the physical packet and the exact submitted views. Mark Correct, Incorrect, Missing, or Uncertain using the definitions above. For missing/unclear values, record the observation; do not fill them with zero or infer them from another field.
6. Keep the raw response and completed comparison together for each of the three products. Evaluate transcription only; record any package claim as printed text, not as a verified claim.

## Findings Across the Three Tests

| Finding | Test image identifiers | Notes |
|---|---|---|
| Repeated correct fields |  |  |
| Repeated incorrect fields |  |  |
| Repeated missing fields |  |  |
| Repeated uncertain fields |  |  |