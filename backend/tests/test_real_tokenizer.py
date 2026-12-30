import pytest

from app.embeddings import count_word_pieces
from app.ingest import split_page_text


@pytest.mark.real_model
def test_chunks_never_exceed_256_word_pieces_with_real_tokenizer() -> None:
    from transformers import AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained("sentence-transformers/all-MiniLM-L6-v2")

    long_prose = (
        "Distributed consensus algorithms such as Raft and Paxos coordinate state "
        "machine replication across unreliable asynchronous networks with message "
        "delays, packet loss, and node restarts. "
    ) * 40
    pathological = "supercalifragilisticexpialidocious" * 60

    for text in (long_prose, pathological):
        chunks = split_page_text(
            text,
            tokenizer=tokenizer,
            chunk_tokens=200,
            chunk_overlap=40,
            max_embed_tokens=256,
        )
        assert len(chunks) > 1
        for chunk in chunks:
            token_count = count_word_pieces(tokenizer, chunk)
            assert token_count <= 256, f"Chunk exceeded 256 word pieces: {token_count}"
