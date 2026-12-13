import type { AiConfig, Note, SettingsRow, SummaryData } from "./types";
import { getProvider, providerEnvKey } from "./providers";
import { decryptSecret } from "./crypto";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function resolveConfig(row: SettingsRow): AiConfig | null {
  const info = getProvider(row.provider);
  if (!info || !row.model) return null;
  const apiKey = decryptSecret(row.api_key) || providerEnvKey(row.provider) || "";
  const baseUrl = (row.base_url || info.baseUrl).replace(/\/+$/, "");
  if (!apiKey || !baseUrl) return null;
  return { provider: row.provider, model: row.model, apiKey, baseUrl };
}

function errorDetail(body: string): string {
  try {
    const data = JSON.parse(body);
    const msg =
      data?.error?.message || data?.message || data?.error || data?.detail;
    if (typeof msg === "string") return msg;
    if (msg && typeof msg === "object") return JSON.stringify(msg);
  } catch {
    /* plain text body */
  }
  return body.slice(0, 300);
}

export async function chatCompletion(
  config: AiConfig,
  messages: ChatMessage[],
  options: { json?: boolean; temperature?: number } = {},
): Promise<string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://notavoz.local";
    headers["X-Title"] = "NotaVoz";
  }

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? 0.2,
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(90_000),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `El proveedor respondió ${response.status}: ${errorDetail(text)}`,
    );
  }
  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("La respuesta del proveedor no es JSON válido.");
  }
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("El proveedor devolvió una respuesta vacía.");
  return content;
}

const TONES: Record<string, string> = {
  breve: "Resumen breve y directo, 3 a 5 frases.",
  detallado:
    "Resumen detallado y estructurado, con contexto y ejemplos si aparecen.",
  estudio:
    "Resumen orientado a estudiar: ideas ordenadas, definiciones y datos clave.",
  reunion:
    "Resumen orientado a reuniones: decisiones, acuerdos y próximos pasos.",
};

const SUMMARY_SYSTEM = `Eres un asistente que organiza apuntes tomados con voz.
Devuelve SOLO un objeto JSON válido, sin bloques de código ni texto extra, con esta forma exacta:
{"titulo": string, "resumen": string, "puntosClave": string[], "tareas": string[], "etiquetas": string[]}
Reglas:
- Escribe en español, corrigiendo errores obvios de dictado.
- "titulo": máximo 8 palabras, concreto.
- "resumen": 3 a 6 frases que capturen la idea central.
- "puntosClave": entre 3 y 6 ideas, cada una de una línea.
- "tareas": solo acciones concretas que el texto pide hacer; usa [] si no hay.
- "etiquetas": entre 2 y 5 etiquetas en minúsculas, sin numeral.
- No inventes datos que no estén en el apunte.`;

function parseSummary(raw: string): SummaryData {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("El modelo no devolvió JSON.");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));

  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value
          .map((item) => {
            if (typeof item === "string") return item.trim();
            if (item && typeof item === "object" && "texto" in item) {
              return String((item as { texto: unknown }).texto).trim();
            }
            return "";
          })
          .filter(Boolean)
      : [];

  const resumen = typeof parsed.resumen === "string" ? parsed.resumen.trim() : "";
  if (!resumen) throw new Error("El resumen llegó vacío.");
  return {
    titulo: typeof parsed.titulo === "string" ? parsed.titulo.trim() : "",
    resumen,
    puntosClave: strings(parsed.puntosClave ?? parsed.puntos_clave),
    tareas: strings(parsed.tareas),
    etiquetas: strings(parsed.etiquetas),
  };
}

export async function summarizeNote(
  config: AiConfig,
  note: Note,
  tone = "breve",
): Promise<SummaryData> {
  const prompt = [
    `Nombre del apunte: ${note.title}`,
    `Estilo pedido: ${TONES[tone] ?? TONES.breve}`,
    "",
    "Contenido del apunte:",
    note.content.slice(0, 24_000),
  ].join("\n");

  const raw = await chatCompletion(
    config,
    [
      { role: "system", content: SUMMARY_SYSTEM },
      { role: "user", content: prompt },
    ],
    { json: true },
  );
  return parseSummary(raw);
}

export async function listModels(config: AiConfig): Promise<string[]> {
  const response = await fetch(`${config.baseUrl}/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`El proveedor respondió ${response.status}: ${errorDetail(text)}`);
  }
  const data = JSON.parse(text) as { data?: { id?: string }[] };
  const ids = (data.data ?? [])
    .map((model) => model.id)
    .filter((id): id is string => Boolean(id));
  if (!ids.length) throw new Error("El proveedor no devolvió modelos.");
  return ids.sort();
}

export async function testConnection(config: AiConfig): Promise<string> {
  const reply = await chatCompletion(
    config,
    [
      { role: "system", content: "Responde solo con: OK" },
      { role: "user", content: "Prueba de conexión." },
    ],
    { temperature: 0 },
  );
  return reply.trim().slice(0, 40);
}

/** Transcribe recorded audio with the Gemini API (native endpoint). */
export async function transcribeAudio(
  apiKey: string,
  audio: Buffer,
  mimeType: string,
  language: string,
): Promise<string> {
  const model = process.env.GEMINI_TRANSCRIBE_MODEL || "gemini-2.5-flash";
  const languageHint = language.startsWith("es") ? "español" : "el idioma del audio";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Transcribe este audio en ${languageHint}. Devuelve solo el texto transcrito, con puntuación, sin comentarios.`,
              },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: audio.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Gemini respondió ${response.status}: ${errorDetail(text)}`);
  }
  const data = JSON.parse(text) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const out = parts
    .map((part) => part.text ?? "")
    .join(" ")
    .trim();
  if (!out) throw new Error("Gemini no devolvió texto para este audio.");
  return out;
}
