from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class TaskDefInput(BaseModel):
    task_id: str
    depends_on: list[str] = Field(default_factory=list)
    retries: int = 0
    retry_delay: float = 2.0
    message: Optional[str] = None


class DagCreateInput(BaseModel):
    dag_id: str
    description: str = ""
    schedule: Optional[str] = None
    tasks: list[TaskDefInput]


class TriggerInput(BaseModel):
    execution_date: Optional[datetime] = None


class BackfillInput(BaseModel):
    start_date: str
    end_date: str
