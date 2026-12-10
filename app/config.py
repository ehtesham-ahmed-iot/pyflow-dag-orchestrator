import os


def normalize_database_url(url: str) -> str:
    """Convert Render-style postgres:// URLs to SQLAlchemy's postgresql:// scheme."""
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


class Settings:
    app_name: str = os.getenv("APP_NAME", "PyFlow Orchestrator")
    app_env: str = os.getenv("APP_ENV", "dev")
    database_url: str = normalize_database_url(
        os.getenv("DATABASE_URL", "postgresql://pyflow:pyflow@localhost:5432/pyflow")
    )
    redis_url: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    alert_webhook_url: str = os.getenv("ALERT_WEBHOOK_URL", "")
    alert_email_to: str = os.getenv("ALERT_EMAIL_TO", "")
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    data_dir: str = os.getenv("PYFLOW_DATA_DIR", "data")
    demo_mode: bool = os.getenv("DEMO_MODE", "false").lower() in ("1", "true", "yes")
    embedded_worker: bool = os.getenv("EMBEDDED_WORKER", "false").lower() in (
        "1",
        "true",
        "yes",
    )
    cors_origins: str = os.getenv("CORS_ORIGINS", "*")


settings = Settings()
