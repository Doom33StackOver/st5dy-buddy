from typing import Any, Protocol


class EmbeddingService(Protocol):
    """Interface for embedding text and accessing the matching tokenizer."""

    def get_embeddings(self) -> Any:
        ...

    def get_tokenizer(self) -> Any:
        ...

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        ...


class HuggingFaceEmbeddingService:
    """Lazy wrapper around sentence-transformers embeddings and tokenizer."""

    def __init__(self, model_name: str) -> None:
        self.model_name = model_name
        self._embeddings: Any = None
        self._tokenizer: Any = None

    def get_embeddings(self) -> Any:
        if self._embeddings is None:
            from langchain_huggingface import HuggingFaceEmbeddings

            self._embeddings = HuggingFaceEmbeddings(
                model_name=self.model_name,
                encode_kwargs={"normalize_embeddings": True},
            )
        return self._embeddings

    def get_tokenizer(self) -> Any:
        if self._tokenizer is None:
            from transformers import AutoTokenizer

            self._tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        return self._tokenizer

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return self.get_embeddings().embed_documents(texts)


def count_word_pieces(tokenizer: Any, text: str) -> int:
    """Count token IDs including special tokens ([CLS], [SEP])."""
    return len(tokenizer.encode(text, add_special_tokens=True, truncation=False))
