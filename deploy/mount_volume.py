"""Monta e verifica somente o volume RELIFE já provisionado; nunca o recria."""

import os
from pathlib import Path
import re
import subprocess
import sys


BASE = Path("/compose/volume/relife")
IMAGE = BASE / "data.ext4"
MOUNT = BASE / "data"


def verify(check_only=False):
    limit = os.environ.get("RELIFE_MAX_VOLUME_BYTES", "")
    marker = os.environ.get("RELIFE_VOLUME_ID", "")
    if not limit.isascii() or not limit.isdecimal() or int(limit) <= 0 or not re.fullmatch(r"[a-f0-9]{32}", marker):
        raise RuntimeError("Configuração de volume inválida")
    if IMAGE.is_symlink() or not IMAGE.is_file() or MOUNT.is_symlink() or not MOUNT.is_dir():
        raise RuntimeError("Imagem ou diretório de montagem ausente")
    stat = IMAGE.stat()
    if stat.st_size != int(limit) or stat.st_blocks * 512 < stat.st_size:
        raise RuntimeError("Imagem divergente ou não prealocada")
    result = subprocess.run(["findmnt", "-rn", "-o", "SOURCE,FSTYPE", "--mountpoint", str(MOUNT)],
                            capture_output=True, text=True)
    if result.returncode == 1:
        if check_only:
            raise RuntimeError("Filesystem não está montado")
        if any(MOUNT.iterdir()):
            raise RuntimeError("Diretório de montagem não está vazio")
        subprocess.run(["mount", "-t", "ext4", "-o", "loop,nosuid,nodev,noexec", str(IMAGE), str(MOUNT)], check=True)
        result = subprocess.run(["findmnt", "-rn", "-o", "SOURCE,FSTYPE", "--mountpoint", str(MOUNT)],
                                capture_output=True, text=True, check=True)
    elif result.returncode:
        raise RuntimeError("Não foi possível inspecionar a montagem")
    fields = result.stdout.strip().split()
    if len(fields) != 2 or not re.fullmatch(r"/dev/loop[0-9]+", fields[0]) or fields[1] != "ext4":
        raise RuntimeError("Montagem existente não é o filesystem ext4 esperado")
    backing = subprocess.check_output(["losetup", "--noheadings", "--raw", "--output", "BACK-FILE", fields[0]], text=True).strip()
    if not os.path.samefile(backing, IMAGE):
        raise RuntimeError("Filesystem usa outra imagem")
    stats = os.statvfs(MOUNT)
    if not 0 < stats.f_blocks * stats.f_frsize <= int(limit):
        raise RuntimeError("Tamanho do filesystem divergente")
    marker_file = MOUNT / ".relife-volume-id"
    if marker_file.is_symlink() or not marker_file.is_file() or marker_file.read_text(encoding="ascii").strip() != marker:
        raise RuntimeError("Identificador do filesystem divergente")
    device = MOUNT.stat().st_dev
    for name in ("graph", "attachments", "backups"):
        item = MOUNT / name
        if item.is_symlink() or not item.is_dir() or item.stat().st_dev != device:
            raise RuntimeError("Diretório ausente ou fora do filesystem")


if __name__ == "__main__":
    if len(sys.argv) > 2 or (len(sys.argv) == 2 and sys.argv[1] != "--check"):
        raise SystemExit("Uso: mount_volume.py [--check]")
    try:
        verify(check_only=len(sys.argv) == 2)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        print(f"Montagem RELIFE recusada: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
