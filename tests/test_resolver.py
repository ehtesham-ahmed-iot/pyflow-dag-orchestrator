import pytest
from app.dag import DAG, Task
from app.resolver import CycleError, execution_layers, topological_sort
from dags.sales_report import dag as sales_dag


def _noop():
    return None


def test_linear_dag_order():
    dag = DAG("linear")
    dag.add_task(Task("step1", fn=_noop))
    dag.add_task(Task("step2", fn=_noop, depends_on=["step1"]))
    dag.add_task(Task("step3", fn=_noop, depends_on=["step2"]))

    assert topological_sort(dag) == ["step1", "step2", "step3"]
    assert execution_layers(dag) == [["step1"], ["step2"], ["step3"]]


def test_parallel_diamond_dag():
    dag = DAG("diamond")
    dag.add_task(Task("extract", fn=_noop))
    dag.add_task(Task("transform_a", fn=_noop, depends_on=["extract"]))
    dag.add_task(Task("transform_b", fn=_noop, depends_on=["extract"]))
    dag.add_task(Task("load", fn=_noop, depends_on=["transform_a", "transform_b"]))

    layers = execution_layers(dag)
    assert layers == [
        ["extract"],
        ["transform_a", "transform_b"],
        ["load"],
    ]
    order = topological_sort(dag)
    assert order[0] == "extract"
    assert order[-1] == "load"


def test_sales_report_layers():
    layers = execution_layers(sales_dag)
    assert layers == [
        ["fetch_customers", "fetch_orders"],
        ["clean_and_merge"],
        ["calc_daily_totals"],
        ["send_summary"],
    ]


def test_two_node_cycle_raises():
    dag = DAG("two_cycle")
    dag.add_task(Task("a", fn=_noop, depends_on=["b"]))
    dag.add_task(Task("b", fn=_noop, depends_on=["a"]))

    with pytest.raises(CycleError, match="Cycle detected"):
        topological_sort(dag)


def test_three_node_cycle_raises():
    dag = DAG("three_cycle")
    dag.add_task(Task("a", fn=_noop, depends_on=["c"]))
    dag.add_task(Task("b", fn=_noop, depends_on=["a"]))
    dag.add_task(Task("c", fn=_noop, depends_on=["b"]))

    with pytest.raises(CycleError, match="a, b, c"):
        execution_layers(dag)


def test_partial_cycle_after_valid_root():
    dag = DAG("partial_cycle")
    dag.add_task(Task("start", fn=_noop))
    dag.add_task(Task("x", fn=_noop, depends_on=["start", "y"]))
    dag.add_task(Task("y", fn=_noop, depends_on=["x"]))

    with pytest.raises(CycleError, match="x, y"):
        topological_sort(dag)


def test_single_task_and_disconnected_roots():
    dag = DAG("multi_root")
    dag.add_task(Task("job_b", fn=_noop))
    dag.add_task(Task("job_a", fn=_noop))

    assert execution_layers(dag) == [["job_a", "job_b"]]
    assert topological_sort(dag) == ["job_a", "job_b"]
