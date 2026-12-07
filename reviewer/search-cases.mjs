const terms = "frontend/src/terms/Term.tsx";
const actions = "frontend/src/actions.tsx";
const searchSpec = "frontend/e2e/search.spec.mjs";
const apiSpec = "tests/test_api.py";

const scope = (name, path, start, end, line, detail) => ({ name, path, start, end, line, detail });
const form = (line, detail) => scope("handleSearchSubmit", terms, 21, 35, line, detail);
const results = (line, detail) => scope("TermsList", terms, 437, 490, line, detail);
const request = (line, detail) => scope("searchTerms", actions, 11, 46, line, detail);
const route = (line, detail) => scope("search_terms", "api/main.py", 64, 77, line, detail);
const retry = scope("TermProvider", "frontend/src/provider.tsx", 12, 81, 69, "Retry reruns the same search query.");
const evidence = (label, path, line, assertion) => ({ label, path, line, assertion });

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
];
