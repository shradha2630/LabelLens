import json
import re
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]
ADDITIVES_PATH = BASE_DIR / "data" / "additives.json"
SOURCES_PATH = BASE_DIR / "data" / "sources.json"

INS_TOKEN_PATTERN = re.compile(
    r"(?<![A-Za-z0-9])INS\s+([0-9]+(?:[a-z])?(?:\([ivx]+\))?)(?![A-Za-z0-9])",
    re.IGNORECASE,
)


def normalize_exact_term(value: str) -> str:
    """Normalize case and whitespace while preserving punctuation and suffixes."""
    return " ".join(value.strip().casefold().split())


def load_additive_catalogue() -> list:
    with open(ADDITIVES_PATH, "r", encoding="utf-8") as file:
        return json.load(file)


def load_source_registry() -> dict:
    with open(SOURCES_PATH, "r", encoding="utf-8") as file:
        sources = json.load(file)
    return {source["id"]: source for source in sources}


def build_additive_index(catalogue: list) -> dict:
    """Index only complete canonical terms, aliases, label forms, and INS forms."""
    index = {}

    def add_term(term, additive, match_type):
        if not isinstance(term, str) or not term.strip():
            return

        key = normalize_exact_term(term)
        matches = index.setdefault(key, {})
        matches.setdefault(additive["id"], {
            "additive": additive,
            "matched_by": match_type,
            "matched_term": term,
        })

    for additive in catalogue:
        add_term(f"INS {additive['ins_number']}", additive, "ins_number")
        add_term(additive["canonical_name"], additive, "canonical_name")

        for alias in additive.get("aliases", []):
            add_term(alias, additive, "alias")

        for label_name in additive.get("alternative_label_names", []):
            add_term(label_name, additive, "alternative_label_name")

    return index


def resolve_source_references(additive: dict, source_registry: dict) -> list:
    references = []

    for reference in additive.get("source_references", []):
        source = source_registry.get(reference.get("source_id"))
        if source is None:
            continue

        resolved = dict(source)
        record_url = reference.get("record_url")
        if isinstance(record_url, str) and record_url.startswith("https://"):
            resolved["record_url"] = record_url
            resolved["official_url"] = record_url
        resolved["scope"] = reference.get("scope", "")
        references.append(resolved)

    return references


def build_explanation(input_text: str, match: dict, source_registry: dict) -> dict:
    additive = match["additive"]
    return {
        "input": input_text,
        "status": "known",
        "matched_term": match["matched_term"],
        "matched_by": match["matched_by"],
        "canonical_name": additive["canonical_name"],
        "ins_number": additive["ins_number"],
        "functional_categories": additive["functional_categories"],
        "what_it_does": additive["what_it_does"],
        "why_manufacturers_use_it": additive["why_manufacturers_use_it"],
        "label_interpretation": additive["label_interpretation"],
        "considerations": additive["considerations"],
        "source_references": resolve_source_references(additive, source_registry),
        "verification_status": additive["verification_status"],
        "verified_on": additive["verified_on"],
        "indian_permission_status": "not_assessed",
        "scope": "General additive information; not a product-specific regulatory, safety, or use assessment.",
    }


def build_unidentified_code(input_text: str, matched_term: str, ins_number: str) -> dict:
    return {
        "input": input_text,
        "status": "not_in_catalogue",
        "matched_term": matched_term,
        "ins_number": ins_number,
        "canonical_name": None,
        "message": "No verified additive record exists for this exact INS identifier.",
        "source_references": [],
        "indian_permission_status": "not_assessed",
    }


def build_ambiguous_match(input_text: str, matched_term: str, match_type: str) -> dict:
    return {
        "input": input_text,
        "status": "ambiguous",
        "matched_term": matched_term,
        "matched_by": match_type,
        "canonical_name": None,
        "message": "This exact term maps to multiple catalogue entries; no additive identity was assigned.",
        "source_references": [],
        "indian_permission_status": "not_assessed",
    }


def explain_additives(label_terms: list[str]) -> list:
    """Resolve exact additive terms and explicit INS tokens without fuzzy matching."""
    catalogue = load_additive_catalogue()
    source_registry = load_source_registry()
    index = build_additive_index(catalogue)
    explanations = []

    for input_text in label_terms:
        if not isinstance(input_text, str) or not input_text.strip():
            continue

        exact_matches = index.get(normalize_exact_term(input_text))
        if exact_matches:
            if len(exact_matches) > 1:
                explanations.append(
                    build_ambiguous_match(input_text, input_text, "exact_term")
                )
            else:
                match = next(iter(exact_matches.values()))
                explanations.append(
                    build_explanation(input_text, match, source_registry)
                )
            continue

        seen_codes = set()
        for token in INS_TOKEN_PATTERN.finditer(input_text):
            ins_number = token.group(1)
            matched_term = token.group(0)
            code_key = normalize_exact_term(f"INS {ins_number}")
            if code_key in seen_codes:
                continue
            seen_codes.add(code_key)

            code_matches = index.get(code_key)
            if not code_matches:
                explanations.append(
                    build_unidentified_code(input_text, matched_term, ins_number)
                )
            elif len(code_matches) > 1:
                explanations.append(
                    build_ambiguous_match(input_text, matched_term, "ins_number")
                )
            else:
                match = next(iter(code_matches.values()))
                match = {**match, "matched_by": "ins_number", "matched_term": matched_term}
                explanations.append(
                    build_explanation(input_text, match, source_registry)
                )

    return explanations
