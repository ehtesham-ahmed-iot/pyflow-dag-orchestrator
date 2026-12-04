import pytest
from app.dag import DAG, Task
from dags.sales_report import dag as sales_dag


def test_create_dag_and_dependencies():
    dag = DAG("sample_etl")
    t1 = Task("extract", fn=lambda: "data")
    t2 = Task("transform", fn=lambda: "clean", depends_on=[t1])
    t3 = Task("load", fn=lambda: "saved", depends_on=["transform"])

    dag.add_task(t1)
    dag.add_task(t2)
    dag.add_task(t3)
    dag.validate()

    assert list(dag.tasks.keys()) == ["extract", "transform", "load"]
    assert dag.tasks["transform"].depends_on == ["extract"]
    assert dag.tasks["load"].depends_on == ["transform"]


def test_duplicate_task_raises():
    dag = DAG("dup_test")
    dag.add_task(Task("step1", fn=lambda: 1))
    with pytest.raises(ValueError, match="Duplicate task_id"):
        dag.add_task(Task("step1", fn=lambda: 2))


def test_unknown_dependency_raises():
    dag = DAG("missing_dep")
    dag.add_task(Task("step2", fn=lambda: 2, depends_on=["step1"]))
    with pytest.raises(ValueError, match="unknown task"):
        dag.validate()


def test_self_dependency_raises():
    dag = DAG("self_dep")
    dag.add_task(Task("loop", fn=lambda: 1, depends_on=["loop"]))
    with pytest.raises(ValueError, match="depend on itself"):
        dag.validate()


def test_sales_report_dag_structure(capsys):
    sales_dag.validate()
    sales_dag.print_tasks()
    out = capsys.readouterr().out

    assert "DAG: sales_report (5 tasks)" in out
    assert "fetch_orders" in out
    assert "clean_and_merge  [depends_on: fetch_orders, fetch_customers]" in out
