from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.db import SessionLocal, init_db
from app.registry import load_dags, sync_dags_to_db
from app.routes import router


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
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/")
def read_root():
    return {"message": "hello from pyflow", "env": settings.app_env}


@app.get("/health")
def health_check():
    return {"status": "ok"}
