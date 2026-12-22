import { defineWeb } from "@kaneo/plugin-sdk/web";
import { PortfolioGantt } from "./components/PortfolioGantt.js";
import "./web.css";

export default defineWeb({
  pages: [
    {
      id: "portfolio-gantt",
      title: "Portfolio Gantt",
      component: PortfolioGantt,
    },
  ],
  translations: {
    "en-US": {
      loading: "Loading projects and tasks…",
      noProjects: "No projects found in this workspace.",
      noDatedTasks: "No tasks with start or due dates found.",
      noDatedTasksHint:
        "Add a start date or due date to tasks to see them on the Gantt chart.",
      updateSuccess: "Task dates updated",
      updateError: "Failed to update task dates",
      retry: "Retry",
      loadFailed: "Failed to load portfolio data.",
    },
  },
});
