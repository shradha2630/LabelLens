
import json
import re
import unicodedata
from pathlib import Path
from difflib import get_close_matches


BASE_DIR = Path(__file__).resolve().parents[1]
DATABASE_PATH = BASE_DIR / "data" / "ingredients.json"
SOURCE_DATABASE_PATH = BASE_DIR / "data" / "sources.json"


def normalize_name(name: str) -> str:
    """Normalize ingredient names for matching."""
    name = unicodedata.normalize("NFKC", name).casefold().strip()
    name = re.sub(r"[^a-z0-9\s']", " ", name)
    name = re.sub(r"\s+", " ", name)
    return name


def load_ingredient_database() -> dict:
    """Load the curated ingredient knowledge database."""
    with open(DATABASE_PATH, "r", encoding="utf-8") as file:
        return json.load(file)


def load_source_registry() -> dict:
    """Load registered sources indexed by their stable IDs."""
    with open(SOURCE_DATABASE_PATH, "r", encoding="utf-8") as file:
        sources = json.load(file)

    return {source["id"]: source for source in sources}


def resolve_source_references(details: dict) -> list:
    """Resolve only explicitly registered references attached to an entry."""
    source_registry = load_source_registry()
    references = []

    for reference in details.get("source_refs", []):
        source = source_registry.get(reference.get("source_id"))

        if source is None:
            continue

        resolved = dict(source)
        resolved["scope"] = reference.get("scope", "")
        references.append(resolved)

    return references


def build_alias_index(database: dict) -> dict:
    """Map canonical names and aliases to canonical ingredient names."""
    index = {}

    for canonical_name, details in database.items():
        index[normalize_name(canonical_name)] = canonical_name

        for alias in details.get("aliases", []):
            index[normalize_name(alias)] = canonical_name

    return index


def explain_ingredient(ingredient_name: str) -> dict:
    """
    Explain an ingredient only when an exact canonical name
    or alias exists in the curated database.

    Unknown ingredients are never guessed.
    """
    if not ingredient_name or not ingredient_name.strip():
        return {
            "input": ingredient_name,
            "status": "unknown",
            "message": "No ingredient name was provided."
        }

    database = load_ingredient_database()
    alias_index = build_alias_index(database)

    normalized = normalize_name(ingredient_name)
    # Ingredient labels often append a parenthetical synonym or descriptor.
    # Only recognize a parenthetical form when every matched part points to
    # the same catalogue identity; never choose between conflicting names.
    lookup_terms = [normalized]
    without_parentheticals = normalize_name(re.sub(r"\([^()]*\)", " ", ingredient_name))
    if without_parentheticals and without_parentheticals != normalized:
        lookup_terms.append(without_parentheticals)
    lookup_terms.extend(
        normalize_name(part)
        for part in re.findall(r"\(([^()]*)\)", unicodedata.normalize("NFKC", ingredient_name))
        if part.strip()
    )
    matched_names = {alias_index[term] for term in lookup_terms if term in alias_index}

    if len(matched_names) > 1:
        return {
            "input": ingredient_name,
            "status": "ambiguous",
            "recognition_state": "ambiguous",
            "message": "This label wording contains terms that map to different catalogue entries; no identity was assigned.",
            "suggestions": sorted(matched_names),
        }

    canonical_name = next(iter(matched_names), None)

    if not canonical_name:
        close_terms = get_close_matches(
            normalized,
            list(alias_index.keys()),
            n=3,
            cutoff=0.9,
        )
        close_candidates = sorted({alias_index[term] for term in close_terms})
        if close_candidates:
            return {
                "input": ingredient_name,
                "status": "ambiguous",
                "recognition_state": "ambiguous",
                "message": "The wording is similar to a catalogue term, but the spelling is not an exact match. Please check the package text.",
                "suggestions": close_candidates,
            }
        return {
            "input": ingredient_name,
            "status": "not_in_database",
            "recognition_state": "not_yet_covered",
            "message": (
                "LabelLens does not have a verified explanation "
                "for this ingredient yet."
            ),
            "suggestions": [],
        }

    details = database[canonical_name]

    return {
        "input": ingredient_name,
        "canonical_name": canonical_name,
        "status": "known",
        "recognition_state": "recognized",
        "category": details["category"],
        "description": details["description"],
        "common_role": details["common_role"],
        "label_interpretation": details["label_interpretation"],
        "considerations": details.get("considerations", []),
        "source_references": resolve_source_references(details),
        "knowledge_source": "LabelLens curated ingredient database",
        "scope": "General ingredient information, not product-specific verification"
    }


def explain_ingredients(ingredient_names: list) -> list:
    """Explain a list of extracted ingredient names."""
    return [
        explain_ingredient(name)
        for name in ingredient_names
        if isinstance(name, str)
    ]
