# Architecture

## Application architecture

```mermaid
flowchart LR
    user@{ icon: "mdi:account-circle", label: "User" }
    ui["React UI"]
    api["FastAPI"]
    db[("Neo4j Database")]

    user --> ui
    ui <--> api
    api <--> db
    api -->|POST /model/chat| host["Host model server on port 9001"]
    api -->|GET /model/health| health["llama-cpp on port 9000"]
```

React sends term requests to FastAPI. The API uses the Neo4j driver to read
and write terms. The diagram shows the two model request targets in
[the API](api/main.py). The [Compose file](docker-compose.yml) does not start
either model server. A health check on port 9000 cannot confirm that the
chat server on port 9001 is available.

## CRUD and persistence boundaries

| User action   | HTTP request                | Neo4j operation  |
| ------------- | --------------------------- | ---------------- |
| Search names  | `GET /terms/?q=graph`       | `MATCH` contains |
| Open one term | `GET /terms/{term_name}`    | `MATCH` by name  |
| Create a term | `POST /terms/`              | `CREATE`         |
| Edit a term   | `PATCH /terms/{term_name}`  | `MATCH` / `SET`  |
| Delete a term | `DELETE /terms/{term_id}`   | `DETACH DELETE`  |

Search trims the query and matches any part of a name without regard to case.
Opening a result uses its full name. Deletion uses the term ID.

## Where we're heading (working sketches)

These two diagrams are redrawn from whiteboard sketches. They describe
what we are *considering*, not what is built; the Mermaid diagram above is the
current state. Edit the `.svg` files directly and re-export the `.png` when they
change.

### Architecture vision

Local-first desktop app, a model router that fans out to local models and to
Claude via MCP, and a sandboxed Docker runner for diagram rendering.

![Architecture vision](assets/architecture-vision.svg)

### How a term becomes a diagram

The prompting pipeline: four prompt dimensions (term, classification,
abstraction level, visual format), model call, validation loop, render, and
attach back to the knowledge graph.

![How a term becomes a diagram](assets/learning-flow.svg)

PNG exports live next to the SVGs in `assets/` for Slack and slides.
