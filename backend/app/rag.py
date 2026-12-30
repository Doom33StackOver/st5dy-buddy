import logging
import re
import time
from typing import Any

from fastapi import HTTPException

from app.config import Settings
from app.db import list_units
from app.embeddings import EmbeddingService
from app.ingest import get_notes_collection
from app.llm import LLMClient
from app.prompts import (
    ANSWER_SYSTEM_PROMPT,
    ANSWER_USER_TEMPLATE,
    NOT_FOUND_MESSAGE,
    NOT_FOUND_SENTINEL,
    REWRITE_SYSTEM_PROMPT,
)
from app.schemas import ChatMessage, ChatRequest, ChatResponse, SourceOut

logger = logging.getLogger(__name__)

_CITATION_GROUP_RE = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")
_MULTI_SPACE_RE = re.compile(r" {2,}")
_SPACE_BEFORE_PUNCT_RE = re.compile(r" +([.,;:!?])")
_MAX_HISTORY_MESSAGES = 6  # Last 3 user/assistant turns.


def is_not_found_reply(text: str) -> bool:
    """True if the LLM reply is NOT_FOUND, ignoring surrounding spaces, quotes, or full stop."""
    cleaned = text.strip().strip("\"'`\u201c\u201d\u2018\u2019 \t\r\n")
    cleaned = cleaned.rstrip(".").strip().strip("\"'`\u201c\u201d\u2018\u2019")
    return cleaned.upper() == NOT_FOUND_SENTINEL


def filter_citations(answer: str, max_source_n: int) -> tuple[str, set[int]]:
    """Remove citation numbers outside 1..max_source_n and return cited valid numbers."""
    cited: set[int] = set()

    def _replace_group(match: re.Match[str]) -> str:
        raw_nums = [int(part.strip()) for part in match.group(1).split(",")]
        valid = [num for num in raw_nums if 1 <= num <= max_source_n]
        if not valid:
            return ""
        cited.update(valid)
        return "[" + ", ".join(str(num) for num in valid) + "]"

    cleaned = _CITATION_GROUP_RE.sub(_replace_group, answer)
    cleaned = _SPACE_BEFORE_PUNCT_RE.sub(r"\1", cleaned)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip()
    return cleaned, cited


def _validate_unit_filter(unit: int | None, settings: Settings) -> None:
    if unit is None or unit == 0:
        return
    existing_numbers = {item.number for item in list_units(settings.sqlite_path)}
    if unit not in existing_numbers:
        raise HTTPException(status_code=422, detail=f"Unit {unit} does not exist")


def _format_rewrite_prompt(history: list[ChatMessage], question: str) -> str:
    recent = history[-_MAX_HISTORY_MESSAGES:]
    lines = [f"{msg.role.capitalize()}: {msg.content}" for msg in recent]
    lines.append(f"User: {question}")
    return "\n".join(lines)


def _format_sources(candidates: list[dict[str, Any]]) -> str:
    blocks = []
    for idx, item in enumerate(candidates, start=1):
        blocks.append(
            f"[{idx}] file: {item['filename']}, page {item['page']}\n{item['text']}"
        )
    return "\n\n".join(blocks)


def retrieve_chunks(
    question: str,
    unit: int | None,
    settings: Settings,
    embed_service: EmbeddingService,
    top_k: int | None = None,
    max_distance: float | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Retrieve top_k chunks and return (all_top_k, kept_within_max_distance)."""
    _validate_unit_filter(unit, settings)

    k = settings.top_k if top_k is None else top_k
    cutoff = settings.max_distance if max_distance is None else max_distance

    collection = get_notes_collection(settings)
    if collection.count() == 0:
        return [], []

    query_embedding = embed_service.get_embeddings().embed_query(question)
    where = {"unit": int(unit)} if unit is not None else None

    result = collection.query(
        query_embeddings=[query_embedding],
        n_results=k,
        where=where,
        include=["documents", "metadatas", "distances"],
    )

    docs = (result.get("documents") or [[]])[0]
    metas = (result.get("metadatas") or [[]])[0]
    distances = (result.get("distances") or [[]])[0]

    all_hits: list[dict[str, Any]] = []
    for rank, (text, meta, dist) in enumerate(zip(docs, metas, distances), start=1):
        if meta is None:
            continue
        all_hits.append(
            {
                "rank": rank,
                "document_id": str(meta["doc_id"]),
                "filename": str(meta["filename"]),
                "page": int(meta["page"]),
                "unit": int(meta.get("unit", 0)),
                "distance": float(dist),
                "text": str(text),
            }
        )

    kept = [hit for hit in all_hits if hit["distance"] <= cutoff]
    return all_hits, kept


def _call_llm_safely(
    llm_client: LLMClient, system_prompt: str, user_prompt: str
) -> str:
    start = time.perf_counter()
    try:
        return llm_client.generate(system_prompt, user_prompt)
    except HTTPException:
        raise
    except Exception as exc:
        elapsed = time.perf_counter() - start
        # Return and log only a generic message, never raw provider text or keys.
        logger.error("LLM call failed (%s) in %.2fs", type(exc).__name__, elapsed)
        raise HTTPException(status_code=502, detail="LLM request failed") from None


def _not_found_response() -> ChatResponse:
    return ChatResponse(answer=NOT_FOUND_MESSAGE, found=False, sources=[])


def answer_question(
    req: ChatRequest,
    settings: Settings,
    embed_service: EmbeddingService,
    llm_client: LLMClient,
) -> ChatResponse:
    """Run the full RAG pipeline for POST /api/chat."""
    if not settings.llm_configured:
        raise HTTPException(status_code=503, detail="LLM is not configured")

    _validate_unit_filter(req.unit, settings)

    started = time.perf_counter()
    search_question = req.question

    if req.history:
        rewrite_user = _format_rewrite_prompt(req.history, req.question)
        rewritten = _call_llm_safely(
            llm_client, REWRITE_SYSTEM_PROMPT, rewrite_user
        ).strip()
        if rewritten:
            search_question = rewritten

    all_hits, kept = retrieve_chunks(
        question=search_question,
        unit=req.unit,
        settings=settings,
        embed_service=embed_service,
    )

    distances_log = [round(hit["distance"], 4) for hit in all_hits]
    logger.info(
        "Retrieved %d/%d chunks (distances=%s) in %.2fs",
        len(kept),
        len(all_hits),
        distances_log,
        time.perf_counter() - started,
    )

    if not kept:
        return _not_found_response()

    sources_block = _format_sources(kept)
    user_prompt = ANSWER_USER_TEMPLATE.format(
        sources=sources_block,
        question=search_question,
    )
    raw_answer = _call_llm_safely(llm_client, ANSWER_SYSTEM_PROMPT, user_prompt)

    if is_not_found_reply(raw_answer):
        return _not_found_response()

    cleaned_answer, cited_nums = filter_citations(raw_answer, len(kept))
    if not cited_nums:
        return _not_found_response()

    cited_sources = [
        SourceOut(
            n=idx,
            document_id=item["document_id"],
            filename=item["filename"],
            page=item["page"],
            snippet=item["text"],
        )
        for idx, item in enumerate(kept, start=1)
        if idx in cited_nums
    ]

    logger.info(
        "Answered with %d cited source(s) in %.2fs",
        len(cited_sources),
        time.perf_counter() - started,
    )
    return ChatResponse(
        answer=cleaned_answer,
        found=True,
        sources=cited_sources,
    )
