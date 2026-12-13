import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSettingsRow } from "@/lib/db";
import { transcribeAudio } from "@/lib/ai";
import { decryptSecret } from "@/lib/crypto";
import { providerEnvKey } from "@/lib/providers";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "No llegó ningún audio." }, { status: 400 });
  }
  if (file.size > 20 * 1024 * 1024) {
    return NextResponse.json({ error: "El audio supera los 20 MB." }, { status: 413 });
  }

  const row = getSettingsRow(user.id);
  const apiKey =
    decryptSecret(row?.gemini_key) ||
    providerEnvKey("gemini") ||
    (row?.provider === "gemini" ? decryptSecret(row.api_key) : null);

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Para transcribir audio necesitas una clave de Google Gemini en Configuración.",
      },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const rawType = file.type || "audio/webm";
    const mimeType =
      rawType === "audio/x-m4a" || rawType === "audio/mp4"
        ? "audio/m4a"
        : rawType === "audio/mpeg"
          ? "audio/mp3"
          : rawType;
    const text = await transcribeAudio(apiKey, buffer, mimeType, row?.language ?? "es-ES");
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo transcribir.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
