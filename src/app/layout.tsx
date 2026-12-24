import type { Metadata, Viewport } from "next";
import "./globals.css";
import ServerAssignment from "@/components/ServerAssignment";
import BackNavigation from "@/components/BackNavigation";
import SessionChecker from "@/components/SessionChecker";
import BuildVersionChecker from "@/components/BuildVersionChecker";
import RealtimeSubscriber from "@/components/RealtimeSubscriber";

export const metadata: Metadata = {
  title: "SNOT",
  description: "Lecteur IPTV privé : chaînes, films et séries de vos propres playlists autorisées.",
};
export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#09090b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        <SessionChecker />
        <ServerAssignment />
        <BackNavigation />
        <RealtimeSubscriber />
        <BuildVersionChecker />
        {children}
      </body>
    </html>
  );
}
