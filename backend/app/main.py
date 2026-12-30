from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import Depends, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings, get_settings
from app.db import init_db, list_documents, list_units, replace_units
from app.embeddings import EmbeddingService, HuggingFaceEmbeddingService
from app.ingest import (
    delete_document_and_assets,
    get_notes_collection,
    ingest_document,
)
from app.llm import LLMClient, OpenAICompatibleLLMClient
from app.rag import answer_question
from app.schemas import (
    ChatRequest,
    ChatResponse,
    DocType,
    DocumentOut,
    DocumentUploadOut,
    HealthOut,
    UnitItem,
)
from app.syllabus import build_unit_topic_vectors, retag_existing_chunks


def get_embedding_service() -> EmbeddingService:
    raise RuntimeError("Embedding service dependency is not configured")


def get_llm_client() -> LLMClient:
    raise RuntimeError("LLM client dependency is not configured")


def create_app(
    settings: Settings | None = None,
    embedding_service: EmbeddingService | None = None,
    llm_client: LLMClient | None = None,
) -> FastAPI:
    """Create the FastAPI application. Pass overrides explicitly in tests."""
    active_settings = settings if settings is not None else get_settings()
    active_embed_service = (
        embedding_service
        if embedding_service is not None
        else HuggingFaceEmbeddingService(active_settings.embed_model)
    )
    active_llm_client = (
        llm_client
        if llm_client is not None
        else OpenAICompatibleLLMClient(active_settings)
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        active_settings.data_path.mkdir(parents=True, exist_ok=True)
        active_settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        init_db(active_settings.sqlite_path)
        yield

    application = FastAPI(
        title="AI Study Assistant",
        version="0.1.0",
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[active_settings.allowed_origin],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    if settings is not None:
        application.dependency_overrides[get_settings] = lambda: active_settings
    application.dependency_overrides[get_embedding_service] = (
        lambda: active_embed_service
    )
    application.dependency_overrides[get_llm_client] = lambda: active_llm_client

    @application.get("/api/health", response_model=HealthOut)
    def health(cfg: Settings = Depends(get_settings)) -> HealthOut:
        return HealthOut(ok=True, llm_configured=cfg.llm_configured)

    @application.post(
        "/api/documents",
        status_code=201,
        response_model=DocumentUploadOut,
        response_model_exclude_none=True,
    )
    async def upload_document(
        file: UploadFile = File(...),
        doc_type: DocType = Form(...),
        unit: int | None = Form(default=None),
        cfg: Settings = Depends(get_settings),
        embed_svc: EmbeddingService = Depends(get_embedding_service),
    ) -> DocumentUploadOut:
        return await ingest_document(
            upload=file,
            doc_type=doc_type,
            manual_unit=unit,
            settings=cfg,
            embed_service=embed_svc,
        )

    @application.get("/api/documents", response_model=list[DocumentOut])
    def get_documents(cfg: Settings = Depends(get_settings)) -> list[DocumentOut]:
        return list_documents(cfg.sqlite_path)

    @application.delete("/api/documents/{doc_id}", status_code=204)
    def remove_document(
        doc_id: str,
        cfg: Settings = Depends(get_settings),
    ) -> Response:
        delete_document_and_assets(doc_id, cfg)
        return Response(status_code=204)

    @application.get("/api/units", response_model=list[UnitItem])
    def get_units(cfg: Settings = Depends(get_settings)) -> list[UnitItem]:
        return list_units(cfg.sqlite_path)

    @application.put("/api/units", response_model=list[UnitItem])
    def put_units(
        units: list[UnitItem],
        cfg: Settings = Depends(get_settings),
        embed_svc: EmbeddingService = Depends(get_embedding_service),
    ) -> list[UnitItem]:
        numbers = [item.number for item in units]
        if len(numbers) != len(set(numbers)):
            raise HTTPException(
                status_code=422,
                detail="Duplicate unit numbers are not allowed",
            )
        unit_topic_vectors = build_unit_topic_vectors(units, embed_svc)
        saved = replace_units(cfg.sqlite_path, units)
        collection = get_notes_collection(cfg)
        retag_existing_chunks(
            db_path=cfg.sqlite_path,
            collection=collection,
            embed_service=embed_svc,
            threshold=cfg.unit_match_threshold,
            unit_topic_vectors=unit_topic_vectors,
        )
        return saved

    @application.post("/api/chat", response_model=ChatResponse)
    def chat(
        req: ChatRequest,
        cfg: Settings = Depends(get_settings),
        embed_svc: EmbeddingService = Depends(get_embedding_service),
        llm: LLMClient = Depends(get_llm_client),
    ) -> ChatResponse:
        return answer_question(
            req=req,
            settings=cfg,
            embed_service=embed_svc,
            llm_client=llm,
        )

    return application


def __getattr__(name: str) -> FastAPI:
    # Lazily build the default app so importing create_app in tests never reads .env.
    if name == "app":
        return create_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
