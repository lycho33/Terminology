const terms = "frontend/src/terms/Term.tsx";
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
    detail: "Submit a mixed-case fragment with spaces and URL characters. The search finds the saved term.",
    clip: "normalized-search",
    recording: "Recorded with the actual app, API, and test database.",
    functions: [
      form(25, "Trim the input before submitting the query."),
      request(17, "Encode the fragment as a single URL query parameter."),
      route(70, "Match the fragment without regard to case. Pass the trimmed text as a bound parameter."),
    ],
    evidence: [
      evidence("browser test", searchSpec, 20, "Checks the trimmed query, two matching IDs, the original field value, and the selected term's details."),
      evidence("API contract test", apiSpec, 65, "Checks the response list and the bound parameter with a stubbed driver."),
    ],
    gaps: [gap("Match inside a name",
      "The browser fixture puts the query at the start of both term names. A match inside a name has no assertion in that test.",
      "Reviewer check: base found Graph database in the test database.",
      "matching browser test", searchSpec, 13)],
  },
  {
    id: "blank-search",
    layers: ["frontend"],
    name: "Blank search",
    detail: "Submit spaces. The form shows a message and keeps the field ready for a correction.",
    clip: "blank-search",
    recording: "Recorded with the actual app and API. The blank submission sent zero search requests.",
    functions: [
      form(26, "Return before sending a request when the trimmed query is empty."),
      scope("TermSearchForm", terms, 10, 76, 56, "Link the input to the validation message and mark it invalid."),
    ],
    evidence: [
      evidence("browser test", searchSpec, 39, "Checks the accessible message, zero requests for spaces, and a successful search after correction."),
    ],
    gaps: [gap("Blank input with results already visible",
      "The blank-input test starts before the first search. It leaves the existing result cards untested.",
      "Reviewer check: the validation message appeared, Graph database stayed visible, and the app sent zero additional requests.",
      "blank-input test", searchSpec, 35)],
  },
  {
    id: "pending-search",
    layers: ["frontend"],
    name: "Duplicate submit",
    detail: "Press Enter again while the search is pending. The app sends one request.",
    clip: "pending-search",
    recording: "Recorded with one real response held briefly to expose the loading state.",
    functions: [
      form(24, "Stop a second submit while the first request is pending."),
      scope("TermSearchForm", terms, 10, 76, 58, "Disable Search and display Searching while the request is pending."),
    ],
    evidence: [
      evidence("delayed-response browser test", searchSpec, 57, "Checks the disabled Search button, the Searching status, and a total of one request after Enter."),
    ],
    gaps: [gap("Edit the query while a response is pending",
      "The delayed-response test presses Enter again with the original query. The result and input after an edit during that wait have no assertion.",
      "Reviewer check: the input kept knowledge while the first response showed Graph database. Submitting knowledge then showed Knowledge graph.",
      "pending-search test", searchSpec, 56)],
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
      evidence("simulated browser test", searchSpec, 101, "Checks that a successful empty list produces a status message and keeps the input."),
    ],
  },
  {
    id: "service-failure",
    layers: ["frontend", "api"],
    name: "Service error and retry",
    detail: "The service returns a 503. The app keeps the query. Retry runs it again after the service recovers.",
    clip: "service-failure",
    recording: "Recorded with a simulated 503 followed by a real retry against the test database.",
    functions: [
      results(460, "Show a search error and give the user a Retry search button."),
      request(24, "Read the error from the unsuccessful response."),
      retry,
      route(66, "Run the database query. The API's database exception handler supplies the error response."),
    ],
    evidence: [
      evidence("simulated browser tests", searchSpec, 83, "Checks 503, an unrelated 404, and a non-JSON 500. Each test checks retained input and retry."),
      evidence("database outage browser test", searchSpec, 114, "Stops the test database, checks 503 with DATABASE_UNAVAILABLE, then restores it and checks Retry."),
      evidence("API contract test", apiSpec, 219, "Checks the 503 and 500 error codes when the database driver throws, with internal messages omitted."),
    ],
    gaps: [gap("Retry while the service is still down",
      "The tests click Retry after the service recovers. A second 503 from the Retry button has no assertion.",
      "Reviewer check with a simulated second 503: the alert and query stayed in place, and the app offered Retry again.",
      "database outage browser test", searchSpec, 118)],
  },
  {
    id: "invalid-response",
    layers: ["frontend"],
    name: "Invalid response",
    detail: "The request returns HTTP 200 with invalid JSON. The app shows an error and offers Retry.",
    clip: "invalid-response",
    recording: "Recorded with a simulated malformed HTTP 200 response followed by a real retry.",
    functions: [
      request(29, "Require valid JSON with an array and string IDs and names."),
      results(468, "Show the response error with the option to retry."),
      retry,
    ],
    evidence: [
      evidence("simulated browser tests", searchSpec, 69, "Checks malformed JSON, a response of the wrong type, and invalid term entries. Each test checks manual recovery."),
    ],
  },
  {
    id: "network-failure",
    layers: ["frontend"],
    name: "Network failure",
    detail: "The request cannot reach the search service. The app keeps the query and offers Retry.",
    clip: "network-failure",
    recording: "Recorded with one aborted browser request followed by a real retry.",
    functions: [
      request(20, "Turn a fetch failure into a message the form can display."),
      results(468, "Show the network error with the option to retry."),
      retry,
    ],
    evidence: [
      evidence("simulated browser test", searchSpec, 72, "Aborts the request, checks the network message and retained input, then checks manual recovery."),
      evidence("API outage browser test", failureSpec, 237, "Restarts the test API, retries the search, and opens the matching term."),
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
    gaps: [gap("Empty or whitespace-only q",
      "The API test omits q entirely. It has no assertion for a present but empty q or one that contains only spaces.",
      "Reviewer check: each input returned HTTP 200 and both seeded terms.",
      "missing-query test", apiSpec, 77)],
  },
  {
    id: "repeat-after-rename",
    layers: ["frontend"],
    name: "Search again after a rename",
    detail: "Search for base, rename Graph database to Graph catalog, then search for base again.",
    clip: "repeat-after-rename",
    recording: "Supplemental reviewer recording from the isolated stack.",
    functions: [
      scope("useUpdateTerm", "frontend/src/hooks.tsx", 48, 57, 54, "Invalidate cached search queries after a successful edit."),
      results(451, "Use the result of the new request to show the no-matches status."),
    ],
    evidence: [
      evidence("rename browser test", crudSpec, 119, "Checks that the rename keeps the term ID and the old detail URL returns HTTP 404."),
    ],
    gaps: [gap("Cached search results after a rename",
      "The rename test reads the saved record by name. It leaves open whether the previous search refreshes in the same page session.",
      "Reviewer recording: the second search for base sent a fresh request and showed no matches.",
      "rename browser test", crudSpec, 125)],
  },
];
