"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PROVIDERS, getProvider } from "@/lib/providers";
import type { PublicSettings } from "@/lib/types";

const LANGUAGES: [string, string][] = [
  ["es-ES", "Español (España)"],
  ["es-MX", "Español (Latinoamérica)"],
  ["en-US", "English (US)"],
  ["pt-BR", "Português (Brasil)"],
  ["fr-FR", "Français"],
  ["de-DE", "Deutsch"],
  ["it-IT", "Italiano"],
];

const TONES: [string, string][] = [
  ["breve", "Breve y directo"],
  ["detallado", "Detallado"],
  ["estudio", "Para estudiar"],
  ["reunion", "Para reuniones"],
];

export default function SettingsForm({ initial }: { initial: PublicSettings }) {
  const router = useRouter();
  const [provider, setProvider] = useState(initial.provider);
  const [model, setModel] = useState(initial.model);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [language, setLanguage] = useState(initial.language);
  const [tone, setTone] = useState(initial.tone);
  const [hasKey, setHasKey] = useState(initial.hasKey);
  const [hasGeminiKey, setHasGeminiKey] = useState(initial.hasGeminiKey);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<null | "save" | "test" | "models">(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  const info = getProvider(provider);

  function changeProvider(value: string) {
    const next = getProvider(value);
    setProvider(value);
    setModels([]);
    setMessage(null);
    if (next) {
      setModel(next.defaultModel);
      setBaseUrl(next.baseUrl);
    }
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy("save");
    setMessage(null);
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          baseUrl: provider === "custom" ? baseUrl : "",
          apiKey: apiKey || undefined,
          geminiKey: geminiKey || undefined,
          language,
          tone,
        }),
      });
      const payload = (await response.json()) as {
        settings?: PublicSettings;
        error?: string;
      };
      if (!response.ok || !payload.settings) {
        setMessage({ kind: "error", text: payload.error ?? "No se pudo guardar." });
        return;
      }
      setHasKey(payload.settings.hasKey);
      setHasGeminiKey(payload.settings.hasGeminiKey);
      setApiKey("");
      setGeminiKey("");
      setMessage({ kind: "ok", text: "Configuración guardada." });
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: "Sin conexión con el servidor." });
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setMessage(null);
    try {
      const response = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, apiKey, baseUrl }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        model?: string;
        reply?: string;
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        setMessage({ kind: "error", text: payload.error ?? "Fallo de conexión." });
        return;
      }
      setMessage({
        kind: "ok",
        text: `Conexión correcta con ${payload.model}. Respuesta: ${payload.reply}`,
      });
    } catch {
      setMessage({ kind: "error", text: "Sin conexión con el servidor." });
    } finally {
      setBusy(null);
    }
  }

  async function loadModels() {
    setBusy("models");
    setMessage(null);
    try {
      const response = await fetch("/api/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey, baseUrl }),
      });
      const payload = (await response.json()) as { models?: string[]; error?: string };
      if (!response.ok || !payload.models) {
        setMessage({ kind: "error", text: payload.error ?? "No se pudo listar." });
        return;
      }
      setModels(payload.models);
      setMessage({
        kind: "ok",
        text: `${payload.models.length} modelos disponibles. Escribe o elige uno en el campo Modelo.`,
      });
    } catch {
      setMessage({ kind: "error", text: "Sin conexión con el servidor." });
    } finally {
      setBusy(null);
    }
  }

  async function clearKey(field: "api" | "gemini") {
    setBusy("save");
    setMessage(null);
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, model, baseUrl, clearKey: field }),
    });
    setBusy(null);
    if (!response.ok) {
      const payload = (await response.json()) as { error?: string };
      setMessage({ kind: "error", text: payload.error ?? "No se pudo borrar la clave." });
      return;
    }
    if (field === "api") setHasKey(false);
    else setHasGeminiKey(false);
    setMessage({ kind: "ok", text: "Clave eliminada." });
    router.refresh();
  }

  const labelClass =
    "mb-1.5 block text-xs uppercase tracking-[0.16em] text-mist-400";
  const inputClass =
    "w-full rounded-lg border border-ink-700 bg-ink-950 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-mist-500 focus:border-accent/60 focus:ring-2 focus:ring-accent/15";

  return (
    <form onSubmit={save} className="mt-8 space-y-6">
      <div className="rounded-2xl border border-ink-700 bg-ink-900 p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Proveedor de IA</h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className={labelClass}>Proveedor</span>
            <select
              value={provider}
              onChange={(event) => changeProvider(event.target.value)}
              className={inputClass}
            >
              {PROVIDERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {info && <span className="mt-1.5 block text-xs text-mist-500">{info.hint}</span>}
          </label>

          {provider === "custom" && (
            <label className="block sm:col-span-2">
              <span className={labelClass}>URL base (compatible con OpenAI)</span>
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://mi-servidor/v1"
                className={inputClass}
              />
            </label>
          )}

          <label className="block">
            <span className={labelClass}>Modelo</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              list="model-options"
              placeholder={info?.defaultModel || "nombre-del-modelo"}
              className={inputClass}
            />
            <datalist id="model-options">
              {(models.length ? models : info?.models ?? []).map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>

          <label className="block">
            <span className={labelClass}>Clave de API</span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="new-password"
              placeholder={hasKey ? "•••••••• guardada" : "Pega tu clave"}
              className={inputClass}
            />
            <span className="mt-1.5 block text-xs text-mist-500">
              {hasKey
                ? "Hay una clave guardada. Déjalo vacío para conservarla."
                : "Se guarda cifrada en la base de datos."}
            </span>
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => void test()}
              disabled={busy !== null}
              className="rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2 text-sm text-paper transition hover:border-accent/40 disabled:opacity-50"
            >
              {busy === "test" ? "Probando…" : "Probar conexión"}
            </button>
            <button
              type="button"
              onClick={() => void loadModels()}
              disabled={busy !== null || !info?.baseUrl}
              className="rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2 text-sm text-paper transition hover:border-accent/40 disabled:opacity-50"
            >
              {busy === "models" ? "Cargando…" : "Ver modelos"}
            </button>
            {hasKey && (
              <button
                type="button"
                onClick={() => void clearKey("api")}
                disabled={busy !== null}
                className="rounded-lg border border-ink-700 px-3.5 py-2 text-sm text-mist-400 transition hover:border-red-500/40 hover:text-red-300 disabled:opacity-50"
              >
                Borrar clave
              </button>
            )}
            {info?.keyUrl && (
              <a
                href={info.keyUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto self-center text-xs text-mist-400 underline decoration-ink-600 underline-offset-4 hover:text-paper"
              >
                Obtener clave
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-ink-700 bg-ink-900 p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Voz y estilo</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelClass}>Idioma del dictado</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className={inputClass}
            >
              {LANGUAGES.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={labelClass}>Estilo del resumen</span>
            <select
              value={tone}
              onChange={(event) => setTone(event.target.value)}
              className={inputClass}
            >
              {TONES.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-ink-700 bg-ink-900 p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Transcripción de audio</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-mist-500">
          El dictado en vivo usa el navegador. Si no está disponible, NotaVoz envía
          el audio a Google Gemini para transcribirlo.
        </p>
        <label className="mt-4 block">
          <span className={labelClass}>Clave de Google Gemini</span>
          <input
            type="password"
            value={geminiKey}
            onChange={(event) => setGeminiKey(event.target.value)}
            autoComplete="new-password"
            placeholder={hasGeminiKey ? "•••••••• guardada" : "Opcional"}
            className={inputClass}
          />
          <span className="mt-1.5 block text-xs text-mist-500">
            {hasGeminiKey
              ? "Ya hay una clave de Gemini guardada."
              : "También puedes definir GEMINI_API_KEY en el servidor."}
          </span>
        </label>
        {hasGeminiKey && (
          <button
            type="button"
            onClick={() => void clearKey("gemini")}
            disabled={busy !== null}
            className="mt-3 rounded-lg border border-ink-700 px-3.5 py-2 text-sm text-mist-400 transition hover:border-red-500/40 hover:text-red-300 disabled:opacity-50"
          >
            Borrar clave de Gemini
          </button>
        )}
      </div>

      {message && (
        <p
          className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
            message.kind === "ok"
              ? "border-accent/25 bg-accent/5 text-accent"
              : "border-red-500/30 bg-red-500/10 text-red-300"
          }`}
        >
          {message.text}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy !== null}
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-dim disabled:opacity-60"
        >
          {busy === "save" ? "Guardando…" : "Guardar configuración"}
        </button>
        <span className="text-xs text-mist-500">
          Los cambios se aplican al siguiente resumen.
        </span>
      </div>
    </form>
  );
}
