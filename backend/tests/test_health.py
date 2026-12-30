import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def clear_llm_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"):
        monkeypatch.delenv(var, raising=False)


def _make_client(**overrides: str) -> TestClient:
    settings = Settings(_env_file=None, **overrides)
    return TestClient(create_app(settings=settings))


def test_health_no_llm_config() -> None:
    response = _make_client().get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True, "llm_configured": False}


@pytest.mark.parametrize(
    "overrides",
    [
        {"llm_api_key": "fake-key"},
        {"llm_base_url": "https://example.invalid/v1"},
        {"llm_model": "fake-model"},
        {"llm_api_key": "fake-key", "llm_base_url": "https://example.invalid/v1"},
        {"llm_api_key": "fake-key", "llm_model": "fake-model"},
        {"llm_base_url": "https://example.invalid/v1", "llm_model": "fake-model"},
        {"llm_api_key": "   ", "llm_base_url": "https://example.invalid/v1", "llm_model": "m"},
    ],
)
def test_health_partial_or_blank_llm_config_is_false(overrides: dict[str, str]) -> None:
    response = _make_client(**overrides).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True, "llm_configured": False}


def test_health_all_three_set_and_never_leaks_values() -> None:
    key = "sentinel-secret-key-do-not-leak"
    base_url = "https://sentinel-endpoint.invalid/v1"
    model = "sentinel-model-name"

    response = _make_client(
        llm_api_key=key,
        llm_base_url=base_url,
        llm_model=model,
    ).get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"ok": True, "llm_configured": True}
    body = response.text
    assert key not in body
    assert base_url not in body
    assert model not in body


def test_health_ignores_real_env_file_when_env_file_is_none(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_env = tmp_path / ".env"
    fake_env.write_text(
        "LLM_API_KEY=from-file\nLLM_BASE_URL=https://from-file.invalid\nLLM_MODEL=from-file\n",
        encoding="utf-8",
    )
    monkeypatch.chdir(tmp_path)
    assert Settings(_env_file=fake_env).llm_configured is True
    assert Settings(_env_file=None).llm_configured is False
