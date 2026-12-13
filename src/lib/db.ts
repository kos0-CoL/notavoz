import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  Note,
  NoteRow,
  PublicSettings,
  SettingsRow,
  SessionUser,
} from "./types";
import { DEFAULT_PROVIDER, getProvider } from "./providers";

const globalForDb = globalThis as unknown as { notavozDb?: Database.Database };

function init(): Database.Database {
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "notavoz.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'openrouter',
      model TEXT NOT NULL,
      api_key TEXT,
      base_url TEXT,
      gemini_key TEXT,
      language TEXT NOT NULL DEFAULT 'es-ES',
      tone TEXT NOT NULL DEFAULT 'breve',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'texto',
      summary TEXT,
      key_points TEXT,
      tasks TEXT,
      tags TEXT,
      model_used TEXT,
      summarized_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notes_user_idx ON notes(user_id, updated_at DESC);
  `);
  return db;
}

function db(): Database.Database {
  if (!globalForDb.notavozDb) globalForDb.notavozDb = init();
  return globalForDb.notavozDb;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/* ---------------------------------- users --------------------------------- */

interface UserRow extends SessionUser {
  password_hash: string;
  created_at: string;
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db()
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email.trim().toLowerCase()) as UserRow | undefined;
}

export function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
}): SessionUser {
  const user: SessionUser = {
    id: crypto.randomUUID(),
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
  };
  const info = getProvider(DEFAULT_PROVIDER)!;
  const insert = db().transaction(() => {
    db()
      .prepare(
        "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(user.id, user.email, user.name, input.passwordHash, nowIso());
    db()
      .prepare(
        "INSERT INTO settings (user_id, provider, model, language, tone, updated_at) VALUES (?, ?, ?, 'es-ES', 'breve', ?)",
      )
      .run(user.id, info.id, info.defaultModel, nowIso());
  });
  insert();
  return user;
}

/* --------------------------------- settings -------------------------------- */

export function getSettingsRow(userId: string): SettingsRow | undefined {
  return db()
    .prepare("SELECT * FROM settings WHERE user_id = ?")
    .get(userId) as SettingsRow | undefined;
}

export function toPublicSettings(row: SettingsRow): PublicSettings {
  return {
    provider: row.provider,
    model: row.model,
    baseUrl: row.base_url ?? "",
    language: row.language,
    tone: row.tone,
    hasKey: Boolean(row.api_key),
    hasGeminiKey: Boolean(row.gemini_key),
  };
}

/** Settings for the UI: the stored row, or the defaults for a new account. */
export function getPublicSettings(userId: string): PublicSettings {
  const row = getSettingsRow(userId);
  if (row) return toPublicSettings(row);
  const info = getProvider(DEFAULT_PROVIDER)!;
  return {
    provider: info.id,
    model: info.defaultModel,
    baseUrl: "",
    language: "es-ES",
    tone: "breve",
    hasKey: false,
    hasGeminiKey: false,
  };
}

export function saveSettings(
  userId: string,
  patch: {
    provider: string;
    model: string;
    apiKey?: string | null;
    baseUrl?: string | null;
    geminiKey?: string | null;
    language?: string;
    tone?: string;
  },
): void {
  db()
    .prepare(
      `UPDATE settings SET
        provider = ?, model = ?,
        api_key = COALESCE(?, api_key),
        base_url = ?,
        gemini_key = COALESCE(?, gemini_key),
        language = ?, tone = ?, updated_at = ?
      WHERE user_id = ?`,
    )
    .run(
      patch.provider,
      patch.model,
      patch.apiKey ?? null,
      patch.baseUrl ?? null,
      patch.geminiKey ?? null,
      patch.language ?? "es-ES",
      patch.tone ?? "breve",
      nowIso(),
      userId,
    );
}

export function clearSettingsKey(userId: string, field: "api_key" | "gemini_key"): void {
  db()
    .prepare(`UPDATE settings SET ${field} = NULL, updated_at = ? WHERE user_id = ?`)
    .run(nowIso(), userId);
}

/* ---------------------------------- notes ---------------------------------- */

function rowToNote(row: NoteRow): Note {
  return {
    ...row,
    source: row.source === "voz" ? "voz" : "texto",
    key_points: row.key_points ? (JSON.parse(row.key_points) as string[]) : null,
    tasks: row.tasks ? (JSON.parse(row.tasks) as string[]) : null,
    tags: row.tags ? (JSON.parse(row.tags) as string[]) : null,
  };
}

export function listNotes(userId: string): Note[] {
  const rows = db()
    .prepare("SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC")
    .all(userId) as NoteRow[];
  return rows.map(rowToNote);
}

export function getNote(userId: string, id: string): Note | undefined {
  const row = db()
    .prepare("SELECT * FROM notes WHERE id = ? AND user_id = ?")
    .get(id, userId) as NoteRow | undefined;
  return row ? rowToNote(row) : undefined;
}

export function createNote(
  userId: string,
  input: { title?: string; content?: string; source?: string },
): Note {
  const id = crypto.randomUUID();
  const now = nowIso();
  db()
    .prepare(
      "INSERT INTO notes (id, user_id, title, content, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      id,
      userId,
      input.title?.trim() || "Nota sin título",
      input.content ?? "",
      input.source === "voz" ? "voz" : "texto",
      now,
      now,
    );
  return getNote(userId, id)!;
}

export function updateNote(
  userId: string,
  id: string,
  patch: {
    title?: string;
    content?: string;
    source?: string;
    summary?: string | null;
    keyPoints?: string[] | null;
    tasks?: string[] | null;
    tags?: string[] | null;
    modelUsed?: string | null;
    summarizedAt?: string | null;
  },
): Note | undefined {
  const current = getNote(userId, id);
  if (!current) return undefined;
  db()
    .prepare(
      `UPDATE notes SET title = ?, content = ?, source = ?, summary = ?, key_points = ?,
        tasks = ?, tags = ?, model_used = ?, summarized_at = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`,
    )
    .run(
      patch.title !== undefined ? patch.title : current.title,
      patch.content !== undefined ? patch.content : current.content,
      patch.source ?? current.source,
      patch.summary !== undefined ? patch.summary : current.summary,
      patch.keyPoints !== undefined
        ? patch.keyPoints
          ? JSON.stringify(patch.keyPoints)
          : null
        : current.key_points
          ? JSON.stringify(current.key_points)
          : null,
      patch.tasks !== undefined
        ? patch.tasks
          ? JSON.stringify(patch.tasks)
          : null
        : current.tasks
          ? JSON.stringify(current.tasks)
          : null,
      patch.tags !== undefined
        ? patch.tags
          ? JSON.stringify(patch.tags)
          : null
        : current.tags
          ? JSON.stringify(current.tags)
          : null,
      patch.modelUsed !== undefined ? patch.modelUsed : current.model_used,
      patch.summarizedAt !== undefined ? patch.summarizedAt : current.summarized_at,
      nowIso(),
      id,
      userId,
    );
  return getNote(userId, id);
}

export function deleteNote(userId: string, id: string): boolean {
  const result = db()
    .prepare("DELETE FROM notes WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return result.changes > 0;
}
