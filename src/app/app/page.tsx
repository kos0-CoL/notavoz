import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getPublicSettings, listNotes } from "@/lib/db";
import Workspace from "./Workspace";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const notes = listNotes(user.id);
  const settings = getPublicSettings(user.id);

  return <Workspace user={user} initialNotes={notes} settings={settings} />;
}
