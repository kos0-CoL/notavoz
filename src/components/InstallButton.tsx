"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isIosDevice(): boolean {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  return /macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

export default function InstallButton() {
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    setInstalled(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
    setIos(isIosDevice());

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!showSteps) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowSteps(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSteps]);

  async function install() {
    if (ios) {
      setShowSteps(true);
      return;
    }
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } finally {
      setPromptEvent(null);
    }
  }

  if (installed || (!promptEvent && !ios)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Instalar la app"
        className="flex items-center gap-2 rounded-md border border-accent/30 px-2.5 py-1.5 text-xs text-accent transition hover:bg-accent/10"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
          <path d="M12 10v6m0 0-2.5-2.5M12 16l2.5-2.5" />
        </svg>
        <span className="hidden sm:inline">Instalar</span>
      </button>

      {showSteps &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label="Cómo instalar en iPhone"
            onClick={() => setShowSteps(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-ink-700 bg-ink-900 p-5"
              onClick={(event) => event.stopPropagation()}
            >
              <h2 className="text-base font-semibold">Instalar en iPhone</h2>
              <p className="mt-2 text-xs leading-relaxed text-mist-400">
                Safari la guarda en el inicio. Si usas otro navegador, abre esta
                página en Safari.
              </p>

              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-mist-300">
                {[
                  "Toca Compartir, el cuadrado con la flecha hacia arriba.",
                  "Elige «Añadir a pantalla de inicio».",
                  "Pulsa «Añadir».",
                ].map((step, index) => (
                  <li key={step} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-700 text-xs">
                      {index + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>

              <button
                type="button"
                onClick={() => setShowSteps(false)}
                className="mt-5 w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-accent-dim"
              >
                Entendido
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
