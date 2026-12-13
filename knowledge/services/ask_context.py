"""Question-focused selection of scan evidence for grounded Ask requests."""

import re


_WORD_PATTERN = re.compile(r"[^\W_]+", re.UNICODE)
_STOP_WORDS = {
    "a", "about", "an", "and", "are", "as", "at", "be", "been", "can",
    "could", "do", "does", "for", "from", "give", "has", "have", "how",
    "i", "in", "is", "it", "its", "me", "of", "on", "or", "please",
    "show", "tell", "that", "the", "there", "this", "to", "what", "when",
    "where", "which", "who", "why", "with", "would", "you", "your",
    "label", "product", "scan", "value", "values", "listed", "printed",
    "say", "says", "mean", "means", "used", "use",
}
_TOKEN_SYNONYMS = {
    "calorie": "energy", "calories": "energy", "kcal": "energy",
    "carb": "carbohydrate", "carbs": "carbohydrate",
    "sugar": "sugar", "sugars": "sugar",
    "salt": "sodium", "sodium": "sodium",
    "allergies": "allergen", "allergy": "allergen", "allergens": "allergen",
    "additives": "additive", "ingredients": "ingredient",
    "servings": "serving", "portions": "serving", "portion": "serving",
}
_NUTRIENT_TOKENS = {
    "energy", "protein", "carbohydrate", "sugar", "fat", "sodium",
    "fibre", "fiber", "cholesterol", "calcium", "iron", "vitamin",
    "nutrient", "nutrition", "rda",
}
_GENERIC_NUTRIENT_TOKENS = {"nutrient", "nutrition", "rda"}
_INGREDIENT_TOKENS = {"ingredient", "additive", "ins"}
_ALLERGEN_TOKENS = {"allergen", "contain", "free"}
_PACKAGE_FIELDS = {
    "net_weight": {"net", "weight"},
    "manufacturer": {"manufacturer", "manufacture", "made"},
    "marketed_by": {"marketed", "marketer"},
    "manufacturing_date": {"manufacturing", "manufacture", "date"},
    "expiry_date": {"expiry", "expiration", "date", "best", "before"},
    "mrp": {"mrp", "price", "cost"},
    "storage_instructions": {"storage", "store", "keep", "instruction"},
    "other_text": {"claim", "claims", "text", "package", "packaging"},
}
_BASIS_FIELDS = {
    "per_100g": {"100g", "100gm", "100gram", "100grams", "hundred"},
    "per_serving": {"serving", "portion"},
    "percent_rda": {"rda", "percent", "percentage", "daily"},
}
_GENERAL_EXPLANATION_CUES = {
    "compare", "comparison", "difference", "different", "differ", "define",
    "definition", "explain", "meaning", "mean", "means", "role", "function", "why",
    "benefit", "benefits", "healthy", "health", "safe", "safety", "harm",
    "harmful", "risk", "risks", "cause", "causes", "effect", "effects",
}
_FACT_REQUEST_CUES = {
    "amount", "value", "values", "listed", "printed", "show", "shows",
    "per", "serving", "portion", "100g", "100gm", "100gram", "100grams",
}


def asks_general_nutrition_explanation(question: str) -> bool:
    """Identify explanation requests without treating amount questions as definitions."""
    raw_tokens = {token.casefold() for token in _WORD_PATTERN.findall(question or "")}
    if raw_tokens & _GENERAL_EXPLANATION_CUES:
        return True
    # “What is sodium?” asks for an explanation; “what is the sodium value?”
    # is a label fact question.
    return {"what", "is"}.issubset(raw_tokens) and not raw_tokens.intersection(_FACT_REQUEST_CUES)


def _tokens(value):
    if not isinstance(value, str):
        return set()
    result = set()
    for raw in _WORD_PATTERN.findall(value.casefold()):
        token = _TOKEN_SYNONYMS.get(raw, raw)
        if token.endswith("s") and len(token) > 4 and token not in {"status"}:
            token = token[:-1]
        if token and token not in _STOP_WORDS:
            result.add(token)
    return result


def _value_is_present(value):
    return value is not None and value != "" and value != []


def _is_uncertain(path, uncertain_fields):
    normalized_path = path.casefold().replace("_", ".")
    for field in uncertain_fields:
        if not isinstance(field, str):
            continue
        normalized_field = field.casefold().replace("_", ".")
        if (
            normalized_path == normalized_field
            or normalized_path.startswith(f"{normalized_field}.")
            or normalized_field.startswith(f"{normalized_path}.")
        ):
            return True
    return False


def _evidence(path, value, uncertain_fields):
    uncertain = _is_uncertain(path, uncertain_fields)
    return {
        "path": path,
        "value": value,
        "state": "uncertain" if uncertain else "extracted" if _value_is_present(value) else "not_extracted",
    }


def select_label_evidence(question: str, extraction: dict) -> dict:
    """Select whole evidence values relevant to a question; never slice values.

    For partial lists, the selection metadata records that the list is incomplete.
    Containment questions include the complete ingredient list when no positive
    exact entry is found, so an omitted entry is never treated as evidence of
    absence. The caller must enforce its context byte/character budget.
    """
    if not isinstance(extraction, dict):
        extraction = {}

    question_tokens = _tokens(question)
    raw_question_tokens = {token.casefold() for token in _WORD_PATTERN.findall(question.casefold())}
    general_explanation_requested = asks_general_nutrition_explanation(question)
    uncertain_fields = extraction.get("uncertain_fields")
    if not isinstance(uncertain_fields, list):
        uncertain_fields = []

    ingredients = extraction.get("ingredients")
    ingredients = ingredients if isinstance(ingredients, dict) else {}
    ingredient_items = ingredients.get("items")
    ingredient_items = ingredient_items if isinstance(ingredient_items, list) else []
    ingredient_text = ingredients.get("raw_text")

    allergens = extraction.get("allergens")
    allergens = allergens if isinstance(allergens, dict) else {}
    nutrition = extraction.get("nutrition")
    nutrition = nutrition if isinstance(nutrition, dict) else {}
    other = extraction.get("other_label_information")
    other = other if isinstance(other, dict) else {}

    has_ingredient_items = "ingredient" in question_tokens or "additive" in question_tokens or "ins" in question_tokens
    asks_all_ingredients = has_ingredient_items and not (question_tokens - _INGREDIENT_TOKENS)
    asks_broad_ingredients = asks_all_ingredients or any(
        re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", question.casefold())
        for phrase in ("what is in", "what's in", "what are the ingredients", "list the ingredients", "all ingredients")
    )
    asks_containment = bool(raw_question_tokens & {"contain", "contains", "containing", "include", "includes", "free"})
    asks_allergens = bool(question_tokens & _ALLERGEN_TOKENS) or asks_containment

    explicit_ingredient_question = bool(question_tokens & {"ingredient", "additive", "ins"})
    preliminary_nutrition_question = bool(question_tokens & _NUTRIENT_TOKENS) or (
        {"serving", "size"}.issubset(question_tokens)
    )
    matching_ingredient_indices = [
        index for index, item in enumerate(ingredient_items)
        if isinstance(item, str) and question_tokens.intersection(_tokens(item))
    ]
    if preliminary_nutrition_question and not explicit_ingredient_question and not asks_containment:
        matching_ingredient_indices = []
    elif matching_ingredient_indices and not explicit_ingredient_question and not asks_containment:
        # Prefer the strongest token match so a common word such as "acid"
        # does not pull every acid-bearing ingredient into the question.
        scores = {
            index: len(question_tokens.intersection(_tokens(ingredient_items[index])))
            for index in matching_ingredient_indices
        }
        best_score = max(scores.values())
        matching_ingredient_indices = [index for index in matching_ingredient_indices if scores[index] == best_score]
    asks_ingredient_knowledge = bool(matching_ingredient_indices)
    include_ingredients = asks_broad_ingredients or asks_containment or asks_ingredient_knowledge

    nutrition_row_fields = ("per_100g", "per_serving", "percent_rda")
    nutrition_rows = {
        field: nutrition.get(field) if isinstance(nutrition.get(field), list) else []
        for field in nutrition_row_fields
    }
    question_is_nutrition = bool(question_tokens & _NUTRIENT_TOKENS)
    if {"serving", "size"}.issubset(question_tokens):
        question_is_nutrition = True
    if not question_is_nutrition:
        question_is_nutrition = any(
            question_tokens.intersection(_tokens(
                row.get("nutrient", "") if isinstance(row, dict) else row
            ))
            for rows in nutrition_rows.values()
            for row in rows if isinstance(row, (dict, str))
        )
    include_nutrition = question_is_nutrition
    requested_basis = {
        field for field, terms in _BASIS_FIELDS.items()
        if question_tokens.intersection(terms)
    }
    if include_nutrition and not requested_basis:
        requested_basis = set(nutrition_row_fields)

    question_is_package = any(
        question_tokens.intersection(terms)
        for terms in _PACKAGE_FIELDS.values()
    )
    question_is_product_name = bool(question_tokens & {"name", "brand"})
    if not any((include_ingredients, asks_allergens, include_nutrition, question_is_package, question_is_product_name)) and not general_explanation_requested:
        # Unknown/broad questions get a complete evidence selection if it fits.
        asks_broad_ingredients = True
        asks_allergens = True
        include_ingredients = True
        include_nutrition = True
        requested_basis = set(nutrition_row_fields)
        question_is_package = True
        question_is_product_name = True

    evidence = []
    add = lambda path, value: evidence.append(_evidence(path, value, uncertain_fields))
    product_name = extraction.get("product_name")
    if question_is_product_name:
        add("product_name", product_name)

    if include_ingredients:
        if asks_broad_ingredients:
            add("ingredients.raw_text", ingredient_text)
            if isinstance(ingredients.get("items"), list):
                for index, item in enumerate(ingredient_items):
                    add(f"ingredients.items.{index}", item)
            elif not isinstance(ingredients.get("items"), list):
                add("ingredients.items", None)
            ingredients_complete = True
        elif asks_containment:
            if matching_ingredient_indices:
                for index in matching_ingredient_indices:
                    add(f"ingredients.items.{index}", ingredient_items[index])
                ingredients_complete = False
            else:
                add("ingredients.raw_text", ingredient_text)
                for index, item in enumerate(ingredient_items):
                    add(f"ingredients.items.{index}", item)
                ingredients_complete = True
        else:
            for index in matching_ingredient_indices:
                add(f"ingredients.items.{index}", ingredient_items[index])
            ingredients_complete = False
    else:
        ingredients_complete = False

    if asks_allergens:
        for field in ("declared_contains", "may_contain", "raw_text"):
            add(f"allergens.{field}", allergens.get(field))

    selected_nutrition = {}
    if include_nutrition:
        for field in ("serving_size", "servings_per_pack"):
            value = nutrition.get(field)
            selected_nutrition[field] = value
            add(f"nutrition.{field}", value)

        nutrient_terms = question_tokens - _GENERIC_NUTRIENT_TOKENS - {
            "serving", "portion", "percent", "percentage", "daily", "per",
            "100g", "100gm", "100gram", "100grams", "hundred",
        }
        for field in nutrition_row_fields:
            if field not in requested_basis:
                continue
            rows = nutrition_rows[field]
            matched = []
            if nutrient_terms:
                matched = [
                    index for index, row in enumerate(rows)
                    if isinstance(row, (dict, str)) and nutrient_terms.intersection(_tokens(
                        row.get("nutrient", "") if isinstance(row, dict) else row
                    ))
                ]
            selected_indices = matched if matched else list(range(len(rows))) if not nutrient_terms else []
            selected_rows = []
            for index in selected_indices:
                row = rows[index]
                selected_rows.append((index, row))
                add(f"nutrition.{field}.{index}", row)
            if not selected_indices and not rows:
                add(f"nutrition.{field}", None)
            selected_nutrition[field] = [row for _, row in selected_rows]
        nutrition_complete = requested_basis == set(nutrition_row_fields)
    else:
        nutrition_complete = False

    selected_other = {}
    if question_is_package:
        package_terms = question_tokens - {"package", "packaging", "label", "text", "details"}
        for key, value in other.items():
            key_terms = _tokens(key)
            if not package_terms or package_terms.intersection(key_terms):
                selected_other[key] = value
                add(f"other_label_information.{key}", value)

    nonempty_group_paths = {
        "ingredients": any(item["path"].startswith("ingredients.") and item["state"] != "not_extracted" for item in evidence),
        "allergens": any(item["path"].startswith("allergens.") and item["state"] != "not_extracted" for item in evidence),
        "nutrition": any(item["path"].startswith("nutrition.") and item["state"] != "not_extracted" for item in evidence),
        "packaging": any(item["path"].startswith("other_label_information.") and item["state"] != "not_extracted" for item in evidence),
        "product_name": any(item["path"] == "product_name" and item["state"] != "not_extracted" for item in evidence),
    }
    relevant_groups = {
        name for name, selected in (
            ("ingredients", include_ingredients),
            ("allergens", asks_allergens),
            ("nutrition", include_nutrition),
            ("packaging", question_is_package),
            ("product_name", question_is_product_name),
        ) if selected
    }
    has_relevant_value = any(nonempty_group_paths.get(group, False) for group in relevant_groups)

    selection_notes = []
    if include_ingredients and not ingredients_complete:
        selection_notes.append("Ingredient entries are a question-matched subset, not the full list; do not infer absence from omitted entries.")
    if include_nutrition and not nutrition_complete:
        selection_notes.append("Only the requested nutrition row groups are included; omitted groups are not evidence of absence.")
    if not has_relevant_value:
        selection_notes.append("No non-missing extracted values were selected for the requested evidence groups.")

    return {
        "label_evidence": evidence,
        "nutrition_for_knowledge": selected_nutrition,
        "ingredient_names_for_knowledge": [
            ingredient_items[index] for index in range(len(ingredient_items))
            if any(item["path"] == f"ingredients.items.{index}" and item["state"] != "not_extracted" for item in evidence)
            and isinstance(ingredient_items[index], str)
        ],
        "selection": {
            "ingredients_complete": ingredients_complete,
            "nutrition_complete": nutrition_complete,
            "allergen_declarations_included": asks_allergens,
            "packaging_fields_included": sorted(selected_other),
            "notes": selection_notes,
        },
        "has_relevant_value": has_relevant_value,
        "asks_general_explanation": general_explanation_requested,
        "allowed_label_paths": [
            item["path"] for item in evidence
            if item["state"] in {"extracted", "uncertain"}
        ],
    }
