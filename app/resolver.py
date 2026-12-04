from collections import defaultdict, deque
from app.dag import DAG


class CycleError(ValueError):
    """Raised when a DAG contains a dependency cycle."""


def execution_layers(dag: DAG) -> list[list[str]]:
    """
    Group tasks into parallel execution waves using Kahn's algorithm.
    Tasks in the same inner list have all dependencies satisfied and can run together.
    """
    dag.validate()

    in_degree: dict[str, int] = {task_id: 0 for task_id in dag.tasks}
    dependents: dict[str, list[str]] = defaultdict(list)

    for task_id, task in dag.tasks.items():
        for dep in task.depends_on:
            dependents[dep].append(task_id)
            in_degree[task_id] += 1

    ready = deque(sorted(tid for tid, deg in in_degree.items() if deg == 0))
    layers: list[list[str]] = []
    visited = 0

    while ready:
        # Everything currently in the queue has 0 remaining upstream tasks
        current_layer = list(ready)
        ready.clear()
        layers.append(current_layer)

        next_ready: list[str] = []
        for task_id in current_layer:
            visited += 1
            for child in dependents[task_id]:
                in_degree[child] -= 1
                if in_degree[child] == 0:
                    next_ready.append(child)

        ready.extend(sorted(next_ready))

    if visited != len(dag.tasks):
        stuck = sorted(tid for tid, deg in in_degree.items() if deg > 0)
        raise CycleError(
            f"Cycle detected in DAG '{dag.dag_id}' involving tasks: {', '.join(stuck)}"
        )

    return layers


def topological_sort(dag: DAG) -> list[str]:
    """Return a flat valid execution order for all tasks in the DAG."""
    return [task_id for layer in execution_layers(dag) for task_id in layer]
