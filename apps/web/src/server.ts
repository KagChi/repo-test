import { join, resolve } from "node:path";
import type { FetchLike } from "./client/api";
import { DEFAULT_API_BASE_URL, proxyApiRequest } from "./proxy";

export interface WebAppOptions {
  /** Base URL of the notes API. Defaults to `API_BASE_URL` or localhost:3001. */
  apiBaseUrl?: string;
  /** Fetch implementation used for proxying; injectable for tests. */
  fetch?: FetchLike;
  /** Root directory of the web workspace containing `src/client` and `dist/client`. */
  webRoot?: string;
  /** Directory containing `index.html` and `styles.css`. Defaults to `<webRoot>/src/client`. */
  staticDir?: string;
}

export interface WebApp {
  fetch(request: Request): Promise<Response>;
}

/** Resolves the API base URL from options or `API_BASE_URL`. */
export function resolveApiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.API_BASE_URL?.trim();
  return raw !== undefined && raw.length > 0 ? raw : DEFAULT_API_BASE_URL;
}

function textResponse(status: number, body: string, contentType: string): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": contentType },
  });
}

async function fileResponse(path: string, contentType: string): Promise<Response | null> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    return null;
  }
  return new Response(file, {
    headers: { "Content-Type": contentType },
  });
}

/**
 * Builds the web app request handler without starting a listener.
 *
 * Serves the notes UI, its stylesheet and compiled browser bundle, and proxies
 * `/api/*` requests to the notes API.
 */
export function createWebApp(options: WebAppOptions = {}): WebApp {
  const apiBaseUrl = options.apiBaseUrl ?? resolveApiBaseUrl();
  const fetchImpl: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const webRoot = options.webRoot ?? resolve(import.meta.dir, "..");
  const staticDir = options.staticDir ?? join(webRoot, "src", "client");

  async function fetchHandler(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith("/api/")) {
      return proxyApiRequest(request, { apiBaseUrl, fetch: fetchImpl });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse(405, "Method not allowed", "text/plain; charset=utf-8");
    }

    if (pathname === "/" || pathname === "/index.html") {
      const html = await fileResponse(join(staticDir, "index.html"), "text/html; charset=utf-8");
      return html ?? textResponse(500, "Missing index.html", "text/plain; charset=utf-8");
    }

    if (pathname === "/styles.css") {
      const css = await fileResponse(join(staticDir, "styles.css"), "text/css; charset=utf-8");
      return css ?? textResponse(404, "Not found", "text/plain; charset=utf-8");
    }

    if (pathname === "/app.js") {
      const script = await fileResponse(
        join(webRoot, "dist", "client", "main.js"),
        "text/javascript; charset=utf-8",
      );
      return (
        script ??
        textResponse(
          503,
          "Client bundle is not built. Run `bun run build` in apps/web.",
          "text/plain; charset=utf-8",
        )
      );
    }

    return textResponse(404, "Not found", "text/plain; charset=utf-8");
  }

  return { fetch: fetchHandler };
}
