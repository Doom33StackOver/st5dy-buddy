from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import ingest
from app.ingest import get_notes_collection
from app.main import create_app
from tests.helpers import FakeEmbeddingService, make_pdf_bytes, make_settings


@pytest.fixture(autouse=True)
def clear_llm_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"):
        monkeypatch.delenv(var, raising=False)


def _client(tmp_path: Path, **setting_overrides):
    settings = make_settings(tmp_path, **setting_overrides)
    embed_svc = FakeEmbeddingService()
    app = create_app(settings=settings, embedding_service=embed_svc)
    return settings, embed_svc, TestClient(app)


def test_typed_pdf_creates_chunks_with_exact_page_numbers(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(
        [
            "Page one alpha tree notes content.",
            "Page two beta sql database notes content.",
            "Page three gamma network socket notes content.",
        ]
    )

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("unit_notes.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )

    assert resp.status_code == 201
    body = resp.json()
    assert body["filename"] == "unit_notes.pdf"
    assert body["pages"] == 3
    assert body["chunks"] == 3
    assert "warning" not in body

    collection = get_notes_collection(settings)
    stored = collection.get(include=["metadatas", "documents"])
    assert len(stored["ids"]) == 3

    pages = sorted(m["page"] for m in stored["metadatas"])
    assert pages == [1, 2, 3]
    for cid, meta in zip(stored["ids"], stored["metadatas"]):
        assert meta["doc_id"] == body["id"]
        assert meta["filename"] == "unit_notes.pdf"
        assert meta["chunk_index"] == 0
        assert meta["unit"] == 0
        assert isinstance(meta["unit"], int)
        assert cid == f"{body['id']}-{meta['page']}-0"


def test_scanned_pdf_returns_422_and_leaves_no_artifacts(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    blank_pdf = make_pdf_bytes(["", "   "])

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("scan.pdf", blank_pdf, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert resp.status_code == 422
        assert "scanned" in resp.json()["detail"].lower()
        assert client.get("/api/documents").json() == []

    assert list(settings.uploads_dir.glob("*.pdf")) == []
    assert get_notes_collection(settings).count() == 0


def test_corrupt_pdf_returns_422_and_cleans_up(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    corrupt_bytes = b"%PDF-1.7\nthis is corrupted garbage bytes"

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("corrupt.pdf", corrupt_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert resp.status_code == 422
        assert "corrupt" in resp.json()["detail"].lower()
        assert client.get("/api/documents").json() == []

    assert list(settings.uploads_dir.glob("*.pdf")) == []
    assert get_notes_collection(settings).count() == 0


def test_password_protected_pdf_returns_422_and_cleans_up(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    encrypted_pdf = make_pdf_bytes(["Secret text"], encrypt_user_pw="study123")

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("locked.pdf", encrypted_pdf, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert resp.status_code == 422
        assert "password" in resp.json()["detail"].lower()
        assert client.get("/api/documents").json() == []

    assert list(settings.uploads_dir.glob("*.pdf")) == []


def test_pdf_over_page_limit_returns_422(tmp_path: Path) -> None:
    _, _, client = _client(tmp_path, max_pages=2)
    pdf_bytes = make_pdf_bytes(["one", "two", "three"])

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("too_many.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )
    assert resp.status_code == 422
    assert "page limit" in resp.json()["detail"].lower()


def test_non_pdf_and_oversized_files_rejected(tmp_path: Path) -> None:
    _, _, client = _client(tmp_path, max_upload_mb=1)

    with client:
        r_ext = client.post(
            "/api/documents",
            files={"file": ("notes.txt", b"hello", "text/plain")},
            data={"doc_type": "notes"},
        )
        assert r_ext.status_code == 415

        r_magic = client.post(
            "/api/documents",
            files={"file": ("fake.pdf", b"not a pdf", "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert r_magic.status_code == 415

        big_pdf = b"%PDF-1.4\n" + (b"0" * (1024 * 1024 + 10))
        r_big = client.post(
            "/api/documents",
            files={"file": ("big.pdf", big_pdf, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert r_big.status_code == 413


def test_path_traversal_filename_stored_under_uuid(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(["Safe content."])

    with client:
        resp = client.post(
            "/api/documents",
            files={"file": ("../../evil.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )
    assert resp.status_code == 201
    doc_id = resp.json()["id"]
    assert resp.json()["filename"] == "evil.pdf"
    assert (settings.uploads_dir / f"{doc_id}.pdf").exists()
    assert not (tmp_path / "evil.pdf").exists()


def test_data_survives_app_restart(tmp_path: Path) -> None:
    settings, embed_svc, client1 = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(["Persistent alpha notes on page one."])

    with client1:
        upload = client1.post(
            "/api/documents",
            files={"file": ("persist.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )
        assert upload.status_code == 201
        doc_id = upload.json()["id"]

    # Build a brand new app instance against the same DATA_DIR.
    client2 = TestClient(create_app(settings=settings, embedding_service=embed_svc))
    with client2:
        docs = client2.get("/api/documents").json()
        assert len(docs) == 1
        assert docs[0]["id"] == doc_id

    collection = get_notes_collection(settings)
    assert collection.count() == 1


def test_delete_notes_removes_file_row_and_vectors(tmp_path: Path) -> None:
    settings, _, client = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(["Alpha page 1", "Beta page 2"])

    with client:
        upload = client.post(
            "/api/documents",
            files={"file": ("delete_me.pdf", pdf_bytes, "application/pdf")},
            data={"doc_type": "notes"},
        )
        doc_id = upload.json()["id"]
        assert (settings.uploads_dir / f"{doc_id}.pdf").exists()
        assert get_notes_collection(settings).count() == 2

        delete_resp = client.delete(f"/api/documents/{doc_id}")
        assert delete_resp.status_code == 204
        assert client.get("/api/documents").json() == []
        assert client.delete(f"/api/documents/{doc_id}").status_code == 404

    assert not (settings.uploads_dir / f"{doc_id}.pdf").exists()
    assert get_notes_collection(settings).count() == 0


def test_delete_syllabus_keeps_saved_units(tmp_path: Path) -> None:
    _, _, client = _client(tmp_path)
    syllabus_pdf = make_pdf_bytes(
        [
            "Unit 1: Trees and Graphs\n- Binary trees\nUnit 2: Databases\n- SQL joins",
        ]
    )

    with client:
        upload = client.post(
            "/api/documents",
            files={"file": ("syllabus.pdf", syllabus_pdf, "application/pdf")},
            data={"doc_type": "syllabus"},
        )
        assert upload.status_code == 201
        doc_id = upload.json()["id"]
        units_before = client.get("/api/units").json()
        assert len(units_before) == 2

        assert client.delete(f"/api/documents/{doc_id}").status_code == 204
        assert client.get("/api/units").json() == units_before


def test_failure_after_vector_insert_cleans_up_everything(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings, _, client = _client(tmp_path)
    pdf_bytes = make_pdf_bytes(["Rollback test content alpha."])

    def boom(*_args, **_kwargs):
        raise RuntimeError("Simulated DB failure")

    monkeypatch.setattr(ingest, "insert_document", boom)

    with client:
        with pytest.raises(RuntimeError, match="Simulated DB failure"):
            client.post(
                "/api/documents",
                files={"file": ("rollback.pdf", pdf_bytes, "application/pdf")},
                data={"doc_type": "notes"},
            )

    assert list(settings.uploads_dir.glob("*.pdf")) == []
    assert get_notes_collection(settings).count() == 0
