from dataclasses import dataclass, field
from typing import Callable, Optional


@dataclass
class Task:
    task_id: str
    fn: Callable
    depends_on: list[str] = field(default_factory=list)
    retries: int = 0
    retry_delay: float = 2.0

    def __post_init__(self):
        # Allow passing either Task objects or task_id strings in depends_on
        normalized = []
        for dep in self.depends_on:
            if isinstance(dep, Task):
                normalized.append(dep.task_id)
            else:
                normalized.append(dep)
        self.depends_on = normalized

    def run(self, context: Optional[dict] = None):
        if context is None:
            return self.fn()
        try:
            return self.fn(context)
        except TypeError:
            return self.fn()


class DAG:
    def __init__(
        self,
        dag_id: str,
        description: str = "",
        schedule: Optional[str] = None,
    ):
        self.dag_id = dag_id
        self.description = description
        self.schedule = schedule
        self.tasks: dict[str, Task] = {}
        self.is_paused = False

    def add_task(self, task: Task) -> Task:
        if task.task_id in self.tasks:
            raise ValueError(f"Duplicate task_id '{task.task_id}' in DAG '{self.dag_id}'")
        self.tasks[task.task_id] = task
        return task

    def task(
        self,
        task_id: str,
        depends_on: Optional[list] = None,
        retries: int = 0,
        retry_delay: float = 2.0,
    ):
        def decorator(fn: Callable) -> Task:
            t = Task(
                task_id=task_id,
                fn=fn,
                depends_on=depends_on or [],
                retries=retries,
                retry_delay=retry_delay,
            )
            return self.add_task(t)

        return decorator

    def validate(self) -> None:
        if not self.tasks:
            raise ValueError(f"DAG '{self.dag_id}' has no tasks")

        for task in self.tasks.values():
            for dep in task.depends_on:
                if dep not in self.tasks:
                    raise ValueError(
                        f"Task '{task.task_id}' depends on unknown task '{dep}'"
                    )
                if dep == task.task_id:
                    raise ValueError(f"Task '{task.task_id}' cannot depend on itself")

    def print_tasks(self) -> None:
        print(f"DAG: {self.dag_id} ({len(self.tasks)} tasks)")
        if self.description:
            print(f"Description: {self.description}")
        for task in self.tasks.values():
            deps = ", ".join(task.depends_on) if task.depends_on else "none"
            print(f"  - {task.task_id}  [depends_on: {deps}]")
