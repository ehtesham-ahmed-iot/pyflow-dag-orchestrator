from fastapi import FastAPI
from app.config import settings

app = FastAPI(title=settings.app_name)


@app.get("/")
def read_root():
    return {"message": "hello from pyflow", "env": settings.app_env}


@app.get("/health")
def health_check():
    return {"status": "ok"}
