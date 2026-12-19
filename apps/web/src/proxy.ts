import type { FetchLike } from "./client/api";

export const DEFAULT_API_BASE_URL = "http://localhost:3001";

export interface ProxyOptions {
  apiBaseUrl: string;
  fetch: FetchLike;
}

/**
 * Proxies a browser request for `/api/*` to the notes API.
 *
 * Preserves the HTTP method, request body, content type, response status,
 * response content type, and the `X-Cache` response header.
 */
export async function proxyApiRequest(request: Request, options: ProxyOptions): Promise<Response> {
  const requestUrl = new URL(request.url);
  const base = options.apiBaseUrl.replace(/\/+$/, "");
  const target = `${base}${requestUrl.pathname}${requestUrl.search}`;

  const upstreamHeaders = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType !== null) {
    upstreamHeaders.set("content-type", contentType);
  }
  const accept = request.headers.get("accept");
  if (accept !== null) {
    upstreamHeaders.set("accept", accept);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await options.fetch(target, {
      method: request.method,
      headers: upstreamHeaders,
      body,
    });
  } catch (error) {
    const detail = error instanceof Error && error.message.length > 0 ? error.message : "unknown";
    return new Response(JSON.stringify({ error: `Notes API is unavailable (${detail})` }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const responseHeaders = new Headers();
  const upstreamContentType = upstream.headers.get("content-type");
  if (upstreamContentType !== null) {
    responseHeaders.set("content-type", upstreamContentType);
  }
  const cache = upstream.headers.get("x-cache");
  if (cache !== null) {
    responseHeaders.set("x-cache", cache);
  }
  const allow = upstream.headers.get("allow");
  if (allow !== null) {
    responseHeaders.set("allow", allow);
  }

  const noBody = request.method === "HEAD" || upstream.status === 204 || upstream.status === 304;
  const responseBody = noBody ? null : await upstream.arrayBuffer();

  return new Response(responseBody, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
