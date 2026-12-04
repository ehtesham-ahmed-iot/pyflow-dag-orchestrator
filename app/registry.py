import importlib.util
from pathlib import Path
from sqlalchemy.orm import Session
from app.dag import DAG
from app.models import DagModel
from app.resolver import topological_sort


def load_dags(dags_dir: str = "dags") -> dict[str, DAG]:
    """Discover and validate all DAG objects defined in the dags/ folder."""
    found: dict[str, DAG] = {}
    base = Path(dags_dir)
    if not base.exists():
        return found

    for file_path in sorted(base.glob("*.py")):
        if file_path.name.startswith("_"):
            continue

        module_name = f"dags.{file_path.stem}"
        spec = importlib.util.spec_from_file_location(module_name, file_path)
        if spec is None or spec.loader is None:
            continue

        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        for value in vars(module).values():
            if isinstance(value, DAG):
                topological_sort(value)
                found[value.dag_id] = value

    return found


def sync_dags_to_db(db: Session, dags: dict[str, DAG]) -> None:
    for dag_id, dag in dags.items():
        row = db.get(DagModel, dag_id)
        if row is None:
            row = DagModel(
                id=dag_id,
                description=dag.description,
                schedule=dag.schedule,
                is_paused=dag.is_paused,
            )
            db.add(row)
        else:
            row.description = dag.description
            row.schedule = dag.schedule
    db.commit()
