import os


class Settings:
    app_name: str = os.getenv("APP_NAME", "PyFlow Orchestrator")
    app_env: str = os.getenv("APP_ENV", "dev")
    database_url: str = os.getenv(
        "DATABASE_URL", "postgresql://pyflow:pyflow@localhost:5432/pyflow"
    )
    redis_url: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")


settings = Settings()
