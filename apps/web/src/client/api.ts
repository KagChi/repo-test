import type { CreateNoteInput, Note } from "@repo/api/notes";

/** The cache status reported by the notes API on list responses. */
export type CacheStatus = "HIT" | "MISS";

/** Result of listing notes, including the API cache header when present. */
export interface NotesListResult {
  notes: Note[];
  cacheStatus: CacheStatus | null;
}

/** Minimal fetch signature so tests can inject a fake implementation. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const NOTES_PATH = "/api/notes";

/** Error thrown for non-successful API responses or network failures. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function defaultFetch(input: string, init?: RequestInit): Promise<Response> {
  return globalThis.fetch(input, init);
}

async function readError(response: Response): Promise<ApiError> {
  let message = `Request failed with status ${response.status}`;

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body.error === "string" && body.error.trim().length > 0) {
        message = body.error;
      }
    } catch {
      // Keep the fallback message when the error body is not valid JSON.
    }
  } else {
    try {
      const text = (await response.text()).trim();
      if (text.length > 0) {
        message = text;
      }
    } catch {
      // Keep the fallback message when the error body cannot be read.
    }
  }

  return new ApiError(message, response.status);
}

async function send(fetchImpl: FetchLike, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetchImpl(path, init);
  } catch (error) {
    const detail = error instanceof Error && error.message.length > 0 ? `: ${error.message}` : "";
    throw new ApiError(`Unable to reach the notes API${detail}`, 0);
  }
}

function parseCacheStatus(value: string | null): CacheStatus | null {
  return value === "HIT" || value === "MISS" ? value : null;
}

function parseNoteList(payload: unknown, status: number): Note[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !Array.isArray((payload as { data?: unknown }).data)
  ) {
    throw new ApiError("Unexpected response from notes API", status);
  }
  return (payload as { data: Note[] }).data;
}

function parseNote(payload: unknown, status: number): Note {
  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as { data?: unknown }).data !== "object" ||
    (payload as { data?: unknown }).data === null
  ) {
    throw new ApiError("Unexpected response from notes API", status);
  }
  return (payload as { data: Note }).data;
}

/** Lists notes from the same-origin `/api/notes` endpoint. */
export async function listNotes(fetchImpl: FetchLike = defaultFetch): Promise<NotesListResult> {
  const response = await send(fetchImpl, NOTES_PATH, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw await readError(response);
  }

  const notes = parseNoteList(await response.json(), response.status);
  return {
    notes,
    cacheStatus: parseCacheStatus(response.headers.get("x-cache")),
  };
}

/** Creates a note via `POST /api/notes`. */
export async function createNote(
  input: CreateNoteInput,
  fetchImpl: FetchLike = defaultFetch,
): Promise<Note> {
  const response = await send(fetchImpl, NOTES_PATH, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: input.title, content: input.content }),
  });

  if (!response.ok) {
    throw await readError(response);
  }

  return parseNote(await response.json(), response.status);
}

/** Deletes a note via `DELETE /api/notes/:id`. */
export async function deleteNote(id: string, fetchImpl: FetchLike = defaultFetch): Promise<void> {
  const response = await send(fetchImpl, `${NOTES_PATH}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw await readError(response);
  }
}
