import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getPublicSettings } from "@/lib/db";
import SettingsForm from "./SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const settings = getPublicSettings(user.id);

  return (
    <main className="min-h-screen bg-ink-950">
      <header className="border-b border-ink-700">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/app" className="flex items-center gap-2 text-sm text-mist-300 hover:text-paper">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Mis notas
          </Link>
          <span className="text-xs uppercase tracking-[0.2em] text-mist-500">
            {user.name}
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-6 py-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-accent">
          Configuración
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Motor de IA</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-mist-400">
          Elige el proveedor, el modelo y pega tu clave. Puedes cambiarlo cuando
          quieras: las notas no se tocan.
        </p>

        <SettingsForm initial={settings} />
      </div>
    </main>
  );
}
