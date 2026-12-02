"""Recebimento limitado e protocolo de publicação recuperável de originais."""

import hashlib
import os
import re
import unicodedata
from pathlib import Path
from uuid import uuid4

import av
import anyio
from fastapi import HTTPException
from PIL import Image
from pypdf import PdfReader
from python_multipart import MultipartParser
from python_multipart.multipart import parse_options_header

from backend import repository
from backend.contracts import AttachmentFingerprint

MAX_FILES = 5
MAX_FILE = 20 * 1024 * 1024
MAX_REQUEST = 50 * 1024 * 1024
MAX_PAYLOAD = 64 * 1024
FORMATS = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".wav": "audio/wav", ".mp4": "video/mp4", ".pdf": "application/pdf",
}


def invalid(code="invalid_attachment", status=422):
    raise HTTPException(status_code=status, detail={"code": code})


def safe_name(name):
    name = name.replace("\\", "/").split("/")[-1]
    name = "".join(c for c in name if not unicodedata.category(c).startswith("C")).strip()
    name = re.sub(r"[^\w .()-]", "_", name)
    if not name or len(name) > 100:
        invalid()
    return name


def validate_file(path, extension):
    try:
        if extension in (".jpg", ".jpeg", ".png"):
            with Image.open(path) as image:
                if image.format != ("PNG" if extension == ".png" else "JPEG"):
                    raise ValueError("formato divergente")
                if image.width * image.height > 25_000_000:
                    raise ValueError("imagem muito grande")
                image.verify()
            with Image.open(path) as image:
                image.load()
        elif extension == ".pdf":
            with path.open("rb") as stream:
                if stream.read(5) != b"%PDF-":
                    raise ValueError("assinatura divergente")
                stream.seek(0)
                reader = PdfReader(stream, strict=True)
                if reader.is_encrypted or not 1 <= len(reader.pages) <= 200:
                    raise ValueError("documento inválido")
        else:
            if extension == ".mp4":
                with path.open("rb") as stream:
                    header = stream.read(12)
                if len(header) < 12 or header[4:8] != b"ftyp" or header[8:12] not in (
                    b"isom", b"iso2", b"mp41", b"mp42", b"avc1", b"dash", b"M4V "):
                    raise ValueError("assinatura divergente")
            with av.open(str(path), mode="r") as media:
                names = set(media.format.name.split(","))
                if extension == ".wav" and "wav" not in names:
                    raise ValueError("formato divergente")
                if extension == ".mp4" and "mp4" not in names:
                    raise ValueError("formato divergente")
                expected = "audio" if extension == ".wav" else "video"
                streams = [s for s in media.streams if s.type == expected]
                if len(streams) != 1 or media.duration is None or not 0 < media.duration <= 120_000_000:
                    raise ValueError("duração ou faixas inválidas")
                if expected == "video" and streams[0].codec_context.width * streams[0].codec_context.height > 2_073_600:
                    raise ValueError("vídeo muito grande")
                frames = 0
                for frame in media.decode(streams[0]):
                    frames += 1
                    if frames > 7200:
                        raise ValueError("mídia muito longa")
                if not frames:
                    raise ValueError("mídia vazia")
    except Exception:
        invalid()


class Receiver:
    def __init__(self, temporary):
        self.temporary = temporary
        self.files = []
        self.payload = None
        self.ended = False
        self.header_bytes = 0
        self.total = 0
        self.current = None

    def part_begin(self):
        self.headers, self.field, self.value = {}, b"", b""
        self.header_bytes = 0
        self.current = None

    def header_field(self, data, start, end):
        self.field += data[start:end]
        self.header_bytes += end - start
        if self.header_bytes > 8192:
            invalid("multipart_headers_too_large", 413)

    def header_value(self, data, start, end):
        self.value += data[start:end]
        self.header_bytes += end - start
        if self.header_bytes > 8192:
            invalid("multipart_headers_too_large", 413)

    def header_end(self):
        name = self.field.lower()
        if name in self.headers:
            invalid("invalid_multipart")
        self.headers[name] = self.value
        self.field, self.value = b"", b""

    def headers_finished(self):
        disposition, options = parse_options_header(self.headers.get(b"content-disposition", b""))
        if disposition.lower() != b"form-data":
            invalid("invalid_multipart")
        if options.get(b"name") == b"payload" and b"filename" not in options:
            if self.payload is not None:
                invalid("invalid_payload")
            self.current = {"kind": "payload", "data": bytearray()}
            return
        if options.get(b"name") != b"attachments" or b"filename" not in options or len(self.files) >= MAX_FILES:
            invalid()
        try:
            original = options[b"filename"].decode("utf-8")
            content_type = self.headers.get(b"content-type", b"").decode("ascii")
        except UnicodeError:
            invalid()
        name = safe_name(original)
        extension = Path(name).suffix.lower()
        if extension not in FORMATS or content_type.lower() != FORMATS[extension]:
            invalid()
        identifier = uuid4()
        path = self.temporary / f"{identifier}.part"
        stream = path.open("xb")
        self.current = {"kind": "file", "id": identifier, "path": path, "stream": stream,
                        "original": original, "original_name": name, "content_type": content_type,
                        "extension": ".jpg" if extension == ".jpeg" else extension,
                        "size": 0, "hash": hashlib.sha256()}
        self.files.append(self.current)

    def part_data(self, data, start, end):
        if self.current is None:
            invalid("invalid_multipart")
        chunk = data[start:end]
        if self.current["kind"] == "payload":
            self.current["data"].extend(chunk)
            if len(self.current["data"]) > MAX_PAYLOAD:
                invalid("payload_too_large", 413)
        else:
            self.current["size"] += len(chunk)
            if self.current["size"] > MAX_FILE:
                invalid("attachment_too_large", 413)
            self.current["stream"].write(chunk)
            self.current["hash"].update(chunk)

    def part_end(self):
        if self.current["kind"] == "payload":
            try:
                self.payload = self.current["data"].decode("utf-8")
            except UnicodeError:
                invalid("invalid_payload")
        else:
            stream = self.current["stream"]
            stream.flush()
            os.fsync(stream.fileno())
            stream.close()

    def end(self):
        self.ended = True

    def cleanup(self):
        for part in self.files:
            try:
                part["stream"].close()
            except OSError:
                # A gravação pode ter falhado por falta de espaço também no fechamento.
                pass
            try:
                part["path"].unlink(missing_ok=True)
            except OSError:
                pass


async def receive(request, temporary):
    media_type, options = parse_options_header(request.headers.get("content-type", "").encode("latin-1"))
    boundary = options.get(b"boundary")
    if media_type.lower() != b"multipart/form-data" or not boundary or len(boundary) > 200:
        invalid("invalid_multipart")
    receiver = Receiver(temporary)
    callbacks = {"on_" + name: getattr(receiver, name) for name in (
        "part_begin", "header_field", "header_value", "header_end", "headers_finished",
        "part_data", "part_end", "end")}
    parser = MultipartParser(boundary, callbacks)
    try:
        async for chunk in request.stream():
            receiver.total += len(chunk)
            if receiver.total > MAX_REQUEST:
                invalid("request_too_large", 413)
            await anyio.to_thread.run_sync(parser.write, chunk)
        await anyio.to_thread.run_sync(parser.finalize)
        if not receiver.ended or receiver.payload is None:
            invalid("invalid_multipart")
        for part in receiver.files:
            await anyio.to_thread.run_sync(validate_file, part["path"], part["extension"])
            part["sha256"] = part["hash"].hexdigest()
        return receiver
    except HTTPException:
        receiver.cleanup()
        raise
    except OSError:
        receiver.cleanup()
        raise HTTPException(status_code=503, detail={"code": "attachment_storage_unavailable"}) from None
    except Exception:
        receiver.cleanup()
        invalid("invalid_multipart")
    except BaseException:
        receiver.cleanup()
        raise


def fingerprints(parts):
    return tuple(AttachmentFingerprint(name=p["original"], content_type=p["content_type"],
                                       size=p["size"], sha256=p["sha256"]) for p in parts)


def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def matches(path, attachment):
    return path.is_file() and path.stat().st_size == attachment.size and checksum(path) == attachment.sha256


def internal_path(directory, attachment):
    if not re.fullmatch(r"[A-Z]{5}-[0-9]{3,}_[1-9][0-9]*\.(jpg|png|wav|mp4|pdf)", attachment.stored_name):
        raise RuntimeError("Nome interno inválido")
    return directory / attachment.stored_name


def verify_completed(conn, directory, submission):
    parts = repository.submission_attachments(conn, submission.id)
    if not parts or any(part.status != "completed" or not matches(internal_path(directory, part), part)
                        for part in parts):
        raise RuntimeError("Anexos concluídos indisponíveis ou divergentes")


def clean_completed_stage(directory, attachment):
    stage = directory / ".pending" / f"{attachment.id}.part"
    final = internal_path(directory, attachment)
    if stage.exists() and matches(stage, attachment) and matches(final, attachment) and os.path.samefile(stage, final):
        stage.unlink()


def finalize(conn, directory, submission):
    attachments = repository.submission_attachments(conn, submission.id)
    if not attachments:
        raise RuntimeError("Envio pendente sem anexos")
    for attachment in attachments:
        stage = directory / ".pending" / f"{attachment.id}.part"
        final = internal_path(directory, attachment)
        if not final.exists():
            if not matches(stage, attachment):
                repository.set_submission_status(conn, submission.id, "failed")
                raise RuntimeError("Anexo temporário ausente ou corrompido")
            try:
                os.link(stage, final)
            except FileExistsError:
                pass
        if not matches(stage, attachment) or not matches(final, attachment) or not os.path.samefile(stage, final):
            repository.set_submission_status(conn, submission.id, "failed")
            raise RuntimeError("Anexo final ausente ou divergente")
    repository.set_submission_status(conn, submission.id, "completed")
    for attachment in attachments:
        try:
            clean_completed_stage(directory, attachment)
        except OSError:
            pass
    return submission.model_copy(update={"status": "completed"})
