import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getNote, getSettingsRow, nowIso, updateNote } from "@/lib/db";
import { resolveConfig, summarizeNote } from "@/lib/ai";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  const { id } = await params;

  const note = getNote(user.id, id);
  if (!note) return NextResponse.json({ error: "Nota no encontrada." }, { status: 404 });
  if (note.content.trim().length < 20) {
    return NextResponse.json(
      { error: "La nota es muy corta. Añade contenido antes de resumir." },
      { status: 400 },
    );
  }

  const settings = getSettingsRow(user.id);
  if (!settings) {
    return NextResponse.json({ error: "Sin configuración de IA." }, { status: 400 });
  }
  const config = resolveConfig(settings);
  if (!config) {
    return NextResponse.json(
      {
        error:
          "Falta la clave de IA. Guárdala en Configuración o define la variable de entorno del proveedor.",
      },
      { status: 400 },
    );
  }

  try {
    const summary = await summarizeNote(config, note, settings.tone);
    const updated = updateNote(user.id, id, {
      title:
        note.title === "Nota sin título" && summary.titulo
          ? summary.titulo
          : note.title,
      summary: summary.resumen,
      keyPoints: summary.puntosClave,
      tasks: summary.tareas,
      tags: summary.etiquetas,
      modelUsed: `${config.provider}/${config.model}`,
      summarizedAt: nowIso(),
    });
    return NextResponse.json({ note: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo generar el resumen.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
