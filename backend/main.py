from contextlib import asynccontextmanager
import hashlib
import json
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import ValidationError

from backend.config import Settings
from backend.contracts import (CorrectPerson, ExistingPersonRecord, IdentifyPerson, OperatorCreate,
                               SubmissionKey, parse_submission_payload, submission_fingerprint)
from backend import repository
from backend.storage import Storage


ROOT = Path(__file__).resolve().parent.parent
ASSETS = {
    "/styles_v2.css": "styles_v2.css",
    "/app_v5.js": "app_v5.js",
    "/target-mode/target-mode.css": "target-mode/target-mode.css",
    "/target-mode/target-mode.js": "target-mode/target-mode.js",
    "/style-guide/": "style-guide/index.html",
    "/styles.css": "styles.css",
    "/app.js": "app.js",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    storage = Storage(Settings().database_path)
    await storage.start()
    app.state.storage = storage
    try:
        yield
    finally:
        await storage.close()


app = FastAPI(lifespan=lifespan)


async def execute(request, operation):
    try:
        return await request.app.state.storage.run(operation)
    except repository.DomainError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code}) from None
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "storage_unavailable"}) from None


def key_from_request(request):
    try:
        return SubmissionKey(key=request.headers.get("Idempotency-Key")).key
    except ValidationError:
        raise HTTPException(status_code=422, detail={"code": "invalid_idempotency_key"}) from None


def present_person(person):
    return {**person.model_dump(mode="json"), "reference": person.reference}


@app.post("/api/operators", status_code=201)
async def create_operator(request: Request, body: OperatorCreate):
    return await execute(request, lambda conn: repository.create_operator(conn, body))


@app.get("/api/locations")
async def locations(request: Request):
    return await execute(request, repository.list_locations)


@app.post("/api/submissions", status_code=201)
async def create_submission(request: Request):
    key = key_from_request(request)
    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise HTTPException(status_code=415, detail={"code": "multipart_required"})
    async with request.form() as form:
        if any(k != "payload" for k, _ in form.multi_items()) or len(form.getlist("payload")) != 1:
            raise HTTPException(status_code=422, detail={"code": "attachments_not_supported"})
        payload = form.get("payload")
        if not isinstance(payload, str):
            raise HTTPException(status_code=422, detail={"code": "invalid_payload"})
        try:
            body = parse_submission_payload(payload)
        except (ValueError, ValidationError):
            raise HTTPException(status_code=422, detail={"code": "invalid_payload"}) from None
    fingerprint = submission_fingerprint(body)
    return await execute(request, lambda conn: repository.create_submission(conn, body, key, fingerprint))


@app.get("/api/people")
async def people(request: Request):
    items = await execute(request, repository.list_people)
    return [present_person(item) for item in items]


@app.get("/api/people/{person_id}")
async def person(request: Request, person_id: UUID):
    result = await execute(request, lambda conn: repository.person_details(conn, person_id))
    return {"person": present_person(result["person"]), "records": result["records"],
            "previous_revisions": [present_person(item) for item in result["previous_revisions"]]}


@app.patch("/api/people/{person_id}")
async def edit_person(request: Request, person_id: UUID, body: IdentifyPerson | CorrectPerson):
    updated = await execute(request, lambda conn: repository.update_person(conn, person_id, body))
    return present_person(updated)


@app.post("/api/people/{person_id}/records", status_code=201)
async def add_record(request: Request, person_id: UUID, body: ExistingPersonRecord):
    key = key_from_request(request)
    canonical = json.dumps({"person_id": str(person_id), "payload": body.model_dump(mode="json")},
                           sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    fingerprint = hashlib.sha256(canonical).hexdigest()
    return await execute(request, lambda conn: repository.create_submission(conn, body, key, fingerprint, person_id))


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/ready")
async def ready(request: Request):
    try:
        if await request.app.state.storage.ready():
            return {"status": "ready"}
    except Exception:
        pass
    raise HTTPException(status_code=503, detail="Armazenamento indisponível")


@app.get("/", include_in_schema=False)
async def dashboard():
    return FileResponse(ROOT / "index_v6.html")


@app.get("/import", include_in_schema=False)
async def import_placeholder():
    raise HTTPException(status_code=404, detail="Página ainda não disponível")


def asset_endpoint(file: str):
    async def serve_asset():
        return FileResponse(ROOT / file)
    return serve_asset


for route, file in ASSETS.items():
    app.add_api_route(route, asset_endpoint(file), methods=["GET"], include_in_schema=False)
