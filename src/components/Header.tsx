import Link from "next/link";
import type { AuthedUser } from "@/lib/auth";

export default async function Header({ user }: { user?: AuthedUser | null }) {
  const items = [
    { href: "/", label: "Accueil" },
    { href: "/playlists", label: "Playlists" },
    { href: "/clients", label: "Clients" },
    { href: "/sessions", label: "Appareils" },
    { href: "/movies", label: "Films" },
    { href: "/series", label: "Séries" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
          </span>
          <span className="flex flex-col leading-tight">
            SNOT
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Accès Administrateur Libre
            </span>
          </span>
        </Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {items.map((it) => (
            <Link key={it.href} href={it.href} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100">
              {it.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 md:hidden">
          <Link href="/playlists" className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-zinc-900">
            Playlists
          </Link>
          <Link href="/clients" className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-zinc-900">
            Clients
          </Link>
        </div>
      </div>
    </header>
  );
}
