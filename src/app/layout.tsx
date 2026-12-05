import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SNOT",
  description: "Lecteur IPTV privé : chaînes, films et séries de vos propres playlists autorisées.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
