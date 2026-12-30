from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Application settings loaded from environment variables or backend/.env."""

    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = ""

    llm_temperature: float | None = 0.0
    llm_max_tokens: int | None = 600
    llm_timeout_s: float = 30.0
    llm_max_retries: int = 2

    embed_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    data_dir: str = "./data"
    max_upload_mb: int = 20
    top_k: int = 4
    max_distance: float = 0.80
    allowed_origin: str = "http://localhost:5173"
    app_access_token: str = ""

    max_pages: int = 500
    chunk_tokens: int = 200
    chunk_overlap: int = 40
    max_embed_tokens: int = 256
    unit_match_threshold: float = 0.35

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("llm_temperature", "llm_max_tokens", mode="before")
    @classmethod
    def empty_str_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @property
    def llm_configured(self) -> bool:
        """True only when API key, base URL, and model name are all non-empty."""
        return all(
            bool(value.strip())
            for value in (self.llm_api_key, self.llm_base_url, self.llm_model)
        )

    @property
    def data_path(self) -> Path:
        return Path(self.data_dir)

    @property
    def uploads_dir(self) -> Path:
        return self.data_path / "uploads"

    @property
    def chroma_dir(self) -> Path:
        return self.data_path / "chroma"

    @property
    def sqlite_path(self) -> Path:
        return self.data_path / "app.db"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


def get_settings() -> Settings:
    return Settings()
