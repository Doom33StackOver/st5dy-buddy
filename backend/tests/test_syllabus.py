from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.ingest import get_notes_collection
from app.main import create_app
from app.syllabus import parse_syllabus_units
from tests.helpers import FakeEmbeddingService, make_pdf_bytes, make_settings


@pytest.fixture(autouse=True)
def clear_llm_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"):
        monkeypatch.delenv(var, raising=False)


def _client(tmp_path: Path):
    settings = make_settings(tmp_path)
    embed_svc = FakeEmbeddingService()
    app = create_app(settings=settings, embedding_service=embed_svc)
    return settings, embed_svc, TestClient(app)


def test_parse_headings_case_roman_and_dashes() -> None:
    syllabus_text = "\n".join(
        [
            "Course Overview",
            "Unit in practice is ignored",
            "unit 1: Trees and Graphs",
            "- Binary search tree",
            "MODULE II - Databases",
            "* ACID transactions",
            "Unit iii \u2013 Computer Networks",
            "\u2022 TCP handshake",
            "Module IV \u2014 Operating Systems",
            "Scheduling algorithms",
            "UNIT-V: Security",
            "- TLS basics",
        ]
    )

    units = parse_syllabus_units(syllabus_text)
    assert [(u.number, u.title, u.topics) for u in units] == [
        (1, "Trees and Graphs", ["Binary search tree"]),
        (2, "Databases", ["ACID transactions"]),
        (3, "Computer Networks", ["TCP handshake"]),
        (4, "Operating Systems", ["Scheduling algorithms"]),
        (5, "Security", ["TLS basics"]),
    ]


def test_syllabus_without_headings_keeps_existing_units_and_warns(
    tmp_path: Path,
) -> None:
    _, _, client = _client(tmp_path)
    with client:
        put_resp = client.put(
            "/api/units",
            json=[{"number": 1, "title": "Algorithms", "topics": ["sorting"]}],
        )
        assert put_resp.status_code == 200
        existing = put_resp.json()

        bad_syllabus = make_pdf_bytes(["Just a plain syllabus with no headings at all."])
        upload = client.post(
            "/api/documents",
            files={"file": ("plain_syllabus.pdf", bad_syllabus, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert upload.status_code == 201
        assert "warning" in upload.json()
        assert "kept" in upload.json()["warning"].lower()
        assert client.get("/api/units").json() == existing


def test_put_units_rejects_zero_and_duplicates(tmp_path: Path) -> None:
    _, _, client = _client(tmp_path)
    with client:
        r_zero = client.put(
            "/api/units",
            json=[{"number": 0, "title": "Unassigned", "topics": []}],
        )
        assert r_zero.status_code == 422

        r_dup = client.put(
            "/api/units",
            json=[
                {"number": 1, "title": "First", "topics": []},
                {"number": 1, "title": "Duplicate", "topics": []},
            ],
        )
        assert r_dup.status_code == 422


def test_auto_tagging_manual_override_and_retag_uses_stored_embeddings(
    tmp_path: Path,
) -> None:
    settings, embed_svc, client = _client(tmp_path)

    with client:
        # 1. Start with Unit 1 matching alpha/tree/graph topics only.
        client.put(
            "/api/units",
            json=[{"number": 1, "title": "Data Structures", "topics": ["alpha tree"]}],
        )

        auto_pdf = make_pdf_bytes(
            [
                "alpha graph notes belong in unit one",
                "beta sql database notes are unassigned for now",
            ]
        )
        manual_pdf = make_pdf_bytes(["beta sql notes forced manually to unit one"])

        r_auto = client.post(
            "/api/documents",
            files={"file": ("auto.pdf", auto_pdf, "application/pdf")},
            data={"doc_type": "notes"},
        )
        r_manual = client.post(
            "/api/documents",
            files={"file": ("manual.pdf", manual_pdf, "application/pdf")},
            data={"doc_type": "notes", "unit": "1"},
        )
        assert r_auto.status_code == 201
        assert r_manual.status_code == 201
        auto_id = r_auto.json()["id"]
        manual_id = r_manual.json()["id"]

        # Verify nullable unit column on documents.
        docs = {d["id"]: d for d in client.get("/api/documents").json()}
        assert docs[auto_id]["unit"] is None
        assert docs[manual_id]["unit"] == 1

        # Verify initial tags in Chroma (Unassigned is 0, never None).
        collection = get_notes_collection(settings)
        data = collection.get(include=["metadatas"])
        meta_by_id = dict(zip(data["ids"], data["metadatas"]))
        assert meta_by_id[f"{auto_id}-1-0"]["unit"] == 1
        assert meta_by_id[f"{auto_id}-2-0"]["unit"] == 0
        assert meta_by_id[f"{manual_id}-1-0"]["unit"] == 1

        # 2. Update units via PUT /api/units to add Unit 2 (beta/sql).
        embed_svc.embed_calls.clear()
        put_resp = client.put(
            "/api/units",
            json=[
                {"number": 1, "title": "Data Structures", "topics": ["alpha tree"]},
                {"number": 2, "title": "Databases", "topics": ["beta sql acid"]},
            ],
        )
        assert put_resp.status_code == 200

        # Must embed ONLY unit topic lines — never re-embed stored note chunks!
        assert all("notes" not in text for text in embed_svc.embed_calls)

        data_after = collection.get(include=["metadatas"])
        meta_after = dict(zip(data_after["ids"], data_after["metadatas"]))
        assert meta_after[f"{auto_id}-1-0"]["unit"] == 1
        assert meta_after[f"{auto_id}-2-0"]["unit"] == 2  # re-tagged!
        assert meta_after[f"{manual_id}-1-0"]["unit"] == 1  # manual choice kept!

        # 3. Uploading a new syllabus re-tags auto notes and keeps manual choice.
        new_syllabus = make_pdf_bytes(
            [
                "Unit 1: Networks\n- gamma tcp socket",
                "Unit 2: Databases\n- beta sql",
            ]
        )
        embed_svc.embed_calls.clear()
        r_syl = client.post(
            "/api/documents",
            files={"file": ("new_syl.pdf", new_syllabus, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert r_syl.status_code == 201
        assert all("notes" not in text for text in embed_svc.embed_calls)

        data_syl = collection.get(include=["metadatas"])
        meta_syl = dict(zip(data_syl["ids"], data_syl["metadatas"]))
        assert meta_syl[f"{auto_id}-1-0"]["unit"] == 0  # no longer matches unit 1
        assert meta_syl[f"{auto_id}-2-0"]["unit"] == 2
        assert meta_syl[f"{manual_id}-1-0"]["unit"] == 1  # manual choice kept!


def test_notes_uploaded_before_syllabus_and_changed_syllabus_get_tagged(
    tmp_path: Path,
) -> None:
    settings, embed_svc, client = _client(tmp_path)

    with client:
        # 1. Upload notes with NO syllabus/units present yet -> all start as unit 0.
        notes_pdf = make_pdf_bytes(
            [
                "alpha tree graph notes",
                "beta sql database notes",
                "gamma tcp network notes",
            ]
        )
        r_notes = client.post(
            "/api/documents",
            files={"file": ("notes_first.pdf", notes_pdf, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert r_notes.status_code == 201
        notes_id = r_notes.json()["id"]

        collection = get_notes_collection(settings)
        initial = collection.get(include=["metadatas"])
        meta0 = dict(zip(initial["ids"], initial["metadatas"]))
        assert meta0[f"{notes_id}-1-0"]["unit"] == 0
        assert meta0[f"{notes_id}-2-0"]["unit"] == 0
        assert meta0[f"{notes_id}-3-0"]["unit"] == 0

        # 2. Upload first syllabus (Units 1 and 2 only).
        syl1 = make_pdf_bytes(
            [
                "Unit 1: Algorithms\n- alpha tree graph\n"
                "Unit 2: Databases\n- beta sql acid"
            ]
        )
        embed_svc.embed_calls.clear()
        r_syl1 = client.post(
            "/api/documents",
            files={"file": ("syl1.pdf", syl1, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert r_syl1.status_code == 201
        assert all("notes" not in t for t in embed_svc.embed_calls)

        after1 = collection.get(include=["metadatas"])
        meta1 = dict(zip(after1["ids"], after1["metadatas"]))
        assert meta1[f"{notes_id}-1-0"]["unit"] == 1
        assert meta1[f"{notes_id}-2-0"]["unit"] == 2
        assert meta1[f"{notes_id}-3-0"]["unit"] == 0

        # 3. Upload changed syllabus (Unit 1 becomes Networks, Unit 3 becomes Algorithms).
        syl2 = make_pdf_bytes(
            [
                "Unit 1: Networks\n- gamma tcp socket\n"
                "Unit 2: Databases\n- beta sql acid\n"
                "Unit 3: Algorithms\n- alpha tree graph"
            ]
        )
        embed_svc.embed_calls.clear()
        r_syl2 = client.post(
            "/api/documents",
            files={"file": ("syl2.pdf", syl2, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert r_syl2.status_code == 201
        assert all("notes" not in t for t in embed_svc.embed_calls)

        after2 = collection.get(include=["metadatas"])
        meta2 = dict(zip(after2["ids"], after2["metadatas"]))
        assert meta2[f"{notes_id}-1-0"]["unit"] == 3
        assert meta2[f"{notes_id}-2-0"]["unit"] == 2
        assert meta2[f"{notes_id}-3-0"]["unit"] == 1


def test_upload_with_nonexistent_unit_returns_422(tmp_path: Path) -> None:
    _, _, client = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(["Some alpha notes."])

    with client:
        # No units exist yet -> unit 1 and unit 0 both rejected.
        for bad_unit in ("0", "1", "99", "-1"):
            resp = client.post(
                "/api/documents",
                files={"file": ("bad_unit.pdf", pdf_bytes, "application/pdf")},
                data={"doc_type": "notes", "unit": bad_unit},
            )
            assert resp.status_code == 422, f"Expected 422 for unit={bad_unit}"

        # Add Unit 1 only -> unit 1 accepted, unit 2 rejected.
        client.put(
            "/api/units",
            json=[{"number": 1, "title": "Intro", "topics": ["alpha"]}],
        )
        r_missing = client.post(
            "/api/documents",
            files={"file": ("bad_unit2.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes", "unit": "2"},
        )
        assert r_missing.status_code == 422

        r_ok = client.post(
            "/api/documents",
            files={"file": ("ok_unit1.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes", "unit": "1"},
        )
        assert r_ok.status_code == 201


def test_removing_unit_resets_manual_documents_to_auto_tagging(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)

    with client:
        client.put(
            "/api/units",
            json=[
                {"number": 1, "title": "Algorithms", "topics": ["alpha tree"]},
                {"number": 2, "title": "Databases", "topics": ["beta sql"]},
            ],
        )

        # Manually assign a gamma/tcp document to Unit 2, and another to Unit 1.
        doc_removed_pdf = make_pdf_bytes(["gamma tcp socket notes forced to unit two"])
        doc_kept_pdf = make_pdf_bytes(["beta sql notes forced to unit one"])

        r_removed = client.post(
            "/api/documents",
            files={"file": ("removed_unit.pdf", doc_removed_pdf, "application/pdf")},
            data={"doc_type": "notes", "unit": "2"},
        )
        r_kept = client.post(
            "/api/documents",
            files={"file": ("kept_unit.pdf", doc_kept_pdf, "application/pdf")},
            data={"doc_type": "notes", "unit": "1"},
        )
        assert r_removed.status_code == 201
        assert r_kept.status_code == 201
        removed_id = r_removed.json()["id"]
        kept_id = r_kept.json()["id"]

        # Remove Unit 2 via PUT /api/units and add Unit 3 matching gamma/tcp.
        put_resp = client.put(
            "/api/units",
            json=[
                {"number": 1, "title": "Algorithms", "topics": ["alpha tree"]},
                {"number": 3, "title": "Networks", "topics": ["gamma tcp"]},
            ],
        )
        assert put_resp.status_code == 200

        docs = {d["id"]: d for d in client.get("/api/documents").json()}
        assert docs[removed_id]["unit"] is None  # reset to auto-tagging!
        assert docs[kept_id]["unit"] == 1  # unit 1 still exists -> kept!

        collection = get_notes_collection(settings)
        data = collection.get(include=["metadatas"])
        meta = dict(zip(data["ids"], data["metadatas"]))
        assert meta[f"{removed_id}-1-0"]["unit"] == 3  # auto-tagged to new Unit 3!
        assert meta[f"{kept_id}-1-0"]["unit"] == 1  # manual Unit 1 preserved!

        # Also verify removing Unit 1 via a new syllabus resets kept_id to auto-tagging.
        syl = make_pdf_bytes(["Unit 2: Databases\n- beta sql"])
        r_syl = client.post(
            "/api/documents",
            files={"file": ("drop_u1.pdf", syl, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert r_syl.status_code == 201

        docs2 = {d["id"]: d for d in client.get("/api/documents").json()}
        assert docs2[kept_id]["unit"] is None
        data2 = collection.get(include=["metadatas"])
        meta2 = dict(zip(data2["ids"], data2["metadatas"]))
        assert meta2[f"{kept_id}-1-0"]["unit"] == 2
        assert meta2[f"{removed_id}-1-0"]["unit"] == 0
