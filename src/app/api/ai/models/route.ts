import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSettingsRow } from "@/lib/db";
import { listModels } from "@/lib/ai";
import { getProvider, providerEnvKey } from "@/lib/providers";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    provider?: string;
    apiKey?: string;
    baseUrl?: string;
  };
  const row = getSettingsRow(user.id);
  const providerId = body.provider || row?.provider || "openrouter";
  const info = getProvider(providerId);
  if (!info) return NextResponse.json({ error: "Proveedor desconocido." }, { status: 400 });

  const baseUrl = (body.baseUrl || info.baseUrl || "").replace(/\/+$/, "");
  const apiKey = body.apiKey?.trim() || providerEnvKey(providerId) || "";
  if (!baseUrl) {
    return NextResponse.json({ error: "Falta la URL base." }, { status: 400 });
  }

  try {
    const models = await listModels({ provider: providerId, model: "", apiKey, baseUrl });
    return NextResponse.json({ models });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo listar.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
