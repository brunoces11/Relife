"""Cópia offline conjunta. Execute `python -m backend.backup --help` para instruções."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil

from backend.config import Settings
from backend.maintenance_lock import MaintenanceLock, lock_path


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def copy_tree(source, target, *, excluded=None):
    """Recusa links simbólicos e preserva hardlinks usados na recuperação de uploads."""
    hardlinks = {}
    target.mkdir()
    for root, dirs, files in os.walk(source, followlinks=False):
        root = Path(root)
        for name in dirs:
            item = root / name
            if item.is_symlink():
                raise ValueError("Links simbólicos não são aceitos")
            (target / item.relative_to(source)).mkdir()
        for name in files:
            item = root / name
            if item == excluded:
                continue
            if item.is_symlink() or not item.is_file():
                raise ValueError("Somente arquivos comuns são aceitos")
            output = target / item.relative_to(source)
            stat = item.stat()
            identity = (stat.st_dev, stat.st_ino)
            if stat.st_nlink > 1 and identity in hardlinks:
                os.link(hardlinks[identity], output)
            else:
                shutil.copy2(item, output)
                if stat.st_nlink > 1:
                    hardlinks[identity] = output


def inventory(root):
    result = {}
    identities = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("Links simbólicos não são aceitos")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError("Somente arquivos comuns são aceitos")
        relative = path.relative_to(root).as_posix()
        stat = path.stat()
        identity = (stat.st_dev, stat.st_ino)
        link = identities.setdefault(identity, relative) if stat.st_nlink > 1 else relative
        result[relative] = {"size": stat.st_size, "sha256": digest(path), "hardlink": link}
    return result


def disjoint(a, b):
    return a != b and a not in b.parents and b not in a.parents


def create_backup(database, attachments, destination):
    database, attachments, destination = (p.resolve() for p in (database, attachments, destination))
    graph = database.parent
    if not database.is_file() or not attachments.is_dir():
        raise ValueError("Banco ou pasta de anexos ausente")
    if not all(disjoint(a, b) for a, b in ((graph, attachments), (graph, destination), (attachments, destination))):
        raise ValueError("Banco, anexos e destino devem estar em diretórios separados")
    lock = MaintenanceLock(database)
    lock.acquire()
    try:
        destination.mkdir()  # nunca substitui uma cópia existente
        copy_tree(graph, destination / "graph", excluded=lock_path(database))
        copy_tree(attachments, destination / "attachments")
        manifest = {"version": 1, "database": database.name, "files": inventory(destination)}
        (destination / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    finally:
        lock.release()


def restore_backup(source, destination):
    source, destination = source.resolve(), destination.resolve()
    if not disjoint(source, destination):
        raise ValueError("Origem e destino devem estar separados")
    manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("version") != 1 or Path(manifest.get("database", "")).name != manifest.get("database"):
        raise ValueError("Manifesto inválido")
    actual = inventory(source)
    actual.pop("manifest.json", None)
    if actual != manifest.get("files") or not (source / "graph" / manifest["database"]).is_file():
        raise ValueError("Cópia incompleta ou divergente")
    destination.mkdir()  # não restaura sobre dados existentes
    copy_tree(source / "graph", destination / "graph")
    copy_tree(source / "attachments", destination / "attachments")
    if inventory(destination) != manifest["files"]:
        raise ValueError("Verificação da restauração falhou")


def main():
    parser = argparse.ArgumentParser(description=(
        "Backup conjunto offline: pare a aplicação, confirme que não há outro proprietário e crie uma cópia "
        "em um diretório novo; reinicie a aplicação após a cópia. Restaure somente em diretório novo e isolado. "
        "Guarde cópias fora do servidor e teste a restauração regularmente."))
    sub = parser.add_subparsers(dest="action", required=True)
    create = sub.add_parser("create", help="copia RELIFE_DATABASE_PATH e RELIFE_ATTACHMENTS_PATH")
    create.add_argument("destination", type=Path)
    restore = sub.add_parser("restore", help="verifica e restaura sem sobrescrever")
    restore.add_argument("source", type=Path)
    restore.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.action == "create":
        settings = Settings()
        directory = settings.attachments_path or settings.database_path.parent / "attachments"
        create_backup(settings.database_path, directory, args.destination)
    else:
        restore_backup(args.source, args.destination)


if __name__ == "__main__":
    main()
