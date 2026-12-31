import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/oswald/500.css";
import "@fontsource/oswald/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "FYYRAFT — Survive the Lost Archipelago",
  description: "Game survival crafting 3D kooperatif di lautan Nusantara.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="antialiased">{children}</body>
    </html>
  );
}
