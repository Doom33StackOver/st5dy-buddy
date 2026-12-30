import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import chromadb
import pymupdf
from fastapi import HTTPException, UploadFile
from langchain_chroma import Chroma
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.config import Settings
from app.db import (
    delete_document as db_delete_document,
    get_document,
    insert_document,
    list_units,
    replace_units,
)
from app.embeddings import EmbeddingService, count_word_pieces
from app.schemas import DocType, DocumentOut, DocumentUploadOut
from app.syllabus import (
    UNASSIGNED_UNIT,
    build_unit_topic_vectors,
    match_unit_from_embedding,
    parse_syllabus_units,
    retag_existing_chunks,
)

logger = logging.getLogger(__name__)

COLLECTION_NAME = "notes"
PDF_MAGIC = b"%PDF-"
_REJECTED_CONTENT_PREFIXES = ("text/", "image/", "audio/", "video/")
_REJECTED_CONTENT_TYPES = {"application/json", "application/zip", "text/html"}


def open_vector_store(settings: Settings, embed_service: EmbeddingService) -> Chroma:
    """Open the persistent Chroma vector store using cosine distance."""
    settings.chroma_dir.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(settings.chroma_dir))
    return Chroma(
        client=client,
        collection_name=COLLECTION_NAME,
        embedding_function=embed_service.get_embeddings(),
        collection_metadata={"hnsw:space": "cosine"},
    )


def get_notes_collection(settings: Settings) -> Any:
    """Return the raw Chroma collection for metadata/embedding updates or deletes."""
    settings.chroma_dir.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(settings.chroma_dir))
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine"},
    )


def sanitize_filename(filename: str | None) -> str:
    raw = (filename or "document.pdf").replace("\\", "/")
    cleaned = Path(raw).name.strip()
    return cleaned or "document.pdf"


async def read_and_validate_pdf(upload: UploadFile, settings: Settings) -> tuple[str, bytes]:
    """Validate upload extension, content type, size limit, and %PDF- header."""
    filename = sanitize_filename(upload.filename)
    content_type = (upload.content_type or "").split(";", 1)[0].strip().lower()

    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF files are supported")

    if content_type and (
        content_type.startswith(_REJECTED_CONTENT_PREFIXES)
        or content_type in _REJECTED_CONTENT_TYPES
    ):
        raise HTTPException(status_code=415, detail="Only PDF files are supported")

    max_bytes = settings.max_upload_bytes
    chunks: list[bytes] = []
    total = 0
    read_size = 1024 * 1024

    while True:
        part = await upload.read(read_size)
        if not part:
            break
        total += len(part)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum size of {settings.max_upload_mb} MB",
            )
        chunks.append(part)

    data = b"".join(chunks)
    if total == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if not data.startswith(PDF_MAGIC):
        raise HTTPException(status_code=415, detail="File is not a valid PDF header")

    return filename, data


def extract_pdf_pages(
    source: Path | bytes, max_pages: int = 500
) -> list[tuple[int, str]]:
    """Extract text page by page (1-based). Reject corrupt, encrypted, or scanned PDFs."""
    try:
        if isinstance(source, (bytes, bytearray)):
            doc = pymupdf.open(stream=source, filetype="pdf")
        else:
            doc = pymupdf.open(str(source))
    except Exception as exc:
        logger.warning("Failed to open PDF: %s", exc)
        raise HTTPException(status_code=422, detail="Corrupt or unreadable PDF") from exc

    try:
        if doc.is_encrypted or doc.needs_pass:
            raise HTTPException(
                status_code=422,
                detail="Password-protected PDF not supported",
            )

        page_count = doc.page_count
        if page_count == 0:
            raise HTTPException(status_code=422, detail="Corrupt or unreadable PDF")
        if page_count > max_pages:
            raise HTTPException(
                status_code=422,
                detail=f"PDF exceeds maximum page limit of {max_pages}",
            )

        pages: list[tuple[int, str]] = []
        has_any_text = False
        for idx in range(page_count):
            try:
                text = doc.load_page(idx).get_text("text") or ""
            except Exception as exc:
                logger.warning("Failed to extract page %d: %s", idx + 1, exc)
                raise HTTPException(
                    status_code=422,
                    detail="Corrupt or unreadable PDF",
                ) from exc
            if text.strip():
                has_any_text = True
            pages.append((idx + 1, text))

        if not has_any_text:
            raise HTTPException(status_code=422, detail="Scanned PDF not supported")

        return pages
    finally:
        doc.close()


def _enforce_token_limit(text: str, tokenizer: Any, max_tokens: int) -> list[str]:
    """Ensure every chunk fits within max_tokens including special tokens."""
    if not text.strip():
        return []
    if count_word_pieces(tokenizer, text) <= max_tokens:
        return [text]

    words = text.split()
    if len(words) > 1:
        mid = len(words) // 2
        left = " ".join(words[:mid])
        right = " ".join(words[mid:])
        return (
            _enforce_token_limit(left, tokenizer, max_tokens)
            + _enforce_token_limit(right, tokenizer, max_tokens)
        )

    # Single unbreakable token longer than max_tokens: split by characters.
    mid_char = len(text) // 2
    if mid_char == 0:
        return [text]
    return (
        _enforce_token_limit(text[:mid_char], tokenizer, max_tokens)
        + _enforce_token_limit(text[mid_char:], tokenizer, max_tokens)
    )


def split_page_text(
    text: str,
    tokenizer: Any,
    chunk_tokens: int = 200,
    chunk_overlap: int = 40,
    max_embed_tokens: int = 256,
) -> list[str]:
    """Split a single page's text into chunks guaranteed to fit max_embed_tokens."""
    if not text.strip():
        return []

    splitter = RecursiveCharacterTextSplitter.from_huggingface_tokenizer(
        tokenizer,
        chunk_size=chunk_tokens,
        chunk_overlap=chunk_overlap,
    )
    raw_chunks = splitter.split_text(text)

    safe_chunks: list[str] = []
    for chunk in raw_chunks:
        safe_chunks.extend(_enforce_token_limit(chunk, tokenizer, max_embed_tokens))
    return safe_chunks


def _cleanup_failed_ingest(
    settings: Settings,
    doc_id: str,
    saved_path: Path | None,
    vectors_added: bool,
    db_inserted: bool,
) -> None:
    if vectors_added:
        try:
            collection = get_notes_collection(settings)
            collection.delete(where={"doc_id": doc_id})
        except Exception as cleanup_exc:
            logger.warning("Cleanup vectors failed for %s: %s", doc_id, cleanup_exc)

    if db_inserted:
        try:
            db_delete_document(settings.sqlite_path, doc_id)
        except Exception as cleanup_exc:
            logger.warning("Cleanup DB row failed for %s: %s", doc_id, cleanup_exc)

    if saved_path is not None and saved_path.exists():
        try:
            saved_path.unlink(missing_ok=True)
        except Exception as cleanup_exc:
            logger.warning("Cleanup file failed for %s: %s", doc_id, cleanup_exc)


async def ingest_document(
    upload: UploadFile,
    doc_type: DocType,
    manual_unit: int | None,
    settings: Settings,
    embed_service: EmbeddingService,
) -> DocumentUploadOut:
    """Validate, extract, store, and index a notes or syllabus PDF."""
    if doc_type == "notes" and manual_unit is not None:
        existing_unit_numbers = {u.number for u in list_units(settings.sqlite_path)}
        if manual_unit not in existing_unit_numbers:
            raise HTTPException(
                status_code=422,
                detail=f"Unit {manual_unit} does not exist",
            )

    filename, data = await read_and_validate_pdf(upload, settings)

    doc_id = uuid.uuid4().hex
    uploaded_at = datetime.now(timezone.utc).isoformat()
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    saved_path = settings.uploads_dir / f"{doc_id}.pdf"

    # Extract/validate from memory first so corrupt PDFs never trigger Windows file locks.
    pages = extract_pdf_pages(data, max_pages=settings.max_pages)
    page_count = len(pages)

    vectors_added = False
    db_inserted = False
    warning: str | None = None

    try:
        saved_path.write_bytes(data)

        if doc_type == "syllabus":
            full_text = "\n".join(text for _, text in pages)
            parsed_units = parse_syllabus_units(full_text)

            if not parsed_units:
                warning = (
                    "No Unit or Module headings found; existing units were kept."
                )
                logger.info("Syllabus %s had no matching headings", doc_id)
            else:
                unit_topic_vectors = build_unit_topic_vectors(parsed_units, embed_service)
                replace_units(settings.sqlite_path, parsed_units)
                collection = get_notes_collection(settings)
                retag_existing_chunks(
                    db_path=settings.sqlite_path,
                    collection=collection,
                    embed_service=embed_service,
                    threshold=settings.unit_match_threshold,
                    unit_topic_vectors=unit_topic_vectors,
                )

            doc_record = DocumentOut(
                id=doc_id,
                filename=filename,
                doc_type="syllabus",
                unit=None,
                pages=page_count,
                chunks=0,
                uploaded_at=uploaded_at,
            )
            insert_document(settings.sqlite_path, doc_record)
            db_inserted = True

            return DocumentUploadOut(
                id=doc_id,
                filename=filename,
                pages=page_count,
                chunks=0,
                warning=warning,
            )

        # Notes ingestion: split per page, embed, tag unit, and persist.
        tokenizer = embed_service.get_tokenizer()
        documents: list[Document] = []
        chunk_ids: list[str] = []

        for page_num, page_text in pages:
            page_chunks = split_page_text(
                page_text,
                tokenizer=tokenizer,
                chunk_tokens=settings.chunk_tokens,
                chunk_overlap=settings.chunk_overlap,
                max_embed_tokens=settings.max_embed_tokens,
            )
            for chunk_index, chunk_text in enumerate(page_chunks):
                chunk_ids.append(f"{doc_id}-{page_num}-{chunk_index}")
                documents.append(
                    Document(
                        page_content=chunk_text,
                        metadata={
                            "doc_id": doc_id,
                            "filename": filename,
                            "page": page_num,
                            "chunk_index": chunk_index,
                            "unit": UNASSIGNED_UNIT,
                        },
                    )
                )

        if not documents:
            raise HTTPException(status_code=422, detail="Scanned PDF not supported")

        chunk_texts = [doc.page_content for doc in documents]
        chunk_embeddings = embed_service.embed_documents(chunk_texts)

        if manual_unit is not None:
            assigned_units = [int(manual_unit)] * len(documents)
        else:
            saved_units = list_units(settings.sqlite_path)
            unit_topic_vectors = build_unit_topic_vectors(saved_units, embed_service)
            assigned_units = [
                int(
                    match_unit_from_embedding(
                        emb,
                        unit_topic_vectors,
                        threshold=settings.unit_match_threshold,
                    )
                )
                for emb in chunk_embeddings
            ]

        metadatas = []
        for doc, unit_num in zip(documents, assigned_units):
            meta = dict(doc.metadata)
            meta["unit"] = int(unit_num)
            metadatas.append(meta)

        collection = get_notes_collection(settings)
        collection.add(
            ids=chunk_ids,
            documents=chunk_texts,
            embeddings=chunk_embeddings,
            metadatas=metadatas,
        )
        vectors_added = True

        doc_record = DocumentOut(
            id=doc_id,
            filename=filename,
            doc_type="notes",
            unit=int(manual_unit) if manual_unit is not None else None,
            pages=page_count,
            chunks=len(documents),
            uploaded_at=uploaded_at,
        )
        insert_document(settings.sqlite_path, doc_record)
        db_inserted = True

        return DocumentUploadOut(
            id=doc_id,
            filename=filename,
            pages=page_count,
            chunks=len(documents),
        )
    except Exception:
        _cleanup_failed_ingest(
            settings=settings,
            doc_id=doc_id,
            saved_path=saved_path,
            vectors_added=vectors_added,
            db_inserted=db_inserted,
        )
        raise


def delete_document_and_assets(doc_id: str, settings: Settings) -> None:
    """Delete a document's file, SQLite row, and vectors (keeps saved units)."""
    doc = get_document(settings.sqlite_path, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    if doc.doc_type == "notes":
        collection = get_notes_collection(settings)
        collection.delete(where={"doc_id": doc_id})

    saved_path = settings.uploads_dir / f"{doc_id}.pdf"
    if saved_path.exists():
        saved_path.unlink(missing_ok=True)

    db_delete_document(settings.sqlite_path, doc_id)
