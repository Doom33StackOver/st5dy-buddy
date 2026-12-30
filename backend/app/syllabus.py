import math
import re
import uuid
from pathlib import Path
from typing import Any, Sequence

from app.db import list_manual_unit_doc_ids, list_units
from app.embeddings import EmbeddingService
from app.schemas import UnitItem

UNASSIGNED_UNIT = 0

_ROMAN_RE = re.compile(
    r"^(?:M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))$",
    re.IGNORECASE,
)
_HEADING_RE = re.compile(
    r"^\s*(?:#+\s*)?(?:unit|module)(?:\s*[\-\u2013\u2014\u2212]\s*|\s+)([0-9]+|[ivxlcdm]+)"
    r"(?:\s*[:\-\u2013\u2014\u2212]\s*(.*)|\s+(.*)|\s*)$",
    re.IGNORECASE,
)
_BULLET_RE = re.compile(r"^\s*(?:[-*\u2022\u00b7\u2013\u2014]|\d+[.)])\s+")
_PAGE_NUMBER_RE = re.compile(r"^\s*(?:page\s*)?\d+\s*$", re.IGNORECASE)

_ROMAN_VALUES = {
    "I": 1,
    "V": 5,
    "X": 10,
    "L": 50,
    "C": 100,
    "D": 500,
    "M": 1000,
}


def parse_unit_number(token: str) -> int | None:
    """Parse an Arabic or strict Roman numeral into a positive integer."""
    cleaned = token.strip()
    if not cleaned:
        return None
    if cleaned.isdigit():
        number = int(cleaned)
        return number if number >= 1 else None
    if not _ROMAN_RE.match(cleaned):
        return None
    upper = cleaned.upper()
    total = 0
    prev = 0
    for ch in reversed(upper):
        val = _ROMAN_VALUES[ch]
        if val < prev:
            total -= val
        else:
            total += val
            prev = val
    return total if total >= 1 else None


def parse_syllabus_units(text: str) -> list[UnitItem]:
    """Parse syllabus text into units split at Unit/Module headings."""
    units_by_number: dict[int, UnitItem] = {}
    current_number: int | None = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        match = _HEADING_RE.match(line)
        if match:
            number = parse_unit_number(match.group(1))
            if number is not None:
                raw_title = (match.group(2) or match.group(3) or "").strip()
                title = raw_title or f"Unit {number}"
                current_number = number
                if number not in units_by_number:
                    units_by_number[number] = UnitItem(
                        id=uuid.uuid4().hex,
                        number=number,
                        title=title,
                        topics=[],
                    )
                continue

        if current_number is None:
            continue

        if _PAGE_NUMBER_RE.match(line):
            continue

        topic = _BULLET_RE.sub("", line).strip()
        if len(topic) >= 2:
            units_by_number[current_number].topics.append(topic)

    return [units_by_number[n] for n in sorted(units_by_number)]


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def build_unit_topic_vectors(
    units: list[UnitItem], embed_service: EmbeddingService
) -> dict[int, list[list[float]]]:
    """Embed topic lines (falling back to unit title if no topics exist)."""
    texts: list[str] = []
    owners: list[int] = []

    for unit in units:
        lines = unit.topics if unit.topics else [unit.title]
        for line in lines:
            cleaned = line.strip()
            if cleaned:
                texts.append(cleaned)
                owners.append(unit.number)

    if not texts:
        return {}

    vectors = embed_service.embed_documents(texts)
    grouped: dict[int, list[list[float]]] = {}
    for owner, vec in zip(owners, vectors):
        grouped.setdefault(owner, []).append(vec)
    return grouped


def match_unit_from_embedding(
    chunk_embedding: Sequence[float],
    unit_topic_vectors: dict[int, list[list[float]]],
    threshold: float = 0.35,
) -> int:
    """Return the highest-scoring unit number >= threshold, else 0 (Unassigned)."""
    best_unit = UNASSIGNED_UNIT
    best_score = -1.0

    for unit_number, topic_vecs in sorted(unit_topic_vectors.items()):
        unit_score = max(
            (cosine_similarity(chunk_embedding, tv) for tv in topic_vecs),
            default=-1.0,
        )
        if unit_score > best_score:
            best_score = unit_score
            best_unit = unit_number

    if best_score >= threshold:
        return best_unit
    return UNASSIGNED_UNIT


def retag_existing_chunks(
    db_path: Path,
    collection: Any,
    embed_service: EmbeddingService,
    threshold: float = 0.35,
    batch_size: int = 200,
    unit_topic_vectors: dict[int, list[list[float]]] | None = None,
) -> int:
    """Re-tag auto-tagged note chunks in Chroma using their stored embeddings."""
    if unit_topic_vectors is None:
        units = list_units(db_path)
        unit_topic_vectors = build_unit_topic_vectors(units, embed_service)
    manual_doc_ids = list_manual_unit_doc_ids(db_path)

    data = collection.get(include=["embeddings", "metadatas"])
    ids = data.get("ids") or []
    embeddings = data.get("embeddings")
    metadatas = data.get("metadatas") or []

    if not ids or embeddings is None:
        return 0

    update_ids: list[str] = []
    update_metadatas: list[dict[str, Any]] = []

    for chunk_id, embedding, metadata in zip(ids, embeddings, metadatas):
        if metadata is None:
            continue
        if metadata.get("doc_id") in manual_doc_ids:
            continue

        new_unit = match_unit_from_embedding(embedding, unit_topic_vectors, threshold)
        updated_meta = dict(metadata)
        updated_meta["unit"] = int(new_unit)

        if metadata.get("unit") != updated_meta["unit"]:
            update_ids.append(chunk_id)
            update_metadatas.append(updated_meta)

    for start in range(0, len(update_ids), batch_size):
        collection.update(
            ids=update_ids[start : start + batch_size],
            metadatas=update_metadatas[start : start + batch_size],
        )

    return len(update_ids)
