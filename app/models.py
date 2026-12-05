import enum
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TaskStatus(str, enum.Enum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    RETRYING = "retrying"


UPSTREAM_FAILED_STATUS = "upstream_failed"


class RunStatus(str, enum.Enum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"


class DagModel(Base):
    __tablename__ = "dags"

    id = Column(String(120), primary_key=True)
    description = Column(Text, default="", nullable=False)
    schedule = Column(String(100), nullable=True)
    is_paused = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    runs = relationship(
        "DagRunModel", back_populates="dag", cascade="all, delete-orphan"
    )


class DagRunModel(Base):
    __tablename__ = "dag_runs"

    id = Column(String(64), primary_key=True)
    dag_id = Column(String(120), ForeignKey("dags.id"), nullable=False, index=True)
    status = Column(String(20), default=RunStatus.QUEUED.value, nullable=False)
    trigger_type = Column(String(30), default="manual", nullable=False)
    execution_date = Column(DateTime(timezone=True), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    dag = relationship("DagModel", back_populates="runs")
    task_runs = relationship(
        "TaskRunModel", back_populates="dag_run", cascade="all, delete-orphan"
    )


class TaskRunModel(Base):
    __tablename__ = "task_runs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    dag_run_id = Column(
        String(64), ForeignKey("dag_runs.id"), nullable=False, index=True
    )
    task_id = Column(String(120), nullable=False)
    status = Column(String(20), default=TaskStatus.QUEUED.value, nullable=False)
    attempt = Column(Integer, default=0, nullable=False)
    max_retries = Column(Integer, default=0, nullable=False)
    error = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    dag_run = relationship("DagRunModel", back_populates="task_runs")
    logs = relationship(
        "TaskLogModel", back_populates="task_run", cascade="all, delete-orphan"
    )


class TaskLogModel(Base):
    __tablename__ = "logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    task_run_id = Column(
        Integer, ForeignKey("task_runs.id"), nullable=False, index=True
    )
    level = Column(String(16), default="INFO", nullable=False)
    message = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    task_run = relationship("TaskRunModel", back_populates="logs")
