# Repository guidance

## 协作与 Git 约定
- 尽可能使用中文说明、讨论和记录项目开发事项。
- 开发新内容时从 `main` 创建工作分支；不要直接在 `main` 上开发。
- 可以提交变更，但未经用户允许，不要合并分支或推送到远端。
- 每次 Git 提交信息都要清楚说明变更的作用和功能，避免使用含糊的描述。

## Commands and prerequisites
- There is no root build. Run commands in the relevant subdirectory:
  - `server/`: `python -m pip install -r requirements.txt`, then `python run.py` (defaults to `0.0.0.0:8080`; override with `--port`). Use this entrypoint, not bare `uvicorn`: it also initializes configured tasks and starts the scheduler.
  - `website/`: `npm install`, then `npm run dev` (port 3000); `npm run build` produces `dist/`.
  - `client/` runs inside Minecraft OpenComputers/OpenOS, not a desktop Lua runtime. On the OC machine, run `run.lua --debug` for diagnostics.
- Backend requires MySQL; configure `MYSQL_*` and `SERVER_TOKEN` through environment variables or `server/.env.dev`. Run from `server/`: the explicit `.env.dev` lookup is relative to the working directory. Existing environment values win over `.env.dev`, which wins over `.env`.
- Importing the backend already attempts database initialization/device loading. Import-based smoke checks can block on MySQL; Python syntax checks do not validate database connectivity. `server/database.py` creates missing tables but does not migrate existing schemas.
- No automated test suite, CI, lint, or typecheck commands are configured. Available checks: `python -m compileall server` from root and `npm run build` from `website/`; client behavior needs an OC machine.

## Task flow and contracts
- `server/config.py` defines task groups, periodic tasks, triggers, timers, and actions. Follow changes across the FastAPI routes in `server/app/`, MySQL task storage in `server/utils/task.py`, and OC execution in `client/src/executor.lua`.
- Server actions/configuration emit **Lua source strings**, executed by the OC client with `load()`. Keep commands compatible with the globals exposed by `client/plugins/` (especially `ae`), not Python syntax. `client/setup.lua` has a fixed download manifest; optional plugins must be copied separately.
- Periodic `timer_task_config` jobs use `threading.Timer` in `server/utils/scheduler.py`; automation `timer_config` uses APScheduler in `server/utils/timer.py`. These are separate scheduling paths.
- `TaskManager.add_task` reuses IDs as an upsert and clears prior results. Fetching `/api/task/get` immediately marks the task `PENDING`; it is not a read-only inspection.
- `/api/task/status` defaults to `remove=true`, deleting completed tasks not declared in config. Pass `remove=false` when inspecting results without consuming them.
- The FastAPI `HTTPException` handler in `server/app/__init__.py` returns HTTP 200 for non-500 exceptions, including auth failures. Check the JSON `code`, not just HTTP status, in API verification.

## Frontend and deployment traps
- Backend URL/token are runtime browser settings (`website/src/utils/setting.js`, `requests.js`), not Vite environment variables. Set them in the website Settings; align the token with the server and `client/env.lua`.
- GTNH resource selection is hardcoded in `website/src/utils/items.js` and `website/src/main.js`; supplied item/fluid JSON targets GTNH 2.9.2 (with 2.8.0 data retained). Check both when changing supported game versions.
- Vue Router uses HTML5 history; production hosting needs SPA fallback to `index.html`.
- Do not assume Compose matches a locally built backend: `docker-compose.yml` uses published images and maps `8080:1030`, while `server/Dockerfile` runs the local entrypoint on 8080. `client/env.lua` also defaults to port 1030; reconcile ports for the chosen deployment.
- Compose has no MySQL service and its `env_file: .env` refers to a root file, not `server/.env`. Provision the database and deployment environment explicitly before starting it.
