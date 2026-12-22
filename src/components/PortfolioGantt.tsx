import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  useKaneoApi,
  useOpenTask,
  usePlugin,
  useToast,
  type WorkspacePageProps,
} from "@kaneo/plugin-sdk/web";
import { Spinner, Button } from "@kaneo/plugin-sdk/ui";

interface Task {
  id: string;
  projectId: string;
  title: string;
  number: number | null;
  status: string;
  priority: string;
  startDate: string | null;
  dueDate: string | null;
  assigneeName: string | null;
}

interface Project {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
}

interface BoardColumn {
  id: string;
  slug: string;
  name: string;
  isFinal: boolean;
  tasks: Task[];
}

interface BoardResponse {
  data: {
    id: string;
    name: string;
    slug: string;
    columns: BoardColumn[];
    plannedTasks: Task[];
    archivedTasks: Task[];
  };
  pagination: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const PIXELS_PER_DAY = 28;
const ROW_HEIGHT = 36;
const PROJECT_HEADER_HEIGHT = 40;
const HEADER_HEIGHT = 48;

function toDay(date: Date): number {
  return Math.floor(date.getTime() / MS_PER_DAY);
}

function fromDay(day: number): Date {
  return new Date(day * MS_PER_DAY);
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDateLong(d: Date): string {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

async function fetchAllTasks(
  api: ReturnType<typeof useKaneoApi>,
  projectId: string,
): Promise<Task[]> {
  const allTasks: Task[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    const response = await api.get<BoardResponse>(
      `/task/tasks/${projectId}?page=${page}&limit=100`,
    );
    const board = response.data;
    for (const col of board.columns) {
      allTasks.push(...col.tasks);
    }
    allTasks.push(...board.plannedTasks);
    totalPages = response.pagination.totalPages;
    page++;
  } while (page <= totalPages);

  return allTasks;
}

function usePortfolioData(workspaceId: string) {
  const api = useKaneoApi();
  const { id: pluginId } = usePlugin();

  const projectsQuery = useQuery({
    queryKey: [pluginId, "projects", workspaceId],
    queryFn: () => api.get<Project[]>(`/project?workspaceId=${workspaceId}`),
  });

  const projects = projectsQuery.data ?? [];
  const projectIdsKey = projects.map((p) => p.id).join(",");

  const tasksQuery = useQuery({
    queryKey: [pluginId, "all-tasks", workspaceId, projectIdsKey],
    queryFn: async () => {
      const result: Record<string, { project: Project; tasks: Task[] }> = {};
      await Promise.all(
        projects.map(async (project) => {
          const tasks = await fetchAllTasks(api, project.id);
          result[project.id] = { project, tasks };
        }),
      );
      return result;
    },
    enabled: projects.length > 0,
  });

  return {
    projects,
    projectTasks: tasksQuery.data,
    isLoading:
      projectsQuery.isLoading || (projects.length > 0 && tasksQuery.isLoading),
    error: projectsQuery.error || tasksQuery.error,
    refetch: () => {
      projectsQuery.refetch();
      tasksQuery.refetch();
    },
  };
}

interface GanttBarProps {
  task: Task;
  treeStart: number;
  pixelsPerDay: number;
  onDatesChanged: () => void;
}

function GanttBar({ task, treeStart, pixelsPerDay, onDatesChanged }: GanttBarProps) {
  const openTask = useOpenTask();
  const toast = useToast();
  const api = useKaneoApi();
  const queryClient = useQueryClient();
  const { id: pluginId } = usePlugin();
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragState = useRef<{
    startX: number;
    originalStartDay: number;
    originalDueDay: number;
  } | null>(null);

  const startDay = task.startDate
    ? toDay(new Date(task.startDate))
    : task.dueDate
      ? toDay(new Date(task.dueDate))
      : null;
  const dueDay = task.dueDate
    ? toDay(new Date(task.dueDate))
    : task.startDate
      ? toDay(new Date(task.startDate))
      : null;

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (startDay === null || dueDay === null) return;
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      dragState.current = {
        startX: e.clientX,
        originalStartDay: startDay,
        originalDueDay: dueDay,
      };
    },
    [startDay, dueDay],
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragState.current) return;
      const deltaDays = Math.round(
        (e.clientX - dragState.current.startX) / pixelsPerDay,
      );
      setDragOffset(deltaDays * pixelsPerDay);
    };

    const handleMouseUp = async (e: MouseEvent) => {
      setIsDragging(false);
      if (!dragState.current) return;
      const deltaDays = Math.round(
        (e.clientX - dragState.current.startX) / pixelsPerDay,
      );
      setDragOffset(0);

      if (deltaDays === 0) {
        dragState.current = null;
        return;
      }

      const newStart = fromDay(dragState.current.originalStartDay + deltaDays);
      const newDue = fromDay(dragState.current.originalDueDay + deltaDays);
      dragState.current = null;

      try {
        await api.patch(`/task/${task.id}`, {
          startDate: newStart.toISOString(),
          dueDate: newDue.toISOString(),
        });
        toast.success("Task dates updated");
        queryClient.invalidateQueries({
          queryKey: [pluginId, "all-tasks"],
        });
        onDatesChanged();
      } catch {
        toast.error("Failed to update task dates");
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, pixelsPerDay, task.id, api, toast, queryClient, pluginId, onDatesChanged]);

  if (startDay === null || dueDay === null) return null;

  const left = (startDay - treeStart) * pixelsPerDay + dragOffset;
  const width = Math.max((dueDay - startDay + 1) * pixelsPerDay, pixelsPerDay);

  const startLabel = task.startDate
    ? formatDateLong(new Date(task.startDate))
    : "—";
  const dueLabel = task.dueDate
    ? formatDateLong(new Date(task.dueDate))
    : "—";

  return (
    <div
      className={`portfolio-gantt-bar ${isDragging ? "portfolio-gantt-bar--dragging" : ""}`}
      style={{
        left: `${left}px`,
        width: `${width}px`,
        top: "4px",
        height: `${ROW_HEIGHT - 8}px`,
      }}
      onMouseDown={handleMouseDown}
      onDoubleClick={() => openTask(task.id)}
      title={`${task.title}\n${startLabel} → ${dueLabel}\nDrag to reschedule, double-click to open`}
    >
      <span className="portfolio-gantt-bar-label">{task.title}</span>
    </div>
  );
}

function TimelineHeader({
  treeStart,
  totalDays,
  pixelsPerDay,
}: {
  treeStart: number;
  totalDays: number;
  pixelsPerDay: number;
}) {
  const markers: React.ReactNode[] = [];
  const startDate = fromDay(treeStart);
  const endDate = fromDay(treeStart + totalDays);

  const totalMs = endDate.getTime() - startDate.getTime();
  const days = totalMs / MS_PER_DAY;
  let intervalDays: number;
  if (days <= 14) intervalDays = 1;
  else if (days <= 60) intervalDays = 7;
  else if (days <= 180) intervalDays = 14;
  else intervalDays = 30;

  for (let d = treeStart; d <= treeStart + totalDays; d += intervalDays) {
    const date = fromDay(d);
    markers.push(
      <div
        key={d}
        className="portfolio-gantt-header-marker"
        style={{ left: `${(d - treeStart) * pixelsPerDay}px` }}
      >
        <span>{formatDate(date)}</span>
      </div>,
    );
  }

  // Today marker
  const todayDay = toDay(new Date());
  if (todayDay >= treeStart && todayDay <= treeStart + totalDays) {
    markers.push(
      <div
        key="today"
        className="portfolio-gantt-header-today"
        style={{ left: `${(todayDay - treeStart) * pixelsPerDay}px` }}
      />,
    );
  }

  return (
    <div
      className="portfolio-gantt-header"
      style={{ height: `${HEADER_HEIGHT}px`, width: `${totalDays * pixelsPerDay}px` }}
    >
      {markers}
    </div>
  );
}

export function PortfolioGantt({ workspaceId }: WorkspacePageProps) {
  const { projects, projectTasks, isLoading, error, refetch } =
    usePortfolioData(workspaceId);
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();
  const { id: pluginId } = usePlugin();

  const handleDatesChanged = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [pluginId, "all-tasks"] });
  }, [queryClient, pluginId]);

  const { treeStart, totalDays } = useMemo(() => {
    if (!projectTasks) return { treeStart: toDay(new Date()), totalDays: 30 };

    let minDay = Infinity;
    let maxDay = -Infinity;

    for (const { tasks } of Object.values(projectTasks)) {
      for (const task of tasks) {
        if (task.startDate) {
          const d = toDay(new Date(task.startDate));
          if (d < minDay) minDay = d;
          if (d > maxDay) maxDay = d;
        }
        if (task.dueDate) {
          const d = toDay(new Date(task.dueDate));
          if (d < minDay) minDay = d;
          if (d > maxDay) maxDay = d;
        }
      }
    }

    if (minDay === Infinity || maxDay === -Infinity) {
      const today = toDay(new Date());
      return { treeStart: today - 7, totalDays: 30 };
    }

    const paddedStart = minDay - 3;
    const paddedEnd = maxDay + 7;
    return { treeStart: paddedStart, totalDays: paddedEnd - paddedStart + 1 };
  }, [projectTasks]);

  const toggleProject = (projectId: string) => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="portfolio-gantt-loading">
        <Spinner />
        <span>Loading projects and tasks…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="portfolio-gantt-error">
        <p>Failed to load portfolio data.</p>
        <Button variant="outline" onClick={refetch}>
          Retry
        </Button>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="portfolio-gantt-empty">
        <p>No projects found in this workspace.</p>
      </div>
    );
  }

  const hasDatedTasks = projectTasks
    ? Object.values(projectTasks).some((pt) =>
        pt.tasks.some((t) => t.startDate || t.dueDate),
      )
    : false;

  if (!hasDatedTasks) {
    return (
      <div className="portfolio-gantt-empty">
        <p>No tasks with start or due dates found.</p>
        <p className="portfolio-gantt-empty-hint">
          Add a start date or due date to tasks to see them on the Gantt chart.
        </p>
      </div>
    );
  }

  const timelineWidth = totalDays * PIXELS_PER_DAY;

  return (
    <div className="portfolio-gantt">
      <div className="portfolio-gantt-toolbar">
        <h2>Portfolio Gantt</h2>
        <span className="portfolio-gantt-toolbar-info">
          {projects.length} project{projects.length !== 1 ? "s" : ""},{" "}
          {formatDateLong(fromDay(treeStart))} –{" "}
          {formatDateLong(fromDay(treeStart + totalDays - 1))}
        </span>
      </div>
      <div className="portfolio-gantt-scroll">
        <div className="portfolio-gantt-canvas" style={{ width: timelineWidth }}>
          <TimelineHeader
            treeStart={treeStart}
            totalDays={totalDays}
            pixelsPerDay={PIXELS_PER_DAY}
          />
          <div className="portfolio-gantt-body">
            {projects.map((project) => {
              const pt = projectTasks?.[project.id];
              const tasks = pt?.tasks.filter((t) => t.startDate || t.dueDate) ?? [];
              const isCollapsed = collapsedProjects.has(project.id);

              return (
                <div key={project.id} className="portfolio-gantt-project">
                  <div
                    className="portfolio-gantt-project-header"
                    style={{ height: `${PROJECT_HEADER_HEIGHT}px` }}
                    onClick={() => toggleProject(project.id)}
                  >
                    <span className="portfolio-gantt-project-toggle">
                      {isCollapsed ? "▶" : "▼"}
                    </span>
                    {project.icon && (
                      <span className="portfolio-gantt-project-icon">
                        {project.icon}
                      </span>
                    )}
                    <span className="portfolio-gantt-project-name">
                      {project.name}
                    </span>
                    <span className="portfolio-gantt-project-count">
                      {tasks.length} task{tasks.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  {!isCollapsed &&
                    tasks.map((task) => (
                      <div
                        key={task.id}
                        className="portfolio-gantt-row"
                        style={{ height: `${ROW_HEIGHT}px` }}
                      >
                        <GanttBar
                          task={task}
                          treeStart={treeStart}
                          pixelsPerDay={PIXELS_PER_DAY}
                          onDatesChanged={handleDatesChanged}
                        />
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
