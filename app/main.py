from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.config import settings
from app.db import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)


@app.get("/")
def read_root():
    return {"message": "hello from pyflow", "env": settings.app_env}


@app.get("/health")
def health_check():
    return {"status": "ok"}
