import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NotaVoz — apuntes por voz",
    short_name: "NotaVoz",
    description:
      "Toma notas hablando. La app transcribe tu voz y la IA resume el contenido.",
    lang: "es",
    start_url: "/app",
    scope: "/",
    display: "fullscreen",
    orientation: "portrait",
    background_color: "#07080a",
    theme_color: "#07080a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
