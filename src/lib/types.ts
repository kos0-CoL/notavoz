export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export interface Note {
  id: string;
  user_id: string;
  title: string;
  content: string;
  source: "texto" | "voz";
  summary: string | null;
  key_points: string[] | null;
  tasks: string[] | null;
  tags: string[] | null;
  model_used: string | null;
  summarized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NoteRow {
  id: string;
  user_id: string;
  title: string;
  content: string;
  source: string;
  summary: string | null;
  key_points: string | null;
  tasks: string | null;
  tags: string | null;
  model_used: string | null;
  summarized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SettingsRow {
  user_id: string;
  provider: string;
  model: string;
  api_key: string | null;
  base_url: string | null;
  gemini_key: string | null;
  language: string;
  tone: string;
  updated_at: string;
}

export interface PublicSettings {
  provider: string;
  model: string;
  baseUrl: string;
  language: string;
  tone: string;
  hasKey: boolean;
  hasGeminiKey: boolean;
}

export interface AiConfig {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export interface SummaryData {
  titulo: string;
  resumen: string;
  puntosClave: string[];
  tareas: string[];
  etiquetas: string[];
}
