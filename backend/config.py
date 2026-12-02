from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RELIFE_", env_file=".env", extra="ignore")

    database_path: Path
    durability_mode: Literal["full"] = Field(default="full", validation_alias="RELATE_DURABILITY_MODE")

    @field_validator("database_path")
    @classmethod
    def validate_database_path(cls, path: Path) -> Path:
        if not path.is_absolute() or path.suffix.lower() != ".rl":
            raise ValueError("O banco deve ter caminho absoluto e extensão .rl")
        if not path.parent.is_dir():
            raise ValueError("A pasta do banco deve existir")
        return path
