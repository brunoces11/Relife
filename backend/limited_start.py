"""Inicia a demo apenas com o filesystem limitado explicitamente configurado."""

import os
from pathlib import Path
import re
import sys


def validate_volume():
    data = Path("/data")
    identifier = os.environ.get("RELIFE_VOLUME_ID", "")
    limit = os.environ.get("RELIFE_MAX_VOLUME_BYTES", "")
    if not re.fullmatch(r"[a-f0-9]{32}", identifier) or not limit.isascii() or not limit.isdecimal() or int(limit) <= 0:
        raise RuntimeError("Identificador ou limite do volume não configurado")
    if (os.environ.get("RELIFE_DATABASE_PATH") != "/data/graph/relife.rl"
            or os.environ.get("RELIFE_ATTACHMENTS_PATH") != "/data/attachments"):
        raise RuntimeError("Os caminhos de dados devem permanecer dentro do volume limitado")
    entries = []
    for line in Path("/proc/self/mountinfo").read_text(encoding="utf-8").splitlines():
        before, separator, after = line.partition(" - ")
        if not separator:
            continue
        left, right = before.split(), after.split()
        if len(left) >= 5 and len(right) >= 2 and left[4] == str(data):
            entries.append((left, right))
    if len(entries) != 1:
        raise RuntimeError("Montagem dedicada ausente ou ambígua")
    left, right = entries[0]
    if left[3] != "/" or not left[2].startswith("7:") or right[0] != "ext4" or not re.fullmatch(r"/dev/loop[0-9]+", right[1]):
        raise RuntimeError("O volume deve ser a raiz de um filesystem ext4 em loop")
    stats = os.statvfs(data)
    if not 0 < stats.f_blocks * stats.f_frsize <= int(limit):
        raise RuntimeError("Tamanho do volume excede o limite configurado")
    marker = data / ".relife-volume-id"
    if marker.is_symlink() or not marker.is_file() or marker.read_text(encoding="ascii").strip() != identifier:
        raise RuntimeError("Identificador do volume não confere")
    device = data.stat().st_dev
    for name in ("graph", "attachments", "backups"):
        directory = data / name
        if directory.is_symlink() or not directory.is_dir() or directory.stat().st_dev != device:
            raise RuntimeError("Diretórios de dados ausentes ou fora do volume limitado")
    pending = data / "attachments" / ".pending"
    if pending.is_symlink() or (pending.exists() and (not pending.is_dir() or pending.stat().st_dev != device)):
        raise RuntimeError("Diretório de arquivos pendentes está fora do volume limitado")


def main():
    try:
        validate_volume()
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"Inicialização recusada: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
    os.execvp("uvicorn", ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"])


if __name__ == "__main__":
    main()
