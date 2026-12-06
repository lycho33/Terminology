(() => {
  const { viewerOrigin, id } = window.__terminologyReview;
  const send = (event) => window.parent.postMessage({ ...event, reviewSession: id }, viewerOrigin);

  window.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.id === "term") {
      send({ kind: "type", value: event.target.value.slice(0, 200) });
    }
  });
  window.addEventListener("submit", (event) => {
    if (event.target instanceof HTMLFormElement && event.target.matches(".term-search")) {
      send({ kind: "submit", value: event.target.querySelector("#term")?.value.slice(0, 200) ?? "" });
    }
  });
  window.addEventListener("click", (event) => {
    const result = event.target instanceof Element && event.target.closest('[aria-label="Matching terms"] button');
    if (result) send({ kind: "open", value: result.textContent.trim().slice(0, 200) });
  });

  const fetch = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/__review_api/terms/")) {
      return fetch(input, options);
    }
    const path = url.pathname.slice("/__review_api".length) + url.search;
    const method = options?.method ?? (input instanceof Request ? input.method : "GET");
    const kind = url.searchParams.has("q") ? "match" : "request";
    try {
      const response = await fetch(input, options);
      response.clone().json().then((body) => {
        const result = Array.isArray(body)
          ? body.slice(0, 20).map(({ id, name }) => ({ id, name }))
          : body?.name ? { id: body.id, name: body.name, definition: body.definition }
            : { error: body?.errors?.[0]?.code ?? null };
        send({ kind, path, method, status: response.status, result });
      }).catch(() => send({ kind, path, method, status: response.status }));
      return response;
    } catch (error) {
      send({ kind, path, method, error: "Request failed" });
      throw error;
    }
  };
})();
