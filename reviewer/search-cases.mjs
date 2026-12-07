const terms = "frontend/src/terms/Term.tsx";
const hooks = "frontend/src/hooks.tsx";
const actions = "frontend/src/actions.tsx";
const searchSpec = "frontend/e2e/search.spec.mjs";
const crudSpec = "frontend/e2e/crud.spec.mjs";
const failureSpec = "frontend/e2e/failures.spec.mjs";
const apiSpec = "tests/test_api.py";

const scope = (name, path, start, end, line, detail) => ({ name, path, start, end, line, detail });
const form = (line, detail) => scope("handleSearchSubmit", terms, 21, 35, line, detail);
const results = (line, detail) => scope("TermsList", terms, 437, 490, line, detail);
const request = (line, detail) => scope("searchTerms", actions, 11, 46, line, detail);
const route = (line, detail) => scope("search_terms", "api/main.py", 64, 77, line, detail);
const retry = scope("TermProvider", "frontend/src/provider.tsx", 12, 81, 69, "Retry reruns the same search query.");
const evidence = (label, path, line, assertion) => ({ label, path, line, assertion });
const gap = (title, missing, observed, label, path, line) => ({ title, missing, observed, label, path, line });

export const searchCases = [
  {
    id: "normalized-search",
    layers: ["frontend", "api"],
    name: "Spaces, case, and punctuation",
    detail: "Submit a mixed-case fragment with spaces and URL characters. The search finds terms with the fragment at the start or inside the name.",
    clip: "normalized-search",
    recording: "Recorded with the actual app, API, and test database.",
    functions: [
      form(25, "Trim the input before submitting the query."),
      request(17, "Encode the fragment as a single URL query parameter."),
      route(70, "Match the fragment without regard to case. Pass the trimmed text as a bound parameter."),
    ],
    evidence: [
      evidence("API contract test", apiSpec, 65, "Checks the response list and the bound parameter with a stubbed driver."),
    ],
    newCoverage: [
      evidence("prefix and interior browser test", searchSpec, 18, "Explicitly checks that the fragment starts one name and appears inside the other. Then checks that the trimmed query returns both IDs."),
    ],
  },
  {
    id: "blank-search",
    layers: ["frontend"],
    name: "Blank search",
    detail: "Submit spaces before a search and again with results on screen. The form shows a message and keeps the existing result.",
    clip: "blank-search",
    recording: "Recorded with the actual app and API. The blank submission sent zero search requests.",
    functions: [
      form(26, "Return before sending a request when the trimmed query is empty."),
      scope("TermSearchForm", terms, 10, 76, 56, "Link the input to the validation message and mark it invalid."),
    ],
    evidence: [
      evidence("browser test", searchSpec, 40, "Checks the accessible message, zero requests for spaces, and a successful search after correction."),
    ],
    newCoverage: [
      evidence("blank input with visible results", searchSpec, 52, "Checks that the result card stays visible and the request count stays at one when the next query is blank."),
    ],
  },
  {
    id: "pending-search",
    layers: ["frontend"],
    name: "Duplicate submit",
    detail: "Edit the input and press Enter while a search is pending. The first response arrives before the user submits the new query.",
    clip: "pending-search",
    recording: "Recorded with one real response held briefly to expose the loading state.",
    functions: [
      form(24, "Stop a second submit while the first request is pending."),
      scope("TermSearchForm", terms, 10, 76, 58, "Disable Search and display Searching while the request is pending."),
    ],
    evidence: [
      evidence("delayed-response browser test", searchSpec, 63, "Checks the disabled Search button, the Searching status, and a total of one request after Enter."),
    ],
    newCoverage: [
      evidence("edit during a pending search", searchSpec, 69, "Checks that Enter sends no second request, the first result appears, and the edited input stays. A later submit shows the new result."),
    ],
  },
  {
    id: "no-matches",
    layers: ["frontend", "api"],
    name: "No matches",
    detail: "Search for a missing term. The app reports no matches and keeps the search text.",
    clip: "no-matches",
    recording: "Recorded with an actual HTTP 404 and TERM_NOT_FOUND from the test database.",
    functions: [
      results(451, "Show no matches for 404 with TERM_NOT_FOUND or for a successful empty list."),
      route(76, "Return a 404 with the stable TERM_NOT_FOUND code when the query returns no rows."),
    ],
    evidence: [
      evidence("API contract test", apiSpec, 71, "Checks the 404 and TERM_NOT_FOUND response with a stubbed driver."),
      evidence("real-stack browser test", crudSpec, 74, "Checks the no-matches status and the absence of a service alert after a real search for a missing term."),
      evidence("simulated browser test", searchSpec, 133, "Checks that a successful empty list produces a status message and keeps the input."),
    ],
  },
  {
    id: "service-failure",
    layers: ["frontend", "api"],
    name: "Service error and retry",
    detail: "The first retry gets another 503. The app keeps the error and the query. After the service recovers, the next retry shows a match.",
    clip: "service-failure",
    recording: "Recorded with two simulated 503 responses followed by a real request to the test database.",
    functions: [
      results(460, "Show a search error and give the user a Retry search button."),
      request(24, "Read the error from the unsuccessful response."),
      retry,
      route(66, "Run the database query. The API's database exception handler supplies the error response."),
    ],
    evidence: [
      evidence("simulated browser tests", searchSpec, 96, "Checks 503, an unrelated 404, and a non-JSON 500. Each test checks retained input and retry."),
      evidence("database outage browser test", searchSpec, 141, "Stops the test database, checks 503 with DATABASE_UNAVAILABLE, then restores it and checks Retry."),
      evidence("API contract test", apiSpec, 219, "Checks the 503 and 500 error codes when the database driver throws, with internal messages omitted."),
    ],
    newCoverage: [
      evidence("retry during a simulated failure", searchSpec, 121, "For three simulated HTTP errors, checks that Retry sends another request, the same alert and input remain, and a later retry recovers. The real outage test retries after the database restarts."),
    ],
  },
  {
    id: "invalid-response",
    layers: ["frontend"],
    name: "Invalid response",
    detail: "The request returns HTTP 200 with invalid JSON. The app shows an error and offers Retry.",
    clip: "invalid-response",
    recording: "Recorded with two simulated malformed HTTP 200 responses followed by a real request.",
    functions: [
      request(29, "Require valid JSON with an array and string IDs and names."),
      results(468, "Show the response error with the option to retry."),
      retry,
    ],
    evidence: [
      evidence("simulated browser tests", searchSpec, 100, "Checks malformed JSON, a response of the wrong type, and invalid term entries. Each test checks manual recovery."),
    ],
    newCoverage: [
      evidence("retry with an invalid response", searchSpec, 121, "Checks that a retry with the same invalid response preserves the alert and query before a later retry succeeds."),
    ],
  },
  {
    id: "network-failure",
    layers: ["frontend"],
    name: "Network failure",
    detail: "The request cannot reach the search service. The app keeps the query and offers Retry.",
    clip: "network-failure",
    recording: "Recorded with two aborted browser requests followed by a real request.",
    functions: [
      request(20, "Turn a fetch failure into a message the form can display."),
      results(468, "Show the network error with the option to retry."),
      retry,
    ],
    evidence: [
      evidence("simulated browser test", searchSpec, 103, "Aborts the request, checks the network message and retained input, then checks manual recovery."),
      evidence("API outage browser test", failureSpec, 237, "Restarts the test API, retries the search, and opens the matching term."),
    ],
    newCoverage: [
      evidence("retry with an aborted request", searchSpec, 121, "Checks that another network failure on Retry preserves the alert and query. Retry succeeds when the request reaches the service."),
    ],
  },
  {
    id: "missing-query",
    layers: ["api"],
    name: "Missing query parameter",
    detail: "The API receives a search request without q.",
    observation: "GET /terms/\nHTTP 422\nerrors[0].code = FIELD_REQUIRED\nerrors[0].field = q",
    recording: "Response observed from FastAPI in the isolated test stack.",
    functions: [
      route(65, "FastAPI requires q before it runs the route function."),
    ],
    evidence: [
      evidence("API contract test", apiSpec, 79, "Checks HTTP 422, the FIELD_REQUIRED code for q, and zero database queries."),
    ],
  },
  {
    id: "blank-query",
    layers: ["api"],
    name: "Blank query parameter",
    detail: "Send q with an empty value or with only spaces directly to the API.",
    observation: "GET /terms/?q= and GET /terms/?q=%20%20%20\nHTTP 200 for each request\nBoth seeded terms appear in each response.",
    recording: "Responses observed from FastAPI and Neo4j in the isolated test stack.",
    functions: [
      route(73, "Trim the supplied query before matching it against stored names."),
    ],
    newCoverage: [
      evidence("blank API query test", searchSpec, 87, "Checks that both an empty q and a space-only q return HTTP 200 and include the two saved fixture IDs."),
    ],
  },
  {
    id: "repeat-after-rename",
    layers: ["frontend"],
    name: "Search again after a rename",
    detail: "Search for base, rename Graph database to Graph catalog, then search for base again.",
    clip: "repeat-after-rename",
    recording: "Recorded from the isolated stack with the fragment base. The added test submits the previous full name through the same search endpoint.",
    functions: [
      scope("useUpdateTerm", hooks, 48, 57, 54, "Invalidate cached search queries after a successful edit."),
      results(451, "Use the result of the new request to show the no-matches status."),
    ],
    evidence: [
      evidence("rename browser test", crudSpec, 119, "Checks that the rename keeps the term ID and the old detail URL returns HTTP 404."),
    ],
    newCoverage: [
      evidence("repeated search after rename", crudSpec, 128, "Checks that the same page makes a fresh request for the previous name, receives TERM_NOT_FOUND, and removes the old result."),
    ],
  },
  {
    id: "repeat-after-create",
    layers: ["frontend"],
    name: "Search again after creating a match",
    detail: "Search for knowledge, create Knowledge cache addition, then repeat the same search without reloading.",
    clip: "repeat-after-create",
    recording: "Reviewer check in the isolated stack.",
    functions: [
      scope("useCreateTerm", hooks, 64, 73, 70, "Invalidate cached search queries after a successful create."),
      results(484, "Render the cards from the updated search results."),
    ],
    gaps: [gap("Repeated search after create",
      "The create test reloads the page before it looks up the saved term. The suite has no assertion that repeating the same search in one page session includes the new match.",
      "The recording checks that a fresh request returns both Knowledge graph and the new term.",
      "create and reload test", crudSpec, 34)],
  },
  {
    id: "repeat-after-delete",
    layers: ["frontend"],
    name: "Search again after deleting a match",
    detail: "Search for cache fixture, delete one of the two matches, then repeat the search without reloading.",
    clip: "repeat-after-delete",
    recording: "Reviewer check in the isolated stack.",
    functions: [
      scope("useDeleteTerm", hooks, 75, 84, 81, "Remove cached search queries after a successful delete."),
      results(484, "Render the cards from the updated search results."),
    ],
    gaps: [gap("Repeated search after delete",
      "The delete test reloads the page before it searches for the deleted name. The suite has no assertion that repeating the same search in one page session removes the deleted match and keeps the other match.",
      "The recording checks that a fresh request returns the remaining term and the deleted card disappears.",
      "delete and reload test", crudSpec, 224)],
  },
];
