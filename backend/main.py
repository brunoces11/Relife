from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse

from backend.config import Settings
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
