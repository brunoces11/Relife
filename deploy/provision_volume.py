"""Provisiona somente uma instalação RELIFE nova, sem substituir caminhos existentes."""

import argparse
import os
from pathlib import Path
import re
import subprocess
import uuid


BASE = Path("/compose/volume/relife")


def main():
    parser = argparse.ArgumentParser(description="Cria um filesystem RELIFE novo e prealocado; falha se o destino já existir.")
    parser.add_argument("size_bytes", type=int)
    parser.add_argument("image_tag", help="commit hexadecimal que identifica a imagem")
    args = parser.parse_args()
    if args.size_bytes < 64 * 1024 * 1024 or not re.fullmatch(r"[a-f0-9]{7,40}", args.image_tag):
        parser.error("Informe tamanho de ao menos 64 MiB e commit hexadecimal válido")
    BASE.mkdir()  # Não adota, altera nem substitui instalação existente.
    mount = BASE / "data"
    mount.mkdir()
    image = BASE / "data.ext4"
    fd = os.open(image, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    try:
        os.posix_fallocate(fd, 0, args.size_bytes)
        os.fsync(fd)
    finally:
        os.close(fd)
    subprocess.run(["mkfs.ext4", "-q", "-F", "-E", "nodiscard", str(image)], check=True)
    subprocess.run(["mount", "-t", "ext4", "-o", "loop,nosuid,nodev,noexec", str(image), str(mount)], check=True)
    for name in ("graph", "attachments", "backups"):
        directory = mount / name
        directory.mkdir()
        os.chown(directory, 10001, 10001)
    marker = uuid.uuid4().hex
    (mount / ".relife-volume-id").write_text(marker, encoding="ascii")
    env = (f"RELIFE_VOLUME_ID={marker}\nRELIFE_MAX_VOLUME_BYTES={args.size_bytes}\n"
           f"RELIFE_IMAGE_TAG={args.image_tag}\n")
    fd = os.open(BASE / "deploy.env", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w", encoding="ascii") as output:
        output.write(env)
        output.flush()
        os.fsync(output.fileno())
    print("Filesystem novo provisionado; valide montagem, backup e unidades antes de iniciar a aplicação.")


if __name__ == "__main__":
    main()
