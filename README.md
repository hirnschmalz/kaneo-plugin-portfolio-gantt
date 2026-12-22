# Kaneo Plugin: Portfolio Gantt

A Kaneo plugin that adds a workspace-level **Portfolio Gantt** page showing a Gantt chart across all projects the currently logged-in user has access to.

## Features

- Lists all projects in the workspace the user can access
- Fetches all tasks per project (with pagination support)
- Renders a shared timeline with tasks grouped under collapsible project headers
- Task bars span from `startDate` to `dueDate` (single-day if only one is set)
- Drag a bar to reschedule a task (updates via `PATCH /task/{id}`)
- Double-click a bar to open the task details
- A red "today" marker line on the timeline
- Loading, error, and empty states
- Uses Kaneo CSS variables for light/dark theme support

## Installation

### Option 1: As a workspace package in the Kaneo monorepo

1. Copy this plugin into `examples/plugins/portfolio-gantt/` in your Kaneo repo
2. Add `"kaneo-plugin-portfolio-gantt": "workspace:*"` to `examples/instance/package.json`
3. Run `pnpm install` then `pnpm --filter kaneo-plugin-portfolio-gantt build`
4. Import it in `examples/instance/kaneo.config.ts`:

   ```typescript
   import portfolioGantt from "kaneo-plugin-portfolio-gantt";

   export default defineConfig({
     plugins: [portfolioGantt()],
   });
   ```

5. Restart Kaneo, go to **Settings → Workspace → Plugins**, and enable **Portfolio Gantt**

### Option 2: As an npm dependency

1. Publish this package to npm (or use a Git URL dependency)
2. Add it to your `kaneo.config.ts`:

   ```typescript
   import portfolioGantt from "kaneo-plugin-portfolio-gantt";

   export default defineConfig({
     plugins: [portfolioGantt()],
   });
   ```

## Usage

After enabling the plugin in a workspace, a **Portfolio Gantt** entry appears in the workspace sidebar. Click it to see the Gantt chart.

## Development

```bash
pnpm install
pnpm --filter kaneo-plugin-portfolio-gantt build
# or
pnpm --filter kaneo-plugin-portfolio-gantt build --watch
```

## License

MIT
