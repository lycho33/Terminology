# How Terminology runs in Docker

Run `docker compose up --build` from the repository root. Open [Terminology](http://localhost:3030/).

## Why the web app mounts only `src`

The old setup mounted `./frontend` over `/app` and reused a separate volume at
`/app/node_modules`. That volume hid the packages in the rebuilt image.
For example, the image had DOMPurify 3.5.1, but Vite could not find it.

[Compose now mounts only `./frontend/src`](../docker-compose.yml#L52-L53) at
`/app/src`. Vite can reload source edits and use the image’s `/app/node_modules`.

When either package file changes, [Docker runs `npm ci`](../frontend/Dockerfile.dev#L4-L6)
to install the versions in `package-lock.json`. If the build inputs stay the same,
Docker can reuse the cached installation. No volume renewal is necessary.

[![The web app uses dependencies from its image. Browser requests to Vite and FastAPI, the Neo4j query, and the host directories mounted in each container](containerization.svg)](containerization.svg)

The browser uses published ports on `localhost`. The API uses the service name `neo4j` on the Compose network.

See [the search request](../frontend/src/actions.tsx#L14) and
[the Neo4j driver setup](../api/main.py#L26-L37).

## What starts first?

```mermaid
flowchart LR
    db["Start neo4j"] -->|"HTTP health check passes"| api["Start api"]
    api -->|"Container starts"| web["Start web-app"]
    api -->|"FastAPI startup"| ready["Verify database connection and ensure term name constraint"]
```

1. Compose starts `neo4j` from `neo4j:latest`. Docker checks the
   [Neo4j Browser endpoint](http://localhost:7474/) from inside the container
   every 10 seconds. The timeout is 5 seconds. The start period is 10 seconds.
   Docker marks the container unhealthy after five consecutive counted failures.
2. The API waits for `service_healthy`. The HTTP check only tests port 7474.
   FastAPI then checks its own database connection and sets up the term name constraint.
3. The web app waits for `service_started`. Vite can start before FastAPI
   finishes those checks. If the first search fails, check `docker compose logs api`.

See [Compose startup conditions and ports](../docker-compose.yml#L1-L51).

## What stays on the host?

Each row is a bind mount. Changes on either side are visible on the other side.

| Host directory | Container path | Purpose |
| --- | --- | --- |
| `./frontend/src` | `web-app` → `/app/src` | Let Vite detect source edits. Keep the image's Linux packages in `/app/node_modules` visible. |
| `./api` | `api` → `/api` | Let the Python watcher detect edits. Python packages stay in the image outside `/api`. |
| `$HOME/neo4j/data` | `neo4j` → `/data` | Keep graph data when Docker replaces the container. |
| `$HOME/neo4j/logs` | `neo4j` → `/logs` | Keep logs available on the host for diagnosis. |
| `$HOME/neo4j/config` | `neo4j` → `/config` | Make host configuration files available at this path. |
| `$HOME/neo4j/plugins` | `neo4j` → `/plugins` | Make plugin files available across container replacements. |

[Compose](../docker-compose.yml#L38-L55) also reads `.env` to set API
environment variables. It does not mount that file.

## What happens when you save a file?

- **React or CSS** — Save a file under `frontend/src`. Vite polls files
  for changes because Docker can miss file events from the host.
  [Vite](../frontend/vite.config.ts#L14-L16) sets `usePolling: true`.
  [Compose](../docker-compose.yml#L52-L55) also sets `CHOKIDAR_USEPOLLING=true`.
  Both settings enable the same watcher. The current watcher checks text files
  every 100 ms. Vite sends updates to the browser over a WebSocket.
- **Python** — Save a Python file under `api`. [FastAPI dev](../Dockerfile.api#L7)
  uses WatchFiles to watch `/api`. It restarts the server process.
  Compose does not force a polling interval. Send the request again to see the change.
- **Neo4j** — The 10-second check tests service health. It does not
  watch files or reload database configuration.

## When do you need another build?

Run `docker compose up --build` after changes outside the mounted source
directories, such as edits to `frontend/public`, `index.html`, or `vite.config.ts`.

| Dependency change | What the build does |
| --- | --- |
| Frontend package | [Dockerfile.dev](../frontend/Dockerfile.dev#L4-L6) copies both package files before running `npm ci`. Update `package.json` and `package-lock.json` together. |
| Python package | [Dockerfile.api](../Dockerfile.api#L4-L5) installs packages from the root `requirements.txt`. |

Docker can reuse each install step while its inputs stay the same.
[.dockerignore](../frontend/.dockerignore) excludes local `node_modules` and `dist`.
For example, when a build installs DOMPurify, Vite sees that copy because
no volume covers `/app/node_modules`. You do not need to renew a volume.
