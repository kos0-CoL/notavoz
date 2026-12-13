import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deleteNote, getNote, updateNote } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  const { id } = await params;
  const note = getNote(user.id, id);
  if (!note) return NextResponse.json({ error: "Nota no encontrada." }, { status: 404 });
  return NextResponse.json({ note });
}

export async function PATCH(request: Request, { params }: Params) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  const { id } = await params;
  try {
    const body = (await request.json()) as {
      title?: string;
      content?: string;
      source?: string;
    };
    const note = updateNote(user.id, id, {
      title:
        body.title !== undefined
          ? body.title.trim().slice(0, 200) || "Nota sin título"
          : undefined,
      content: body.content !== undefined ? body.content.slice(0, 200_000) : undefined,
      source: body.source,
    });
    if (!note) return NextResponse.json({ error: "Nota no encontrada." }, { status: 404 });
    return NextResponse.json({ note });
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la nota." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  const { id } = await params;
  if (!deleteNote(user.id, id)) {
    return NextResponse.json({ error: "Nota no encontrada." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
