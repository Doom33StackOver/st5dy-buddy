from typing import Literal

from pydantic import BaseModel, Field, model_validator

DocType = Literal["notes", "syllabus"]


class HealthOut(BaseModel):
    ok: bool
    llm_configured: bool


class DocumentUploadOut(BaseModel):
    id: str
    filename: str
    pages: int
    chunks: int
    warning: str | None = None


class DocumentOut(BaseModel):
    id: str
    filename: str
    doc_type: DocType
    unit: int | None = None
    pages: int
    chunks: int
    uploaded_at: str


class UnitItem(BaseModel):
    id: str | None = None
    number: int = Field(ge=1, description="Unit number (>= 1; 0 is reserved for Unassigned)")
    title: str = Field(min_length=1)
    topics: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def strip_fields(self) -> "UnitItem":
        self.title = self.title.strip()
        if not self.title:
            raise ValueError("Unit title must not be empty")
        self.topics = [topic.strip() for topic in self.topics if topic.strip()]
        return self


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str

    @model_validator(mode="after")
    def strip_and_truncate_content(self) -> "ChatMessage":
        self.content = self.content.strip()[:2000]
        return self


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    unit: int | None = None
    history: list[ChatMessage] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_question(self) -> "ChatRequest":
        self.question = self.question.strip()
        if not self.question:
            raise ValueError("Question must not be empty")
        return self


class SourceOut(BaseModel):
    n: int
    document_id: str
    filename: str
    page: int
    snippet: str


class ChatResponse(BaseModel):
    answer: str
    found: bool
    sources: list[SourceOut]

