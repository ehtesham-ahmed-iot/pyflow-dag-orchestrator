from contextlib import asynccontextmanager
import threading
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.db import SessionLocal, init_db
from app.registry import load_dags, sync_dags_to_db
from app.routes import router
from app.worker import run_worker_forever


def _parse_cors_origins(raw: str) -> list[str]:
    stripped = (raw or "*").strip()
    if stripped == "*":
        return ["*"]
    return [origin.strip() for origin in stripped.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(application: FastAPI):
    init_db()
    dags = load_dags()
    application.state.dags = dags
    db = SessionLocal()
    try:
        sync_dags_to_db(db, dags)
    finally:
        db.close()

    stop_event = None
    worker_thread = None
    if settings.embedded_worker:
        stop_event = threading.Event()
        worker_thread = threading.Thread(
            target=run_worker_forever,
            kwargs={"stop_event": stop_event},
            daemon=True,
            name="pyflow-embedded-worker",
        )
        worker_thread.start()

    try:
        yield
    finally:
        if stop_event is not None:
            stop_event.set()


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(settings.cors_origins),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/")
def read_root():
    return {"message": "hello from pyflow", "env": settings.app_env}

@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    return {"status": "ok"}


