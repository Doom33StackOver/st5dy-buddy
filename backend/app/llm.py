import logging
import time
from typing import Any, Protocol

from fastapi import HTTPException

from app.config import Settings

logger = logging.getLogger(__name__)


class LLMClient(Protocol):
    """Minimal interface for chat generation (allows fake LLM in tests)."""

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        ...


class OpenAICompatibleLLMClient:
    """Wrapper around langchain-openai ChatOpenAI with optional temperature/max_tokens."""

    def __init__(self, settings: Settings, chat_model_cls: Any = None) -> None:
        self._settings = settings
        self._chat_model_cls = chat_model_cls
        self._model: Any = None

    def _build_kwargs(self) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "api_key": self._settings.llm_api_key,
            "base_url": self._settings.llm_base_url,
            "model": self._settings.llm_model,
            "timeout": self._settings.llm_timeout_s,
            "max_retries": self._settings.llm_max_retries,
        }
        if self._settings.llm_temperature is not None:
            kwargs["temperature"] = self._settings.llm_temperature
        if self._settings.llm_max_tokens is not None:
            kwargs["max_tokens"] = self._settings.llm_max_tokens
        return kwargs

    def _get_model(self) -> Any:
        if self._model is None:
            model_cls = self._chat_model_cls
            if model_cls is None:
                from langchain_openai import ChatOpenAI

                model_cls = ChatOpenAI
            self._model = model_cls(**self._build_kwargs())
        return self._model

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        from langchain_core.messages import HumanMessage, SystemMessage

        start = time.perf_counter()
        try:
            response = self._get_model().invoke(
                [
                    SystemMessage(content=system_prompt),
                    HumanMessage(content=user_prompt),
                ]
            )
        except Exception as exc:
            elapsed = time.perf_counter() - start
            # Never log raw provider messages, keys, questions, or note text.
            logger.error("LLM call failed (%s) in %.2fs", type(exc).__name__, elapsed)
            raise HTTPException(
                status_code=502,
                detail="LLM request failed",
            ) from None

        content = getattr(response, "content", "")
        if isinstance(content, list):
            parts = []
            for block in content:
                if isinstance(block, str):
                    parts.append(block)
                elif isinstance(block, dict) and "text" in block:
                    parts.append(str(block["text"]))
            return "".join(parts)
        return str(content)
