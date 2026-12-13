"""Exact, catalogue-backed explanations for extracted nutrition labels."""

import json
import re
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]
GUIDANCE_PATH = BASE_DIR / "data" / "nutrition_guidance.json"
SOURCES_PATH = BASE_DIR / "data" / "sources.json"
_SPACE_PATTERN = re.compile(r"\s+")
_ROW_FIELDS = ("per_100g", "per_serving", "percent_rda")
_SCALAR_FIELDS = ("serving_size", "servings_per_pack")


def normalize_nutrition_term(value: str) -> str:
    """Normalize case and whitespace without erasing meaningful label text."""
    return _SPACE_PATTERN.sub(" ", value.strip().casefold())


def load_nutrition_catalogue() -> list:
    with GUIDANCE_PATH.open("r", encoding="utf-8") as file:
        return json.load(file)


def load_source_registry() -> dict:
    with SOURCES_PATH.open("r", encoding="utf-8") as file:
        sources = json.load(file)
    return {source["id"]: source for source in sources}


def build_nutrition_index(catalogue: list) -> dict:
    """Index only explicit canonical names, aliases, and recognized label names."""
    index = {}

    for entry in catalogue:
        for term in [
            entry.get("canonical_name"),
            *entry.get("aliases", []),
            *entry.get("recognized_label_names", []),
        ]:
            if not isinstance(term, str) or not term.strip():
                continue
            matches = index.setdefault(normalize_nutrition_term(term), {})
            matches.setdefault(entry["id"], entry)

    return index


def resolve_source_references(entry: dict, source_registry: dict) -> list:
    references = []
    for reference in entry.get("source_references", []):
        source = source_registry.get(reference.get("source_id"))
        if source is None:
            continue
        resolved = dict(source)
        resolved["scope"] = reference.get("scope", "")
        if reference.get("section_or_page"):
            resolved["section_or_page"] = reference["section_or_page"]
        references.append(resolved)
    return references


def resolve_general_nutrition_guidance(question: str) -> list:
    """Resolve question-matched general guidance and its registered references.

    Only catalogue entries with an explicit ``general_explanation`` are used.
    Label-field interpretation text alone is not promoted into a definition.
    """
    if not isinstance(question, str) or not question.strip():
        return []

    question_text = normalize_nutrition_term(question)
    catalogue = load_nutrition_catalogue()
    source_registry = load_source_registry()
    results = []

    for entry in catalogue:
        explanation = entry.get("general_explanation")
        if not isinstance(explanation, str) or not explanation.strip():
            continue

        terms = [
            entry.get("canonical_name"),
            *entry.get("aliases", []),
            *entry.get("recognized_label_names", []),
        ]
        matched = next((
            term for term in terms
            if isinstance(term, str)
            and re.search(
                rf"(?<![\w]){re.escape(normalize_nutrition_term(term))}(?![\w])",
                question_text,
            )
        ), None)
        if matched is None:
            continue

        sources = resolve_source_references(entry, source_registry)
        if not sources:
            # Explanations without resolved registered references are not
            # presented as sourced general knowledge.
            continue
        results.append({
            "catalogue_id": entry["id"],
            "canonical_name": entry["canonical_name"],
            "explanation": explanation.strip(),
            "interpretation_limits": entry.get("interpretation_limits", []),
            "source_references": sources,
            "verification_status": entry.get("verification_status", "not_independently_verified"),
            "reviewed_on": entry.get("reviewed_on"),
        })

    return results


def _make_explanation(path: str, label: str, value, entry: dict, sources: dict) -> dict:
    return {
        "path": path,
        "input": label,
        "label_value": value,
        "status": "known",
        "catalogue_id": entry["id"],
        "canonical_name": entry["canonical_name"],
        "kind": entry.get("kind"),
        "explanation": entry["explanation"],
        "what_label_value_tells": entry["what_label_value_tells"],
        "interpretation_limits": entry.get("interpretation_limits", []),
        "source_references": resolve_source_references(entry, sources),
        "verification_status": entry.get("verification_status", "not_independently_verified"),
        "reviewed_on": entry.get("reviewed_on"),
    }


def _make_unmatched(path: str, label: str, value, status: str, message: str) -> dict:
    return {
        "path": path,
        "input": label,
        "label_value": value,
        "status": status,
        "canonical_name": None,
        "message": message,
        "source_references": [],
    }


def explain_nutrition(nutrition: dict) -> list:
    """Explain exact catalogue matches while retaining each printed label value.

    Unknown and ambiguous entries are returned explicitly. No numeric value is
    converted, inferred, ranked, or assessed as healthy or unhealthy.
    """
    if not isinstance(nutrition, dict):
        raise ValueError("Nutrition data must be an object.")

    catalogue = load_nutrition_catalogue()
    source_registry = load_source_registry()
    index = build_nutrition_index(catalogue)
    results = []

    for field in _SCALAR_FIELDS:
        value = nutrition.get(field)
        if value is None or value == "":
            continue
        path = f"nutrition.{field}"
        guidance = next((
            entry for entry in catalogue
            if path in entry.get("supported_fields", [])
        ), None)
        if guidance is None:
            results.append(_make_unmatched(
                path, field, value, "not_in_catalogue",
                "No nutrition guidance record supports this field.",
            ))
        else:
            results.append(_make_explanation(path, field, value, guidance, source_registry))

    for field in _ROW_FIELDS:
        rows = nutrition.get(field, [])
        if rows is None:
            continue
        if not isinstance(rows, list):
            raise ValueError(f"nutrition.{field} must be a list.")

        for row_index, row in enumerate(rows):
            path = f"nutrition.{field}.{row_index}"
            if isinstance(row, str):
                label, value = row, row
            elif isinstance(row, dict):
                label = row.get("nutrient")
                value = row
            else:
                results.append(_make_unmatched(
                    path, "", row, "unrecognized",
                    "The extracted nutrition row has an unsupported structure.",
                ))
                continue

            if not isinstance(label, str) or not label.strip():
                results.append(_make_unmatched(
                    path, "", value, "unrecognized",
                    "The extracted nutrition row has no readable nutrient name.",
                ))
                continue

            matches = index.get(normalize_nutrition_term(label), {})
            if not matches:
                results.append(_make_unmatched(
                    path, label, value, "not_in_catalogue",
                    "No exact nutrition guidance record matches this label name.",
                ))
            elif len(matches) > 1:
                results.append(_make_unmatched(
                    path, label, value, "ambiguous",
                    "This exact label name maps to multiple catalogue entries.",
                ))
            else:
                entry = next(iter(matches.values()))
                results.append(_make_explanation(path, label, value, entry, source_registry))

    return results
