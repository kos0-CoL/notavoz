import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createNote, listNotes } from "@/lib/db";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  return NextResponse.json({ notes: listNotes(user.id) });
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Sin sesión." }, { status: 401 });
  let body: { title?: string; content?: string; source?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    /* empty body is fine */
  }
  const note = createNote(user.id, body);
  return NextResponse.json({ note });
}
