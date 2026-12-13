export type ProviderId =
  | "openrouter"
  | "gemini"
  | "openai"
  | "groq"
  | "mistral"
  | "custom";

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  keyUrl: string;
  hint: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-2.5-flash",
    models: [
      "google/gemini-2.5-flash",
      "openai/gpt-4o-mini",
      "meta-llama/llama-3.3-70b-instruct",
    ],
    keyUrl: "https://openrouter.ai/keys",
    hint: "Una sola clave para cientos de modelos. Recomendado para empezar.",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-3.8-flash",
    models: [
      "gemini-3.8-flash",
      "gemini-3.7-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-flash-latest",
      "gemini-2.5-flash",
    ],
    keyUrl: "https://aistudio.google.com/apikey",
    hint: "La misma clave sirve para resumir y para transcribir audio.",
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    keyUrl: "https://platform.openai.com/api-keys",
    hint: "Claves de platform.openai.com.",
  },
  {
    id: "groq",
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b"],
    keyUrl: "https://console.groq.com/keys",
    hint: "Muy rápido y con plan gratuito.",
  },
  {
    id: "mistral",
    name: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    models: ["mistral-small-latest", "mistral-medium-latest"],
    keyUrl: "https://console.mistral.ai/api-keys",
    hint: "API compatible con el formato de OpenAI.",
  },
  {
    id: "custom",
    name: "Otro (compatible con OpenAI)",
    baseUrl: "",
    defaultModel: "",
    models: [],
    keyUrl: "",
    hint: "Escribe la URL base del servidor, por ejemplo http://localhost:11434/v1 para Ollama.",
  },
];

export function getProvider(id: string | null | undefined): ProviderInfo | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export const DEFAULT_PROVIDER: ProviderId = "openrouter";

const ENV_KEYS: Record<ProviderId, string> = {
  openrouter: "OPENROUTER_API_KEY",
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
  custom: "CUSTOM_AI_API_KEY",
};

export function providerEnvKey(provider: string): string | undefined {
  const name = ENV_KEYS[provider as ProviderId];
  return name ? process.env[name] : undefined;
}
