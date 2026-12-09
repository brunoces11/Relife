from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RELIFE_", env_file=".env", extra="ignore")

    database_path: Path = Path(__file__).resolve().parent.parent / "data" / "base-compartilhada" / "graph" / "relife.rl"
    base_dataset_enabled: bool = False
    school_demo_enabled: bool = True
    attachments_path: Path | None = None
    google_maps_api_key: str = ""  # Chave pública de navegador, restrita por domínio e API.
    openai_api_key: SecretStr = Field(default=SecretStr(""), validation_alias="OPENAI_API_KEY")
    openai_chat_model: str = Field(default="gpt-6-luna", validation_alias="OPENAI_CHAT_MODEL", min_length=1, max_length=100)
    durability_mode: Literal["full"] = Field(default="full", validation_alias="RELATE_DURABILITY_MODE")

    @field_validator("database_path")
    @classmethod
    def validate_database_path(cls, path: Path) -> Path:
        if not path.is_absolute() or path.suffix.lower() != ".rl":
            raise ValueError("O banco deve ter caminho absoluto e extensão .rl")
        if not path.parent.is_dir():
            raise ValueError("A pasta do banco deve existir")
        return path

    @field_validator("attachments_path")
    @classmethod
    def validate_attachments_path(cls, path: Path | None) -> Path | None:
        if path is not None and not path.is_absolute():
            raise ValueError("A pasta de anexos deve ter caminho absoluto")
        return path
