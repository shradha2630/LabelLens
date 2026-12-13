"""Selective, source-checked Google Search grounding for LabelLens.

Grounded results are returned only with Google-supplied grounding metadata and
at least one source allowed for the requested subject. Results are never
cached: Google's Search grounding terms limit reuse of grounded content.
"""

from urllib.parse import urlparse

from google.genai import types


MODEL = "gemini-3.5-flash-lite"

# Domain policies intentionally favour primary authorities. Search grounding
# supplements the local catalogues; it does not change local recognition or
# regulatory-verification statuses.
SOURCE_POLICIES = {
    "ingredient": {
        "authorities": ("fssai.gov.in", "fao.org", "who.int", "efsa.europa.eu", "food.gov.uk", "ncbi.nlm.nih.gov"),
        "prompt_scope": "general ingredient identity or food-science information; no product-specific safety conclusions",
    },
    "additive": {
        "authorities": ("fssai.gov.in", "fao.org", "who.int", "efsa.europa.eu", "food.gov.uk", "ncbi.nlm.nih.gov"),
        "prompt_scope": "general additive identity or food-science information; do not infer Indian permission, permitted food categories, or permitted levels from an INS number or an international source",
    },
    "nutrition": {
        "authorities": ("fssai.gov.in", "icmr.gov.in", "nin.res.in", "who.int", "fao.org", "ncbi.nlm.nih.gov", "efsa.europa.eu", "food.gov.uk"),
        "prompt_scope": "general nutrition definitions and public guidance; no personal dietary or medical advice, product rating, or health conclusion",
    },
    "ask": {
        "authorities": ("fssai.gov.in", "icmr.gov.in", "nin.res.in", "who.int", "fao.org", "ncbi.nlm.nih.gov", "efsa.europa.eu", "food.gov.uk"),
        "prompt_scope": "the user's food-label question; do not infer product-specific facts or give personal medical advice",
    },
    "claims": {
        "authorities": ("fssai.gov.in",),
        "prompt_scope": "official Indian food-label or advertising provisions only; explain source text without deciding whether a product complies",
    },
}


def _field(value, name, default=None):
    if isinstance(value, dict):
        return value.get(name, default)
    return getattr(value, name, default)


def _allowed_source_url(url, domains):
    if not isinstance(url, str) or len(url) > 2048:
        return False
    try:
        parsed = urlparse(url)
        port = parsed.port
    except ValueError:
        return False
    host = (parsed.hostname or "").casefold().rstrip(".")
    return (
        parsed.scheme == "https"
        and port in (None, 443)
        and not parsed.username
        and not parsed.password
        and any(host == domain or host.endswith(f".{domain}") for domain in domains)
    )


def _extract_grounding(response, policy):
    candidates = _field(response, "candidates", []) or []
    candidate = candidates[0] if candidates else None
    metadata = _field(candidate, "grounding_metadata") if candidate is not None else None
    if metadata is None:
        return {"status": "unverified", "answer": "", "sources": [], "search_suggestions": None, "grounding_metadata": None}

    refs = []
    seen = set()
    source_ids_by_chunk = {}
    chunks = _field(metadata, "grounding_chunks", []) or []
    for chunk_index, chunk in enumerate(chunks):
        web = _field(chunk, "web")
        url = _field(web, "uri")
        if not _allowed_source_url(url, policy["authorities"]) or url in seen:
            continue
        seen.add(url)
        host = urlparse(url).hostname or ""
        source_id = f"google-search:{url}"
        source_ids_by_chunk[chunk_index] = source_id
        host = (urlparse(url).hostname or "").casefold()
        official_domains = {"fssai.gov.in", "icmr.gov.in", "nin.res.in", "food.gov.uk"}
        quality = "official_regulatory_or_public_authority" if any(
            host == domain or host.endswith(f".{domain}") for domain in official_domains
        ) else "scientific_or_intergovernmental_reference"
        refs.append({
            "id": source_id,
            "title": _field(web, "title") or host,
            "official_url": url,
            "scope": "Google Search grounded source; relevance is limited to this response.",
            "source_quality": quality,
            "verification_status": "returned_by_google_search_not_independently_reviewed",
        })

    entry_point = _field(metadata, "search_entry_point")
    suggestions = _field(entry_point, "rendered_content") if entry_point is not None else None
    answer = _field(response, "text", "") or ""
    supports = []
    for support in (_field(metadata, "grounding_supports", []) or []):
        segment = _field(support, "segment")
        segment_text = _field(segment, "text")
        source_ids = list(dict.fromkeys(
            source_ids_by_chunk[index]
            for index in (_field(support, "grounding_chunk_indices", []) or [])
            if isinstance(index, int) and index in source_ids_by_chunk
        ))
        if isinstance(segment_text, str) and segment_text.strip() and source_ids:
            supports.append({"text": segment_text, "source_ids": source_ids})
    grounding_metadata = {
        "web_search_queries": [
            query for query in (_field(metadata, "web_search_queries", []) or [])
            if isinstance(query, str) and query.strip()
        ][:10],
        "grounding_supports": supports[:30],
    }
    if not refs or not supports or not answer.strip() or not isinstance(suggestions, str) or not suggestions.strip():
        return {"status": "insufficient_sources", "answer": "", "sources": refs, "search_suggestions": suggestions, "grounding_metadata": grounding_metadata}
    return {
        "status": "grounded", "answer": answer.strip(), "sources": refs,
        "search_suggestions": suggestions, "grounding_metadata": grounding_metadata,
    }


def ground_with_google_search(prompt, category, client, model=MODEL):
    """Run one bounded Search-grounded request; return a safe fallback on failure.

    Callers should use this only after exact local catalogue resolution fails,
    or when a user explicitly asks for current/general information.
    """
    policy = SOURCE_POLICIES.get(category)
    if policy is None or not isinstance(prompt, str) or not prompt.strip():
        return {"status": "unavailable", "answer": "", "sources": [], "search_suggestions": None, "grounding_metadata": None}
    bounded_prompt = (
        "Use Google Search only for the request below. Give a concise, carefully qualified response. "
        "Every factual statement must be supported by retrieved sources in the permitted source category. "
        "If those sources do not establish the requested information, say so. Never invent a source, URL, quote, "
        "regulatory status, nutrient value, or product fact. "
        f"Permitted scope: {policy['prompt_scope']}.\n\nREQUEST:\n{prompt[:8000]}"
    )
    try:
        response = client.models.generate_content(
            model=model,
            contents=[bounded_prompt],
            config=types.GenerateContentConfig(
                temperature=0,
                tools=[types.Tool(google_search=types.GoogleSearch())],
            ),
        )
        return _extract_grounding(response, policy)
    except Exception:
        # Never return provider error detail because it can contain request data.
        return {"status": "unavailable", "answer": "", "sources": [], "search_suggestions": None, "grounding_metadata": None}
