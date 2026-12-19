import { describe, expect, test } from "bun:test";
import { createWebApp } from "./server";

describe("web server", () => {
  test("serves the notes page at /", async () => {
    const app = createWebApp({ apiBaseUrl: "http://api.test" });
    const response = await app.fetch(new Request("http://web.test/"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("note-form");
    expect(html).toContain("/app.js");
  });

  test("serves the compiled browser bundle when built", async () => {
    const app = createWebApp({ apiBaseUrl: "http://api.test" });
    const response = await app.fetch(new Request("http://web.test/app.js"));

    if (response.status === 503) {
      expect(await response.text()).toContain("bun run build");
      return;
    }

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("javascript");
    const script = await response.text();
    expect(script).not.toContain("bun:sqlite");
    expect(script).not.toContain("Bun.serve");
  });

  test("serves the stylesheet", async () => {
    const app = createWebApp({ apiBaseUrl: "http://api.test" });
    const response = await app.fetch(new Request("http://web.test/styles.css"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/css");
    expect(await response.text()).toContain(".notes-list");
  });

  test("proxies GET /api/notes preserving status and X-Cache", async () => {
    const calls: Array<{ url: string; method: string | undefined }> = [];
    const app = createWebApp({
      apiBaseUrl: "http://api.test",
      fetch: async (url, init) => {
        calls.push({ url, method: init?.method });
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json", "X-Cache": "HIT" },
        });
      },
    });

    const response = await app.fetch(new Request("http://web.test/api/notes"));

    expect(calls).toEqual([{ url: "http://api.test/api/notes", method: "GET" }]);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-cache")).toBe("HIT");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ data: [] });
  });

  test("proxies POST /api/notes preserving method, body, and content type", async () => {
    let received: { method?: string; body?: string; contentType?: string | null } = {};
    const app = createWebApp({
      apiBaseUrl: "http://api.test/",
      fetch: async (_url, init) => {
        received = {
          method: init?.method,
          body:
            init?.body instanceof ArrayBuffer
              ? new TextDecoder().decode(init.body)
              : init?.body === undefined
                ? undefined
                : String(init.body),
          contentType: new Headers(init?.headers).get("content-type"),
        };
        return new Response(JSON.stringify({ data: { id: "1" } }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      },
    });

    const response = await app.fetch(
      new Request("http://web.test/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "T", content: "C" }),
      }),
    );

    expect(received.method).toBe("POST");
    expect(received.body).toBe(JSON.stringify({ title: "T", content: "C" }));
    expect(received.contentType).toContain("application/json");
    expect(response.status).toBe(201);
  });

  test("proxies DELETE /api/notes/:id preserving 204 status", async () => {
    const app = createWebApp({
      apiBaseUrl: "http://api.test",
      fetch: async () => new Response(null, { status: 204 }),
    });

    const response = await app.fetch(
      new Request("http://web.test/api/notes/abc", { method: "DELETE" }),
    );

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });

  test("returns a useful error when the API is unreachable", async () => {
    const app = createWebApp({
      apiBaseUrl: "http://api.test",
      fetch: async () => {
        throw new Error("connection refused");
      },
    });

    const response = await app.fetch(new Request("http://web.test/api/notes"));

    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain("unavailable");
  });

  test("returns 404 for unknown routes and 405 for unsupported methods", async () => {
    const app = createWebApp({ apiBaseUrl: "http://api.test" });

    const missing = await app.fetch(new Request("http://web.test/nope"));
    expect(missing.status).toBe(404);

    const post = await app.fetch(new Request("http://web.test/", { method: "POST" }));
    expect(post.status).toBe(405);
  });
});
