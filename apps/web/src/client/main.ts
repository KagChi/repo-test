import type { Note } from "@repo/api/notes";
import {
  ApiError,
  type CacheStatus,
  createNote,
  deleteNote,
  listNotes,
  type NotesListResult,
} from "./api";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

const form = byId<HTMLFormElement>("note-form");
const titleInput = byId<HTMLInputElement>("note-title");
const contentInput = byId<HTMLTextAreaElement>("note-content");
const formError = byId<HTMLParagraphElement>("form-error");
const submitButton = byId<HTMLButtonElement>("submit-button");
const refreshButton = byId<HTMLButtonElement>("refresh-button");
const statusBanner = byId<HTMLDivElement>("status-banner");
const loading = byId<HTMLDivElement>("loading");
const empty = byId<HTMLDivElement>("empty");
const notesList = byId<HTMLUListElement>("notes-list");
const cacheStatus = byId<HTMLDivElement>("cache-status");
const cacheValue = byId<HTMLSpanElement>("cache-value");

let notes: Note[] = [];
let loadingNotes = false;

function showBanner(kind: "success" | "error", message: string): void {
  statusBanner.textContent = message;
  statusBanner.className = `status-banner ${kind}`;
  statusBanner.hidden = false;
}

function hideBanner(): void {
  statusBanner.hidden = true;
  statusBanner.textContent = "";
  statusBanner.className = "status-banner";
}

function showFormError(message: string): void {
  formError.textContent = message;
  formError.hidden = false;
}

function clearFormError(): void {
  formError.textContent = "";
  formError.hidden = true;
}

function updateCacheStatus(status: CacheStatus | null): void {
  cacheStatus.dataset.status = status ?? "none";
  cacheValue.textContent = status ?? "—";
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return "Something went wrong.";
}

function renderNotes(): void {
  notesList.replaceChildren();

  if (notes.length === 0) {
    empty.hidden = false;
    return;
  }

  empty.hidden = true;

  for (const note of notes) {
    const item = document.createElement("li");
    item.className = "note";
    item.dataset.noteId = note.id;

    const header = document.createElement("div");
    header.className = "note-header";

    const title = document.createElement("h3");
    title.className = "note-title";
    title.textContent = note.title;

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "danger";
    removeButton.textContent = "Delete";
    removeButton.addEventListener("click", () => {
      void handleDelete(note, removeButton);
    });

    header.append(title, removeButton);

    const content = document.createElement("p");
    content.className = "note-content";
    content.textContent = note.content;

    const meta = document.createElement("p");
    meta.className = "note-meta";
    meta.textContent = `Created ${new Date(note.createdAt).toLocaleString()}`;

    item.append(header, content, meta);
    notesList.append(item);
  }
}

async function loadNotes(): Promise<void> {
  if (loadingNotes) {
    return;
  }
  loadingNotes = true;
  loading.hidden = false;
  refreshButton.disabled = true;

  try {
    const result: NotesListResult = await listNotes();
    notes = result.notes;
    updateCacheStatus(result.cacheStatus);
    renderNotes();
  } catch (error) {
    updateCacheStatus(null);
    notes = [];
    renderNotes();
    showBanner("error", `Could not load notes: ${errorMessage(error)}`);
  } finally {
    loadingNotes = false;
    loading.hidden = true;
    refreshButton.disabled = false;
  }
}

async function handleDelete(note: Note, button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  button.textContent = "Deleting…";
  hideBanner();

  try {
    await deleteNote(note.id);
    notes = notes.filter((candidate) => candidate.id !== note.id);
    renderNotes();
    showBanner("success", `Deleted “${note.title}”.`);
  } catch (error) {
    button.disabled = false;
    button.textContent = "Delete";
    showBanner("error", `Could not delete note: ${errorMessage(error)}`);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearFormError();
  hideBanner();

  const title = titleInput.value.trim();
  const content = contentInput.value;

  if (title.length === 0) {
    showFormError("Title is required.");
    titleInput.focus();
    return;
  }
  if (title.length > 120) {
    showFormError("Title must be at most 120 characters.");
    titleInput.focus();
    return;
  }
  if (content.length > 5000) {
    showFormError("Content must be at most 5000 characters.");
    contentInput.focus();
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Saving…";

  try {
    const created = await createNote({ title, content });
    form.reset();
    showBanner("success", `Created “${created.title}”.`);
    await loadNotes();
  } catch (error) {
    showFormError(errorMessage(error));
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Create note";
  }
});

refreshButton.addEventListener("click", () => {
  hideBanner();
  void loadNotes();
});

updateCacheStatus(null);
void loadNotes();
