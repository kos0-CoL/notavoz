import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const user = await getSession();
  if (user) redirect("/app");

  return (
    <main className="min-h-screen bg-ink-950 text-paper lg:grid lg:grid-cols-2">
      <section className="relative overflow-hidden border-b border-ink-700 px-6 py-10 sm:px-12 lg:border-b-0 lg:border-r lg:py-16">
        <div className="grid-texture pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />

        <div className="relative flex h-full max-w-lg flex-col">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-ink-950">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight">NotaVoz</span>
          </div>

          <div className="mt-14 lg:mt-auto">
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-accent">
              Apuntes por voz
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
              Habla.
              <br />
              La IA ordena
              <br />
              <span className="text-mist-400">y resume.</span>
            </h1>
            <p className="mt-6 max-w-md text-sm leading-relaxed text-mist-300">
              Dicta una clase, una reunión o una idea suelta. NotaVoz transcribe,
              resume y saca tareas. Cada usuario ve solo sus notas.
            </p>

            <ul className="mt-10 space-y-4 text-sm text-mist-300">
              {[
                ["Voz a texto", "Dictado en vivo en el navegador y transcripción de audio con Gemini."],
                ["Resumen con IA", "Resumen, puntos clave, tareas y etiquetas en un clic."],
                ["Tu proveedor", "OpenRouter, Gemini, OpenAI, Groq, Mistral u otro compatible."],
              ].map(([title, text]) => (
                <li key={title} className="flex gap-3">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="font-medium text-paper">{title}.</strong> {text}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-14 text-[11px] uppercase tracking-[0.2em] text-mist-500">
            Cuentas separadas · Claves cifradas
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <LoginForm />
      </section>
    </main>
  );
}
