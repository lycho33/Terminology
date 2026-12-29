# Terminology frontend

The React app searches for terms, shows saved diagrams and submits edits.
[Vite](vite.config.ts) serves the development app on port 3030.
[HTTP actions](src/actions.tsx) send requests to the API on port 8000.

## Run the frontend

Run these commands from the repository root. Use this option when the API
is already running and port 3030 is free.

```sh
npm ci --prefix frontend
npm run dev --prefix frontend
```

Open [Terminology](http://localhost:3030). The development server does not
start FastAPI or Neo4j. To start all three services together, use the
[container instructions](../README.md#running-the-containers) instead.

## Check a change

From the repository root, install dependencies with `npm ci --prefix frontend`
if necessary. Then run the checks.

```sh
npm test --prefix frontend
npm run lint --prefix frontend
npm run build --prefix frontend
```

The [lint configuration](eslint.config.js) covers the application and test
runner. The build checks TypeScript before Vite creates the production files.

For browser tests, leave local servers running on ports 3030 and 8000. Follow the
[E2E guide](../docs/e2e-testing.md). The test runner starts its own application
and database.
