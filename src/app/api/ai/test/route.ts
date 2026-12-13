import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSettingsRow } from "@/lib/db";
import { testConnection, resolveConfig } from "@/lib/ai";
import { getProvider, providerEnvKey } from "@/lib/providers";
import type { AiConfig } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });

  const row = getSettingsRow(user.id);
  if (!row) return NextResponse.json({ error: "Sin configuración." }, { status: 400 });

  let body: { provider?: string; model?: string; apiKey?: string; baseUrl?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    /* use stored settings */
  }

  let config: AiConfig | null;
  if (body.provider) {
    const info = getProvider(body.provider);
    if (!info) {
      return NextResponse.json({ error: "Proveedor desconocido." }, { status: 400 });
    }
    const baseUrl = (body.baseUrl || info.baseUrl).replace(/\/+$/, "");
    const apiKey = body.apiKey?.trim() || providerEnvKey(body.provider) || "";
    const model = body.model?.trim() || info.defaultModel;
    config = baseUrl && apiKey && model ? { provider: body.provider, model, apiKey, baseUrl } : null;
  } else {
    config = resolveConfig(row);
  }

  if (!config) {
    return NextResponse.json(
      { error: "Falta la clave o la URL base del proveedor." },
      { status: 400 },
    );
  }

  try {
    const reply = await testConnection(config);
    return NextResponse.json({ ok: true, model: config.model, reply });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Fallo de conexión.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
