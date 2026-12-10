from fastapi.testclient import TestClient
from app.config import normalize_database_url
from app.main import _parse_cors_origins, app

client = TestClient(app)


def test_root():
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["message"] == "hello from pyflow"


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_normalize_database_url_for_render():
    assert (
        normalize_database_url("postgres://user:pass@host:5432/db")
        == "postgresql://user:pass@host:5432/db"
    )
    assert (
        normalize_database_url("postgresql://user:pass@host:5432/db")
        == "postgresql://user:pass@host:5432/db"
    )
    assert normalize_database_url("sqlite:///./test.db") == "sqlite:///./test.db"


def test_parse_cors_origins():
    assert _parse_cors_origins("*") == ["*"]
    assert _parse_cors_origins("https://app.vercel.app, http://localhost:5173") == [
        "https://app.vercel.app",
        "http://localhost:5173",
    ]
