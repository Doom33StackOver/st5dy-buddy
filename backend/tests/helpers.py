import math
import re
from pathlib import Path
from typing import Any

import pymupdf
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.ingest import get_notes_collection
from app.main import create_app


from transformers import PreTrainedTokenizerBase


class FakeTokenizer(PreTrainedTokenizerBase):
    """Whitespace word tokenizer for fast unit tests (real tokenizer tested separately)."""

    def __init__(self) -> None:
        # Skip heavy HF init; only encode() is needed by the splitter & counter.
        self._init_kwargs = {}
        self.model_max_length = 512
        self.deprecation_warnings = {}

    def tokenize(self, text: str, **_kwargs) -> list[str]:
        return re.findall(r"\S+", text)

    def encode(
        self, text: str, add_special_tokens: bool = True, truncation: bool = False, **_kwargs
    ) -> list[int]:
        tokens = self.tokenize(text)
        ids = [i + 1 for i in range(len(tokens))]
        if add_special_tokens:
            return [0, *ids, 999]
        return ids


class FakeEmbeddings:
    """Deterministic keyword-mapped 4D normalized embeddings for unit tests."""

    def __init__(self, call_log: list[str] | None = None) -> None:
        self.call_log = call_log if call_log is not None else []

    def _embed_one(self, text: str) -> list[float]:
        lower = text.lower()
        vec = [
            1.0 if any(k in lower for k in ("alpha", "tree", "graph", "sorting")) else 0.0,
            1.0 if any(k in lower for k in ("beta", "sql", "database", "acid")) else 0.0,
            1.0 if any(k in lower for k in ("gamma", "tcp", "network", "socket")) else 0.0,
            0.0,
        ]
        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            return [0.0, 0.0, 0.0, 1.0]
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        self.call_log.extend(texts)
        return [self._embed_one(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed_one(text)


class FakeEmbeddingService:
    def __init__(self) -> None:
        self.embed_calls: list[str] = []
        self._emb = FakeEmbeddings(self.embed_calls)
        self._tok = FakeTokenizer()

    def get_embeddings(self) -> Any:
        return self._emb

    def get_tokenizer(self) -> Any:
        return self._tok

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._emb.embed_documents(texts)


def make_pdf_bytes(
    pages: list[str],
    encrypt_user_pw: str | None = None,
) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    if encrypt_user_pw is not None:
        data = doc.tobytes(
            encryption=pymupdf.PDF_ENCRYPT_AES_256,
            user_pw=encrypt_user_pw,
            owner_pw="owner-secret",
        )
    else:
        data = doc.tobytes()
    doc.close()
    return data


def make_settings(tmp_path: Path, **overrides: Any) -> Settings:
    return Settings(_env_file=None, data_dir=str(tmp_path / "data"), **overrides)
