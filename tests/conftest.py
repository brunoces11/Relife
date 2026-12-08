"""Isola testes existentes da carga base automática."""
import pytest


@pytest.fixture(autouse=True)
def isolate_data_defaults(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_BASE_DATASET_ENABLED", "false")
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(tmp_path / "attachments"))
