import json
import sqlite3
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from app.schemas import DocumentOut, UnitItem


@contextmanager
def _connect(db_path: Path) -> Iterator[sqlite3.Connection]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path) -> None:
    """Create Phase 1 SQLite tables if they do not already exist."""
    with _connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                doc_type TEXT NOT NULL CHECK (doc_type IN ('notes', 'syllabus')),
                unit INTEGER,
                pages INTEGER NOT NULL,
                chunks INTEGER NOT NULL,
                uploaded_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS units (
                id TEXT PRIMARY KEY,
                number INTEGER NOT NULL UNIQUE CHECK (number >= 1),
                title TEXT NOT NULL,
                topics_json TEXT NOT NULL
            )
            """
        )


def insert_document(db_path: Path, doc: DocumentOut) -> None:
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO documents (id, filename, doc_type, unit, pages, chunks, uploaded_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc.id,
                doc.filename,
                doc.doc_type,
                doc.unit,
                doc.pages,
                doc.chunks,
                doc.uploaded_at,
            ),
        )


def list_documents(db_path: Path) -> list[DocumentOut]:
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, filename, doc_type, unit, pages, chunks, uploaded_at
            FROM documents
            ORDER BY uploaded_at DESC, id ASC
            """
        ).fetchall()
    return [
        DocumentOut(
            id=row["id"],
            filename=row["filename"],
            doc_type=row["doc_type"],
            unit=row["unit"],
            pages=row["pages"],
            chunks=row["chunks"],
            uploaded_at=row["uploaded_at"],
        )
        for row in rows
    ]


def get_document(db_path: Path, doc_id: str) -> DocumentOut | None:
    with _connect(db_path) as conn:
        row = conn.execute(
            """
            SELECT id, filename, doc_type, unit, pages, chunks, uploaded_at
            FROM documents
            WHERE id = ?
            """,
            (doc_id,),
        ).fetchone()
    if row is None:
        return None
    return DocumentOut(
        id=row["id"],
        filename=row["filename"],
        doc_type=row["doc_type"],
        unit=row["unit"],
        pages=row["pages"],
        chunks=row["chunks"],
        uploaded_at=row["uploaded_at"],
    )


def delete_document(db_path: Path, doc_id: str) -> bool:
    with _connect(db_path) as conn:
        cursor = conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
    return cursor.rowcount > 0


def list_manual_unit_doc_ids(db_path: Path) -> set[str]:
    """Return doc IDs for note uploads that have a manual unit choice."""
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id FROM documents
            WHERE doc_type = 'notes' AND unit IS NOT NULL
            """
        ).fetchall()
    return {row["id"] for row in rows}


def list_units(db_path: Path) -> list[UnitItem]:
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, number, title, topics_json
            FROM units
            ORDER BY number ASC
            """
        ).fetchall()
    return [
        UnitItem(
            id=row["id"],
            number=row["number"],
            title=row["title"],
            topics=json.loads(row["topics_json"]),
        )
        for row in rows
    ]


def replace_units(
    db_path: Path,
    units: list[UnitItem],
    clear_removed_manual_units: bool = True,
) -> list[UnitItem]:
    """Replace saved units atomically; optionally reset docs pointing at removed units."""
    saved: list[UnitItem] = []
    valid_numbers = sorted({item.number for item in units})
    with _connect(db_path) as conn:
        conn.execute("DELETE FROM units")
        for item in sorted(units, key=lambda u: u.number):
            unit_id = item.id or uuid.uuid4().hex
            conn.execute(
                """
                INSERT INTO units (id, number, title, topics_json)
                VALUES (?, ?, ?, ?)
                """,
                (unit_id, item.number, item.title, json.dumps(item.topics)),
            )
            saved.append(
                UnitItem(
                    id=unit_id,
                    number=item.number,
                    title=item.title,
                    topics=item.topics,
                )
            )
        if clear_removed_manual_units:
            if valid_numbers:
                placeholders = ", ".join("?" for _ in valid_numbers)
                conn.execute(
                    f"""
                    UPDATE documents
                    SET unit = NULL
                    WHERE doc_type = 'notes'
                      AND unit IS NOT NULL
                      AND unit NOT IN ({placeholders})
                    """,
                    valid_numbers,
                )
            else:
                conn.execute(
                    """
                    UPDATE documents
                    SET unit = NULL
                    WHERE doc_type = 'notes' AND unit IS NOT NULL
                    """
                )
    return saved
