"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Mode = "login" | "register";

export default function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "register" ? { name, email, password } : { email, password },
        ),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "No se pudo completar la operación.");
        return;
      }
      router.replace("/app");
      router.refresh();
    } catch {
      setError("Fallo de conexión. Inténtalo otra vez.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-8 flex rounded-lg border border-ink-700 bg-ink-900 p-1 text-sm">
        {(
          [
            ["login", "Entrar"],
            ["register", "Crear cuenta"],
          ] as [Mode, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setMode(value);
              setError(null);
            }}
            className={`flex-1 rounded-md px-3 py-2 transition ${
              mode === value
                ? "bg-ink-700 text-paper"
                : "text-mist-400 hover:text-paper"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <h2 className="text-2xl font-semibold tracking-tight">
        {mode === "login" ? "Vuelve a tus apuntes" : "Tu espacio de notas"}
      </h2>
      <p className="mt-2 text-sm text-mist-400">
        {mode === "login"
          ? "Entra con tu correo y contraseña."
          : "Crea una cuenta. Cada usuario guarda sus notas por separado."}
      </p>

      <form onSubmit={submit} className="mt-8 space-y-4">
        {mode === "register" && (
          <label className="block">
            <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-mist-400">
              Nombre
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
              placeholder="Ana"
              className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-mist-500 focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
            />
          </label>
        )}

        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-mist-400">
            Correo
          </span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="ana@correo.com"
            className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-mist-500 focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-mist-400">
            Contraseña
          </span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={mode === "register" ? 8 : undefined}
            placeholder={mode === "register" ? "Mínimo 8 caracteres" : "••••••••"}
            className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-mist-500 focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
          />
        </label>

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-2 w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-dim disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? "Un momento…"
            : mode === "login"
              ? "Entrar"
              : "Crear cuenta"}
        </button>
      </form>

      <p className="mt-6 text-xs leading-relaxed text-mist-500">
        Las claves de IA se guardan cifradas y nunca se muestran de nuevo. Si no
        configuras una, puedes usar las variables del servidor.
      </p>
    </div>
  );
}
