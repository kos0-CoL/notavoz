import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  clearSettingsKey,
  getSettingsRow,
  saveSettings,
  toPublicSettings,
} from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { getProvider } from "@/lib/providers";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  const row = getSettingsRow(user.id);
  if (!row) return NextResponse.json({ error: "Sin configuración." }, { status: 404 });
  return NextResponse.json({ settings: toPublicSettings(row) });
}

export async function PUT(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });

  try {
    const body = (await request.json()) as {
      provider?: string;
      model?: string;
      apiKey?: string;
      baseUrl?: string;
      geminiKey?: string;
      language?: string;
      tone?: string;
      clearKey?: "api" | "gemini";
    };

    if (body.clearKey === "api") clearSettingsKey(user.id, "api_key");
    if (body.clearKey === "gemini") clearSettingsKey(user.id, "gemini_key");

    const current = getSettingsRow(user.id);
    const provider = getProvider(body.provider ?? current?.provider);
    if (!provider) {
      return NextResponse.json({ error: "Proveedor desconocido." }, { status: 400 });
    }
    const model = (body.model ?? current?.model ?? "").trim();
    if (!model) {
      return NextResponse.json({ error: "Escribe un modelo." }, { status: 400 });
    }

    const baseUrl = (body.baseUrl ?? current?.base_url ?? "").trim();
    if (provider.id === "custom" && !/^https?:\/\//.test(baseUrl)) {
      return NextResponse.json(
        { error: "Para un proveedor propio escribe una URL http(s) base." },
        { status: 400 },
      );
    }

    const apiKey = body.apiKey?.trim();
    const geminiKey = body.geminiKey?.trim();

    saveSettings(user.id, {
      provider: provider.id,
      model,
      baseUrl: baseUrl || null,
      apiKey: apiKey ? encryptSecret(apiKey) : null,
      geminiKey: geminiKey ? encryptSecret(geminiKey) : null,
      language: body.language || current?.language || "es-ES",
      tone: body.tone || current?.tone || "breve",
    });

    const saved = getSettingsRow(user.id)!;
    return NextResponse.json({ settings: toPublicSettings(saved) });
  } catch {
    return NextResponse.json(
      { error: "No se pudo guardar la configuración." },
      { status: 500 },
    );
  }
}
