import { describe, expect, test } from "bun:test";
import type { Note } from "@repo/api/notes";
import { ApiError, createNote, deleteNote, listNotes } from "./api";

const NOTE: Note = {
  id: "note-1",
  title: "Hello",
  content: "World",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("notes API client", () => {
  test("listNotes returns notes and cache status", async () => {
    let requestedPath = "";
    const result = await listNotes(async (path) => {
      requestedPath = path;
      return new Response(JSON.stringify({ data: [NOTE] }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Cache": "HIT" },
      });
    });

    expect(requestedPath).toBe("/api/notes");
    expect(result.notes).toEqual([NOTE]);
    expect(result.cacheStatus).toBe("HIT");
  });

  test("listNotes handles MISS and missing cache headers", async () => {
    const miss = await listNotes(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json", "X-Cache": "MISS" },
        }),
    );
    expect(miss.cacheStatus).toBe("MISS");

    const none = await listNotes(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    expect(none.cacheStatus).toBeNull();
  });

  test("createNote posts JSON and returns the created note", async () => {
    let seenInit: RequestInit | undefined;
    const created = await createNote({ title: "Hello", content: "World" }, async (path, init) => {
      expect(path).toBe("/api/notes");
      seenInit = init;
      return new Response(JSON.stringify({ data: NOTE }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    });

    expect(created).toEqual(NOTE);
    expect(seenInit?.method).toBe("POST");
    expect(JSON.parse(String(seenInit?.body))).toEqual({ title: "Hello", content: "World" });
  });

  test("deleteNote sends DELETE to the encoded note URL", async () => {
    let seenPath = "";
    let seenMethod: string | undefined;
    await deleteNote("a/b", async (path, init) => {
      seenPath = path;
      seenMethod = init?.method;
      return new Response(null, { status: 204 });
    });

    expect(seenPath).toBe("/api/notes/a%2Fb");
    expect(seenMethod).toBe("DELETE");
  });

  test("surfaces API error messages", async () => {
    await expect(
      createNote(
        { title: "", content: "x" },
        async () =>
          new Response(JSON.stringify({ error: "title must not be empty" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    ).rejects.toMatchObject({ message: "title must not be empty", status: 400 });
  });

  test("wraps network failures in ApiError", async () => {
    let caught: unknown;
    try {
      await listNotes(async () => {
        throw new Error("offline");
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(0);
    expect((caught as ApiError).message).toContain("Unable to reach");
  });
});
