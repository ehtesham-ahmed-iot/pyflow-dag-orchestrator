import { useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import { GitBranch } from "lucide-react";
import { EmptyState } from "./UiPrimitives";
import { formatDuration, getTaskDisplayStatus } from "../utils/format";

const NODE_THEMES = {
  waiting: {
    border: "var(--status-waiting)",
    bg: "var(--status-waiting-bg)",
    dot: "var(--status-waiting)",
    label: "Waiting",
  },
  ready: {
    border: "var(--status-ready)",
    bg: "var(--status-ready-bg)",
    dot: "var(--status-ready)",
    label: "Ready",
  },
  running: {
    border: "var(--status-running)",
    bg: "var(--status-running-bg)",
    dot: "var(--status-running)",
    label: "Running",
  },
  success: {
    border: "var(--status-success)",
    bg: "var(--status-success-bg)",
    dot: "var(--status-success)",
    label: "Success",
  },
  failed: {
    border: "var(--status-failed)",
    bg: "var(--status-failed-bg)",
    dot: "var(--status-failed)",
    label: "Failed",
  },
};

function DagTaskNode({ data }) {
  const palette = NODE_THEMES[data.visualStatus] || NODE_THEMES.waiting;
  const isRunning = data.visualStatus === "running";

  return (
    <div
      className={`min-w-[225px] rounded-[var(--radius-md)] border-2 px-4 py-3 transition-all duration-200 cursor-pointer ${
        isRunning ? "node-pulse" : ""
      }`}
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: data.isSelected ? "var(--brand)" : palette.border,
        boxShadow: data.isSelected
          ? "0 0 0 3px var(--brand-soft)"
          : "var(--shadow-sm)",
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{
          background: palette.dot,
          border: "none",
          width: 8,
          height: 8,
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold font-mono text-[var(--text-primary)] truncate">
          {data.taskId}
        </span>
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            isRunning ? "animate-ping" : ""
          }`}
          style={{ backgroundColor: palette.dot }}
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
        <span
          className="px-1.5 py-0.5 rounded font-medium capitalize"
          style={{ color: palette.dot, backgroundColor: palette.bg }}
        >
          {palette.label}
        </span>
        <span className="text-[var(--text-muted)] tabular-nums">
          {data.duration != null
            ? formatDuration(data.duration)
            : data.retries > 0
              ? `retries: ${data.retries}`
              : "ready"}
        </span>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        style={{
          background: palette.dot,
          border: "none",
          width: 8,
          height: 8,
        }}
      />
    </div>
  );
}

const NODE_TYPES = { taskNode: DagTaskNode };

function ReactFlowCanvas({
  computedNodes,
  computedEdges,
  selectedTaskId,
  onSelectTask,
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState(computedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(computedEdges);

  useEffect(() => {
    setNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return computedNodes.map((next) => {
        const existing = prevById.get(next.id);
        return existing
          ? { ...existing, position: next.position, data: next.data }
          : next;
      });
    });
    setEdges(computedEdges);
  }, [computedNodes, computedEdges, setNodes, setEdges]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      nodeTypes={NODE_TYPES}
      fitView
      fitViewOptions={{ padding: 0.24 }}
      nodesConnectable={false}
      elementsSelectable={true}
      onNodeClick={(_event, node) =>
        onSelectTask(selectedTaskId === node.id ? null : node.id)
      }
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={20} size={1} color="var(--border)" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export default function DagGraph({
  dagDetail,
  activeRun,
  selectedTaskId,
  onSelectTask,
}) {
  const { computedNodes, computedEdges } = useMemo(() => {
    if (!dagDetail || !dagDetail.tasks) {
      return { computedNodes: [], computedEdges: [] };
    }

    const layers = dagDetail.layers || [dagDetail.tasks.map((t) => t.task_id)];
    const dagTaskDefById = {};
    for (const t of dagDetail.tasks) dagTaskDefById[t.task_id] = t;

    const runTasksById = {};
    for (const rt of activeRun?.tasks || []) runTasksById[rt.task_id] = rt;

    const maxRows = Math.max(...layers.map((l) => l.length), 1);
    const colGap = 290;
    const rowGap = 120;

    const builtNodes = [];
    const statusByTask = {};

    layers.forEach((layer, colIdx) => {
      const colHeight = layer.length * rowGap;
      const totalHeight = maxRows * rowGap;
      const offsetY = Math.max(24, (totalHeight - colHeight) / 2 + 24);

      layer.forEach((taskId, rowIdx) => {
        const def = dagTaskDefById[taskId] || {};
        const rt = runTasksById[taskId];
        const visualStatus = getTaskDisplayStatus(
          taskId,
          runTasksById,
          dagTaskDefById
        );
        statusByTask[taskId] = visualStatus;

        builtNodes.push({
          id: taskId,
          type: "taskNode",
          position: { x: 32 + colIdx * colGap, y: offsetY + rowIdx * rowGap },
          draggable: false,
          data: {
            taskId,
            visualStatus,
            duration: rt?.duration_seconds ?? null,
            retries: def.retries ?? 0,
            isSelected: selectedTaskId === taskId,
          },
        });
      });
    });

    const builtEdges = [];
    const runIsActive = activeRun?.status === "running";
    for (const task of dagDetail.tasks) {
      for (const dep of task.depends_on || []) {
        const targetState = statusByTask[task.task_id] || "waiting";
        const sourceState = statusByTask[dep] || "waiting";
        const isAnimated =
          targetState === "running" ||
          (runIsActive && sourceState === "success" && targetState === "ready");

        const edgeColor =
          targetState === "failed"
            ? "var(--status-failed)"
            : targetState === "running"
              ? "var(--status-running)"
              : sourceState === "success" && targetState === "success"
                ? "var(--status-success)"
                : sourceState === "success" && targetState === "ready"
                  ? "var(--status-ready)"
                  : "var(--border-strong)";

        builtEdges.push({
          id: `${dep}->${task.task_id}`,
          source: dep,
          target: task.task_id,
          type: "smoothstep",
          animated: isAnimated,
          style: { stroke: edgeColor, strokeWidth: isAnimated ? 2.4 : 1.8 },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: edgeColor,
            width: 16,
            height: 16,
          },
        });
      }
    }

    return { computedNodes: builtNodes, computedEdges: builtEdges };
  }, [dagDetail, activeRun, selectedTaskId]);

  if (!dagDetail) {
    return (
      <EmptyState
        icon={GitBranch}
        title="Select a DAG"
        description="Choose a DAG from the list to inspect its dependency graph and task states."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-[var(--text-secondary)]">
          Click any task node to filter logs below
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {Object.entries(NODE_THEMES).map(([key, cfg]) => (
            <span
              key={key}
              className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]"
            >
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: cfg.dot }}
              />
              {cfg.label}
            </span>
          ))}
        </div>
      </div>

      <div
        className="w-full h-[360px] rounded-[var(--radius-md)] border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border)",
        }}
      >
        <ReactFlowCanvas
          key={dagDetail.dag_id}
          computedNodes={computedNodes}
          computedEdges={computedEdges}
          selectedTaskId={selectedTaskId}
          onSelectTask={onSelectTask}
        />
      </div>
    </div>
  );
}
