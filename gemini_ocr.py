
import os
import sys
import json
import time
import mimetypes
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")

if not API_KEY:
    raise ValueError("GEMINI_API_KEY missing from .env file")

client = genai.Client(api_key=API_KEY)

MODEL = "gemini-3.5-flash-lite"

MAX_ATTEMPTS = 3
RETRY_DELAYS = [2, 4]

RETRYABLE_CODES = {429, 500, 502, 503, 504}


# --------------------------------------------------
# EXTRACTION PROMPT
# --------------------------------------------------

PROMPT = """
You are the food-label extraction engine for LabelLens.

Analyze the supplied front and/or back food-packet images and extract all
visible information accurately. The back image may contain the ingredients,
nutrition, allergen and packaging details together; inspect that one image for
all of those sections rather than expecting separate close-ups.

Return ONLY valid JSON. Do not include markdown fences or explanations.

Use exactly this structure:

{
  "product_name": null,
  "ingredients": {
    "raw_text": null,
    "items": []
  },
  "allergens": {
    "declared_contains": [],
    "may_contain": [],
    "raw_text": null
  },
  "nutrition": {
    "serving_size": null,
    "servings_per_pack": null,
    "per_100g": [],
    "per_serving": [],
    "percent_rda": []
  },
  "other_label_information": {
    "net_weight": null,
    "manufacturer": null,
    "marketed_by": null,
    "packed_by": null,
    "imported_by": null,
    "manufacturing_date": null,
    "expiry_date": null,
    "best_before_date": null,
    "batch_number": null,
    "mrp": null,
    "storage_instructions": null,
    "fssai_license_number": null,
    "fssai_license_numbers": [],
    "other_text": []
  },
  "front_of_pack_claims": [],
  "uncertain_fields": []
}


RULES:

1. Extract only information visibly present in the supplied image.
2. Never guess, infer or invent missing values.
3. Preserve exact numbers, units, percentages and original wording.
4. Keep nutrition values associated with the correct nutrient and column.
5. Keep ingredients in their original order.
6. Separate declared allergens from possible cross-contact warnings.
7. If text is unclear or partially readable, use null for that field.
8. Add every unclear field to uncertain_fields.
9. If information is not visible, use null or an empty array.
   Do not mark it as uncertain merely because it is absent.
10. Do not interpret nutritional values or make health claims.
11. Do not silently correct spelling or numbers printed on the packaging.
12. Never treat an extracted value as verified merely because
    it appears in the JSON.
13. Extract wording that is visibly presented as a marketing or nutrition claim
    on the front-of-pack image into front_of_pack_claims, preserving the exact
    wording. Do not include back-label nutrition rows or infer claims. If no
    front image is supplied, return an empty list.
14. Extract an FSSAI licence/registration number only when its label and number
    are both visibly readable. Preserve every visible number as printed text
    in other_label_information.fssai_license_numbers. For compatibility, also
    copy the first readable number to fssai_license_number. Otherwise use null
    and an empty array; add the relevant field path to uncertain_fields only
    when a printed number is visible but unclear.
15. If front-of-pack claim wording is visible but not fully readable, do not
    complete or guess the phrase. Record front_of_pack_claims in
    uncertain_fields and leave the unreadable claim out of the list.
"""


# --------------------------------------------------
# RETRY HANDLING
# --------------------------------------------------

def is_retryable_error(error):
    """Check whether an API error is likely temporary."""

    code = getattr(error, "code", None)
    status = str(getattr(error, "status", "")).upper()
    message = str(error).lower()

    if code in RETRYABLE_CODES:
        return True

    if status in {
        "RESOURCE_EXHAUSTED",
        "UNAVAILABLE",
        "INTERNAL",
        "DEADLINE_EXCEEDED"
    }:
        return True

    temporary_messages = [
        "high demand",
        "temporarily unavailable",
        "service unavailable",
        "resource exhausted",
        "rate limit",
        "too many requests",
        "internal server error",
        "deadline exceeded"
    ]

    return any(term in message for term in temporary_messages)


def generate_with_retry(contents, config):
    """
    Generate content with limited retries for temporary
    Gemini service errors.
    """

    last_error = None

    for attempt in range(MAX_ATTEMPTS):
        try:
            return client.models.generate_content(
                model=MODEL,
                contents=contents,
                config=config
            )

        except Exception as error:
            last_error = error

            if not is_retryable_error(error):
                raise

            if attempt < MAX_ATTEMPTS - 1:
                delay = RETRY_DELAYS[attempt]

                print(
                    f"Gemini temporarily unavailable. "
                    f"Retrying in {delay} seconds "
                    f"(attempt {attempt + 1}/{MAX_ATTEMPTS})..."
                )

                time.sleep(delay)

    raise RuntimeError(
        "Gemini remained unavailable after "
        f"{MAX_ATTEMPTS} attempts. Last error: {last_error}"
    )


# --------------------------------------------------
# EXTRACTION VALIDATION
# --------------------------------------------------

def validate_extraction(data):
    errors = []

    if not isinstance(data, dict):
        return ["The extracted response must be a JSON object."]

    required_sections = [
        "product_name",
        "ingredients",
        "allergens",
        "nutrition",
        "other_label_information",
        "uncertain_fields"
    ]

    for section in required_sections:
        if section not in data:
            errors.append(f"Missing section: {section}")

    ingredients = data.get("ingredients")

    if not isinstance(ingredients, dict):
        errors.append("Ingredients section must be an object.")

    elif not isinstance(ingredients.get("items"), list):
        errors.append("Ingredients must be a list.")

    allergens = data.get("allergens")

    if not isinstance(allergens, dict):
        errors.append("Allergens section must be an object.")

    else:
        for field in ["declared_contains", "may_contain"]:
            if not isinstance(allergens.get(field), list):
                errors.append(f"Invalid allergen field: {field}")

    nutrition = data.get("nutrition")

    if not isinstance(nutrition, dict):
        errors.append("Nutrition section must be an object.")

    else:
        for field in ["per_100g", "per_serving", "percent_rda"]:
            if not isinstance(nutrition.get(field), list):
                errors.append(f"Invalid nutrition field: {field}")

    other_info = data.get("other_label_information")

    if not isinstance(other_info, dict):
        errors.append("Other label information must be an object.")

    if not isinstance(data.get("uncertain_fields"), list):
        errors.append("uncertain_fields must be a list.")

    # Optional additions preserve compatibility with older extraction payloads.
    if "front_of_pack_claims" in data:
        claims = data["front_of_pack_claims"]
        if not isinstance(claims, list) or not all(isinstance(claim, str) for claim in claims):
            errors.append("front_of_pack_claims must be a list of strings.")

    if isinstance(other_info, dict) and "fssai_license_number" in other_info:
        licence = other_info["fssai_license_number"]
        if licence is not None and not isinstance(licence, str):
            errors.append("fssai_license_number must be text or null.")
    if isinstance(other_info, dict) and "fssai_license_numbers" in other_info:
        licences = other_info["fssai_license_numbers"]
        if not isinstance(licences, list) or not all(isinstance(item, str) for item in licences):
            errors.append("fssai_license_numbers must be a list of strings.")

    return errors


# --------------------------------------------------
# IMAGE ANALYSIS
# --------------------------------------------------

def analyse_label(image_path):
    path = Path(image_path)

    if not path.exists():
        print(f"Image not found: {path}")
        return

    mime_type, _ = mimetypes.guess_type(path)

    if not mime_type or not mime_type.startswith("image/"):
        print("Unsupported image format.")
        return

    image_bytes = path.read_bytes()

    if not image_bytes:
        print("The image is empty.")
        return

    print(f"Sending image to Gemini using {MODEL}...")

    try:
        response = generate_with_retry(
            contents=[
                PROMPT,
                types.Part.from_bytes(
                    data=image_bytes,
                    mime_type=mime_type
                )
            ],
            config=types.GenerateContentConfig(
                temperature=0,
                response_mime_type="application/json"
            )
        )

    except Exception as error:
        print("\nGemini analysis failed:")
        print(str(error))
        return

    print("\n========== LABEL EXTRACTION ==========\n")

    try:
        extracted_data = json.loads(response.text or "")

        validation_errors = validate_extraction(extracted_data)

        if validation_errors:
            print("\nValidation warnings:")

            for error in validation_errors:
                print("-", error)

        else:
            print("\nJSON structure validated successfully.")

        print("\nExtracted data:")

        print(json.dumps(
            extracted_data,
            indent=2,
            ensure_ascii=False
        ))

        output_path = path.with_name("label_extraction.json")

        with open(output_path, "w", encoding="utf-8") as file:
            json.dump(
                extracted_data,
                file,
                indent=2,
                ensure_ascii=False
            )

        print(f"\nJSON saved to: {output_path}")

    except (json.JSONDecodeError, TypeError):
        print("Gemini returned invalid or empty JSON:")
        print(response.text)

    print("\n========== COMPLETE ==========")


if __name__ == "__main__":
    image_path = (
        sys.argv[1] if len(sys.argv) > 1
        else "label-test.jpeg"
    )

    analyse_label(image_path)
