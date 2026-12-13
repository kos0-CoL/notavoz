"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InstallButton from "@/components/InstallButton";
import type { Note, PublicSettings, SessionUser } from "@/lib/types";

/* ------------------------- speech recognition types ------------------------ */

interface RecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
}

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResultItem>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface RecordingSession {
  stream: MediaStream | null;
  recorder: MediaRecorder | null;
  chunks: Blob[];
  recognition: SpeechRecognitionLike | null;
  native: boolean;
  partial: string;
  transcript: string;
  stopped: boolean;
  failed: boolean;
}

interface NativeSpeechPayload {
  type?: string;
  text?: string;
  code?: string;
}

/** Exposed by the Android app as NotaVozNative. */
interface NativeSpeechBridge {
  available: () => boolean;
  hasPermission: () => boolean;
  setServer: (url: string) => void;
  start: (language: string) => void;
  stop: () => void;
}

declare global {
  interface Window {
    NotaVozNative?: NativeSpeechBridge;
    __notavozSpeech?: (payload: NativeSpeechPayload) => void;
  }
}

type Busy = null | "summary" | "transcribe";

const dateFormatter = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

function dateLabel(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

function mediaSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

export default function Workspace({
  user,
  initialNotes,
  settings,
}: {
  user: SessionUser;
  initialNotes: Note[];
  settings: PublicSettings;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>(initialNotes);
  const [activeId, setActiveId] = useState<string | null>(initialNotes[0]?.id ?? null);
  const [draft, setDraft] = useState({
    title: initialNotes[0]?.title ?? "",
    content: initialNotes[0]?.content ?? "",
  });
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [interim, setInterim] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [creating, setCreating] = useState(false);
  const [micHelp, setMicHelp] = useState(false);
  const [embedded, setEmbedded] = useState(false);

  const sessionRef = useRef<RecordingSession | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const active = notes.find((note) => note.id === activeId) ?? null;
  const activeRef = useRef<Note | null>(active);
  activeRef.current = active;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return notes;
    return notes.filter((note) => {
      const haystack = [
        note.title,
        note.content,
        note.summary ?? "",
        ...(note.tags ?? []),
        ...(note.key_points ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [notes, query]);

  useEffect(() => {
    const note = notes.find((item) => item.id === activeId);
    setDraft({ title: note?.title ?? "", content: note?.content ?? "" });
    setStatus("idle");
    setError(null);
    // Only react to a change of the selected note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const saveNote = useCallback(async (id: string, data: { title: string; content: string }) => {
    setStatus("saving");
    try {
      const response = await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const payload = (await response.json()) as { note?: Note; error?: string };
      if (!response.ok || !payload.note) {
        setStatus("idle");
        setError(payload.error ?? "No se pudo guardar.");
        return;
      }
      const saved = payload.note;
      setNotes((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      setStatus("saved");
      setError(null);
    } catch {
      setStatus("idle");
      setError("Sin conexión con el servidor.");
    }
  }, []);

  // Autosave with a short pause after typing or dictating.
  useEffect(() => {
    if (!active) return;
    if (draft.title === active.title && draft.content === active.content) return;
    const timer = setTimeout(() => {
      void saveNote(active.id, draft);
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, active, saveNote]);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    setEmbedded(window.self !== window.top);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    return () => {
      const session = sessionRef.current;
      if (!session) return;
      session.stopped = true;
      try {
        session.recorder?.stop();
      } catch {
        /* already stopped */
      }
      session.recognition?.stop();
      if (session.native) {
        window.NotaVozNative?.stop();
        window.__notavozSpeech = undefined;
      }
      session.stream?.getTracks().forEach((track) => track.stop());
      sessionRef.current = null;
    };
  }, []);

  function appendText(text: string) {
    if (!text.trim()) return;
    setDraft((current) => ({
      ...current,
      content: current.content.trim()
        ? `${current.content.replace(/\s+$/, "")} ${text.trim()}`
        : text.trim(),
    }));
  }

  function selectNote(id: string) {
    if (active && (draft.title !== active.title || draft.content !== active.content)) {
      void saveNote(active.id, draft);
    }
    setActiveId(id);
    setListOpen(false);
    setInterim("");
  }

  async function createNote(source: "texto" | "voz" = "texto") {
    setCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source }),
      });
      const payload = (await response.json()) as { note?: Note; error?: string };
      if (!response.ok || !payload.note) {
        setError(payload.error ?? "No se pudo crear la nota.");
        return;
      }
      const note = payload.note;
      setNotes((prev) => [note, ...prev]);
      setActiveId(note.id);
      setListOpen(false);
    } catch {
      setError("Sin conexión con el servidor.");
    } finally {
      setCreating(false);
    }
  }

  async function uploadAudio(blob: Blob) {
    setBusy("transcribe");
    setError(null);
    try {
      if (blob.size < 500) {
        setError("El audio está vacío. Inténtalo de nuevo.");
        return;
      }
      const form = new FormData();
      const fallbackName = blob.type.includes("mp4") ? "nota.m4a" : "nota.webm";
      form.append(
        "audio",
        blob,
        blob instanceof File ? blob.name : fallbackName,
      );
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const payload = (await response.json()) as { text?: string; error?: string };
      if (!response.ok || !payload.text) {
        setError(payload.error ?? "No se pudo transcribir el audio.");
        return;
      }
      appendText(payload.text);
      setNotice("Audio transcrito con Gemini.");
    } catch {
      setError("No se pudo enviar el audio.");
    } finally {
      setBusy(null);
    }
  }

  async function startRecording() {
    if (!active) {
      await createNote("voz");
      setNotice("Nota creada. Pulsa el micrófono otra vez para dictar.");
      return;
    }
    setError(null);
    setMicHelp(false);

    if (embedded) {
      setMicHelp(true);
      setError(
        "El micrófono no funciona dentro del panel de vista previa. Abre la app en una pestaña del navegador, también en el móvil.",
      );
      return;
    }

    const session: RecordingSession = {
      stream: null,
      recorder: null,
      chunks: [],
      recognition: null,
      native: false,
      partial: "",
      transcript: "",
      stopped: false,
      failed: false,
    };

    const globalWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };

    // Android app: dictation comes from the phone, not from Gemini.
    if (window.NotaVozNative) {
      if (!window.NotaVozNative.available()) {
        setError(
          "Este teléfono no tiene dictado de voz. Activa el servicio de voz de Google y vuelve a intentarlo.",
        );
        return;
      }

      session.native = true;
      window.__notavozSpeech = (payload) => {
        const text = typeof payload.text === "string" ? payload.text : "";
        if (payload.type === "partial") {
          session.partial = text;
          setInterim(text);
          return;
        }
        if (payload.type === "result") {
          session.partial = "";
          setInterim("");
          if (text.trim()) {
            session.transcript += `${text.trim()} `;
            appendText(text);
          }
          return;
        }
        if (payload.type === "error") {
          session.failed = true;
          session.stopped = true;
          sessionRef.current = null;
          setRecording(false);
          setInterim("");
          if (payload.code === "permission") {
            setMicHelp(true);
            setError("El teléfono bloqueó el micrófono. Revisa los permisos de la app.");
          } else if (payload.code === "network") {
            setError("El dictado del teléfono necesita conexión.");
          } else if (payload.code === "origin") {
            setError("Abre la dirección del servidor desde la pantalla inicial de la app.");
          } else {
            setError("El dictado se detuvo. Vuelve a intentarlo.");
          }
        }
      };

      sessionRef.current = session;
      setRecording(true);
      setSeconds(0);
      window.NotaVozNative.start(settings.language || "es-ES");
      return;
    }

    const Recognition =
      globalWindow.SpeechRecognition ?? globalWindow.webkitSpeechRecognition;

    // Start dictation synchronously: iOS needs it inside the tap.
    if (Recognition) {
      try {
        const recognition = new Recognition();
        recognition.lang = settings.language || "es-ES";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          let finalText = "";
          let interimText = "";
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index];
            if (result.isFinal) finalText += `${result[0].transcript} `;
            else interimText += result[0].transcript;
          }
          if (finalText.trim()) {
            session.transcript += `${finalText.trim()} `;
            appendText(finalText);
          }
          setInterim(interimText);
        };
        recognition.onerror = (event) => {
          session.failed = true;
          session.stopped = true;
          sessionRef.current = null;
          setRecording(false);
          setInterim("");
          try {
            session.recorder?.stop();
          } catch {
            /* not recording */
          }
          session.stream?.getTracks().forEach((track) => track.stop());

          if (event.error === "not-allowed" || event.error === "service-not-allowed") {
            setMicHelp(true);
            setError(
              "El navegador bloqueó el micrófono. Permite el micrófono para este sitio y vuelve a intentarlo.",
            );
          } else if (event.error === "audio-capture") {
            setMicHelp(true);
            setError(
              "No se encontró un micrófono. Revisa el permiso del sistema o usa «Subir audio».",
            );
          } else if (event.error === "network") {
            setError("El dictado necesita conexión. Puedes usar «Subir audio».");
          }
        };
        recognition.onend = () => {
          if (!session.stopped && !session.failed) {
            try {
              recognition.start();
            } catch {
              /* restarted too early */
            }
          }
        };
        recognition.start();
        session.recognition = recognition;
      } catch {
        session.recognition = null;
      }
    }

    // Without dictation, record audio and send it to Gemini.
    if (!session.recognition) {
      if (!mediaSupported()) {
        setError("Este navegador no permite grabar audio. Escribe la nota a mano.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) session.chunks.push(event.data);
        };
        recorder.start(1000);
        session.stream = stream;
        session.recorder = recorder;
      } catch {
        setMicHelp(true);
        setError(
          "No se pudo abrir el micrófono. Revisa el permiso del navegador o usa «Subir audio».",
        );
        return;
      }
    }

    sessionRef.current = session;
    setRecording(true);
    setSeconds(0);
  }

  function pickAudioFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void uploadAudio(file);
  }

  async function stopRecording() {
    const session = sessionRef.current;
    if (!session) return;
    session.stopped = true;
    sessionRef.current = null;
    setRecording(false);
    setInterim("");

    if (session.native) {
      try {
        window.NotaVozNative?.stop();
      } catch {
        /* not running */
      }
      window.__notavozSpeech = undefined;
      if (session.partial.trim()) {
        session.transcript += `${session.partial.trim()} `;
        appendText(session.partial);
        session.partial = "";
      }
    }

    try {
      session.recognition?.stop();
    } catch {
      /* not running */
    }

    const recorder = session.recorder;
    const stream = session.stream;
    let blob: Blob | null = null;
    if (recorder && stream) {
      blob = await new Promise<Blob>((resolve) => {
        const type = recorder.mimeType || "audio/webm";
        const finish = () => resolve(new Blob(session.chunks, { type }));
        recorder.onstop = finish;
        if (recorder.state === "inactive") finish();
        else recorder.stop();
      });
      stream.getTracks().forEach((track) => track.stop());
    }

    if (activeRef.current && activeRef.current.source !== "voz") {
      setNotes((prev) =>
        prev.map((item) =>
          item.id === activeRef.current?.id ? { ...item, source: "voz" } : item,
        ),
      );
    }

    if (session.transcript.trim().length >= 3) {
      setNotice("Dictado añadido a la nota.");
      return;
    }
    if (blob && blob.size >= 500) {
      await uploadAudio(blob);
      return;
    }
    if (!session.failed) {
      setNotice("No se oyó nada. Acerca el micrófono o usa «Subir audio».");
    }
  }

  async function generateSummary() {
    if (!active) return;
    setError(null);
    const current = draftRef.current;
    await saveNote(active.id, current);
    setBusy("summary");
    try {
      const response = await fetch(`/api/notes/${active.id}/summary`, {
        method: "POST",
      });
      const payload = (await response.json()) as { note?: Note; error?: string };
      if (!response.ok || !payload.note) {
        setError(payload.error ?? "No se pudo resumir la nota.");
        return;
      }
      const note = payload.note;
      setNotes((prev) => prev.map((item) => (item.id === note.id ? note : item)));
      setDraft({ title: note.title, content: note.content });
      setNotice("Resumen generado.");
    } catch {
      setError("No se pudo hablar con el proveedor de IA.");
    } finally {
      setBusy(null);
    }
  }

  async function removeNote() {
    if (!active) return;
    if (!window.confirm("¿Borrar esta nota? No se puede deshacer.")) return;
    const response = await fetch(`/api/notes/${active.id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("No se pudo borrar la nota.");
      return;
    }
    const rest = notes.filter((item) => item.id !== active.id);
    setNotes(rest);
    setActiveId(rest[0]?.id ?? null);
  }

  function markdown(): string {
    if (!active) return "";
    const lines = [`# ${draft.title || active.title}`, ""];
    if (active.summary) lines.push(`> ${active.summary}`, "");
    lines.push(draft.content, "");
    if (active.key_points?.length) {
      lines.push("## Puntos clave", "");
      active.key_points.forEach((point) => lines.push(`- ${point}`));
      lines.push("");
    }
    if (active.tasks?.length) {
      lines.push("## Tareas", "");
      active.tasks.forEach((task) => lines.push(`- [ ] ${task}`));
      lines.push("");
    }
    if (active.tags?.length) lines.push(`Etiquetas: ${active.tags.join(", ")}`);
    return lines.join("\n");
  }

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(markdown());
      setNotice("Nota copiada en formato Markdown.");
    } catch {
      setError("El navegador no permitió copiar.");
    }
  }

  function downloadNote() {
    const blob = new Blob([markdown()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(draft.title || "nota").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60)}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const micBlocked = busy !== null || creating;
  const providerReady = settings.hasKey;

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-ink-950">
      <header className="z-40 flex shrink-0 items-center justify-between gap-3 border-b border-ink-700 bg-ink-900/80 px-4 py-3 backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setListOpen((open) => !open)}
            className="rounded-md border border-ink-700 p-1.5 text-mist-300 md:hidden"
            aria-label="Mostrar notas"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <Link href="/app" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-ink-950">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight">NotaVoz</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <Link
            href="/app/settings"
            className="flex items-center gap-2 rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-mist-300 transition hover:border-ink-600 hover:text-paper"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 8.9 19a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 5 8.9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
            </svg>
            <span className="hidden sm:inline">Configuración</span>
          </Link>
          <InstallButton />
          <span className="hidden text-xs text-mist-400 sm:inline">{user.name}</span>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-mist-400 transition hover:border-red-500/40 hover:text-red-300"
          >
            Salir
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {listOpen && (
          <button
            type="button"
            aria-label="Cerrar lista"
            onClick={() => setListOpen(false)}
            className="absolute inset-0 z-20 bg-black/60 md:hidden"
          />
        )}

        <aside
          className={`absolute inset-y-0 left-0 z-30 flex w-[86%] max-w-sm flex-col border-r border-ink-700 bg-ink-900 transition-transform duration-200 md:static md:w-80 md:max-w-none md:translate-x-0 md:bg-ink-900/40 ${
            listOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="space-y-3 border-b border-ink-700 p-4">
            <button
              type="button"
              onClick={() => void createNote("texto")}
              disabled={creating}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-dim disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {creating ? "Creando…" : "Nueva nota"}
            </button>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar en tus notas…"
              className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-xs outline-none placeholder:text-mist-500 focus:border-accent/50"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {filtered.length === 0 && (
              <p className="px-3 py-8 text-center text-xs leading-relaxed text-mist-500">
                {notes.length === 0
                  ? "Aún no hay notas. Crea una y pulsa el micrófono."
                  : "Ninguna nota coincide con la búsqueda."}
              </p>
            )}
            {filtered.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => selectNote(note.id)}
                className={`mb-1 w-full rounded-lg px-3 py-3 text-left transition ${
                  note.id === activeId
                    ? "bg-ink-800 ring-1 ring-inset ring-accent/30"
                    : "hover:bg-ink-850"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{note.title}</span>
                  <span className="shrink-0 font-mono text-[10px] text-mist-500">
                    {dateLabel(note.updated_at)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-mist-500">
                  {note.summary || note.content || "Vacía"}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {note.source === "voz" && (
                    <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-accent">
                      voz
                    </span>
                  )}
                  {(note.tags ?? []).slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] text-mist-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>

          <div className="border-t border-ink-700 px-4 py-3 text-[11px] text-mist-500">
            {notes.length} {notes.length === 1 ? "nota" : "notas"} · {user.email}
          </div>
        </aside>

        <section className="min-w-0 flex-1 overflow-y-auto">
          {!active ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="grid-texture absolute inset-0 opacity-40" />
              <div className="relative max-w-md">
                <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-accent">
                  Empieza aquí
                </p>
                <h2 className="mt-4 text-3xl font-semibold tracking-tight">
                  Tu primera nota
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-mist-400">
                  Crea una nota, pulsa el micrófono y habla. NotaVoz transcribe en
                  vivo; al terminar puedes resumir con IA.
                </p>
                <button
                  type="button"
                  onClick={() => void createNote("texto")}
                  disabled={creating}
                  className="mt-6 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-ink-950 hover:bg-accent-dim disabled:opacity-60"
                >
                  {creating ? "Creando…" : "Crear nota"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8 xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-8">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-mist-500">
                  <span className="font-mono uppercase tracking-[0.18em]">
                    {dateLabel(active.created_at)}
                  </span>
                  <span>·</span>
                  <span>{draft.content.trim().split(/\s+/).filter(Boolean).length} palabras</span>
                  <span>·</span>
                  <span
                    className={
                      status === "saving"
                        ? "text-amber-300"
                        : status === "saved"
                          ? "text-accent"
                          : ""
                    }
                  >
                    {status === "saving"
                      ? "Guardando…"
                      : status === "saved"
                        ? "Guardado"
                        : "Guardado automático"}
                  </span>
                </div>

                <input
                  value={draft.title}
                  onChange={(event) => setDraft((d) => ({ ...d, title: event.target.value }))}
                  placeholder="Título de la nota"
                  className="mt-3 w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-mist-500 sm:text-3xl"
                />

                {embedded && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-200/90">
                    <span>
                      El micrófono está bloqueado dentro del panel de vista previa.
                      Abre la app en una pestaña normal del navegador.
                    </span>
                    <button
                      type="button"
                      onClick={() => window.open(window.location.href, "_blank")}
                      className="rounded border border-amber-400/40 px-2 py-1 text-[11px] hover:bg-amber-400/10"
                    >
                      Abrir en pestaña nueva
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(window.location.href)
                          .then(() => setNotice("Enlace copiado."))
                          .catch(() => setError("No se pudo copiar el enlace."));
                      }}
                      className="rounded border border-amber-400/40 px-2 py-1 text-[11px] hover:bg-amber-400/10"
                    >
                      Copiar enlace
                    </button>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2 border-y border-ink-800 py-3">
                  <button
                    type="button"
                    onClick={() => void (recording ? stopRecording() : startRecording())}
                    disabled={micBlocked}
                    className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                      recording
                        ? "recording-pulse bg-red-500/15 text-red-300 ring-1 ring-red-400/40"
                        : "bg-accent text-ink-950 hover:bg-accent-dim"
                    }`}
                  >
                    {recording ? (
                      <>
                        <span className="h-2.5 w-2.5 rounded-[2px] bg-red-400" />
                        Detener · {String(Math.floor(seconds / 60)).padStart(2, "0")}:
                        {String(seconds % 60).padStart(2, "0")}
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
                          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                        </svg>
                        Dictar
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    disabled={micBlocked || recording}
                    className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2 text-sm font-medium text-paper transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                    </svg>
                    Subir audio
                  </button>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={pickAudioFile}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => void generateSummary()}
                    disabled={busy !== null || recording || draft.content.trim().length < 20}
                    className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2 text-sm font-medium text-paper transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy === "summary" ? (
                      <>
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                        Resumiendo…
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" />
                          <path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z" />
                        </svg>
                        Resumir con IA
                      </>
                    )}
                  </button>

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void copyNote()}
                      title="Copiar como Markdown"
                      className="rounded-md border border-ink-700 p-2 text-mist-400 transition hover:text-paper"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="12" height="12" rx="2" />
                        <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={downloadNote}
                      title="Descargar .md"
                      className="rounded-md border border-ink-700 p-2 text-mist-400 transition hover:text-paper"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeNote()}
                      title="Borrar nota"
                      className="rounded-md border border-ink-700 p-2 text-mist-400 transition hover:border-red-500/40 hover:text-red-300"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M4 7h16M9 7V5h6v2M6 7l1 14h10l1-14M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  </div>
                </div>

                {!providerReady && (
                  <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs text-amber-200/90">
                    Aún no hay clave de IA guardada.{" "}
                    <Link href="/app/settings" className="underline decoration-amber-300/50">
                      Configura OpenRouter, Gemini u otro proveedor
                    </Link>{" "}
                    para activar los resúmenes. El dictado del navegador ya funciona.
                  </p>
                )}

                {error && (
                  <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-red-300">
                    <p>{error}</p>
                    {micHelp && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => window.open(window.location.href, "_blank")}
                          className="rounded border border-red-400/40 px-2 py-1 text-[11px] text-red-200 hover:bg-red-500/10"
                        >
                          Abrir en una pestaña nueva
                        </button>
                        <button
                          type="button"
                          onClick={() => audioInputRef.current?.click()}
                          className="rounded border border-red-400/40 px-2 py-1 text-[11px] text-red-200 hover:bg-red-500/10"
                        >
                          Subir un archivo de audio
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {notice && (
                  <p className="mt-3 rounded-lg border border-accent/25 bg-accent/5 px-3 py-2 text-xs text-accent">
                    {notice}
                  </p>
                )}
                {recording && (
                  <p className="mt-3 flex items-center gap-2 text-xs text-red-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                    Escuchando… {interim || "habla con normalidad"}
                  </p>
                )}
                {busy === "transcribe" && (
                  <p className="mt-3 flex items-center gap-2 text-xs text-mist-300">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                    Transcribiendo el audio con Gemini…
                  </p>
                )}

                <textarea
                  value={draft.content}
                  onChange={(event) => setDraft((d) => ({ ...d, content: event.target.value }))}
                  placeholder="Escribe aquí o pulsa «Dictar» para hablar. El texto aparece mientras hablas."
                  className="mt-5 min-h-[42vh] w-full resize-none bg-transparent text-[15px] leading-7 text-paper/95 outline-none placeholder:text-mist-500"
                />
              </div>

              <aside className="mt-8 xl:mt-0">
                <div className="sticky top-4 space-y-4">
                  <div className="rounded-xl border border-ink-700 bg-ink-900 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-mist-400">
                        Resumen IA
                      </h3>
                      {active.summarized_at && (
                        <span className="font-mono text-[10px] text-mist-500">
                          {dateLabel(active.summarized_at)}
                        </span>
                      )}
                    </div>

                    {!active.summary ? (
                      <p className="mt-3 text-xs leading-relaxed text-mist-500">
                        Todavía sin resumen. Dicta o escribe la nota y pulsa «Resumir
                        con IA».
                      </p>
                    ) : (
                      <p className="mt-3 text-sm leading-relaxed text-mist-300">
                        {active.summary}
                      </p>
                    )}

                    {active.model_used && (
                      <p className="mt-3 truncate font-mono text-[10px] text-mist-500">
                        {active.model_used}
                      </p>
                    )}
                  </div>

                  {Boolean(active.key_points?.length) && (
                    <div className="rounded-xl border border-ink-700 bg-ink-900 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-mist-400">
                        Puntos clave
                      </h3>
                      <ul className="mt-3 space-y-2 text-sm text-mist-300">
                        {active.key_points!.map((point, index) => (
                          <li key={`${index}-${point.slice(0, 12)}`} className="flex gap-2">
                            <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                            <span className="leading-relaxed">{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {Boolean(active.tasks?.length) && (
                    <div className="rounded-xl border border-ink-700 bg-ink-900 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-mist-400">
                        Tareas
                      </h3>
                      <ul className="mt-3 space-y-2 text-sm text-mist-300">
                        {active.tasks!.map((task, index) => (
                          <li key={`${index}-${task.slice(0, 12)}`} className="flex gap-2">
                            <span className="mt-0.5 text-accent">□</span>
                            <span className="leading-relaxed">{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {Boolean(active.tags?.length) && (
                    <div className="flex flex-wrap gap-1.5">
                      {active.tags!.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-ink-700 px-2 py-1 text-[11px] text-mist-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
