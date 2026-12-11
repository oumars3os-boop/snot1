import Link from "next/link";
import type { AuthedUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import LogoutButton from "./LogoutButton";

export default async function Header({ user }: { user?: AuthedUser | null }) {
  const isAdmin = user?.role === "admin";
  const vodAllowed = isAdmin || (user ? await isVodEnabledForClient(user.id) : true);
  const items = [
    { href: "/", label: "Accueil" },
    ...(isAdmin ? [{ href: "/playlists", label: "Playlists" }, { href: "/programs", label: "Mes programmes" }, { href: "/clients", label: "Clients" }, { href: "/sessions", label: "Appareils" }] : []),
    ...(vodAllowed ? [{ href: "/movies", label: "Films" }, { href: "/series", label: "Séries" }] : []),
  ];
  const link = "whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100";
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
          </span>
          <span className="flex flex-col leading-tight">
            SNOT
            {user && (
              <span className={"text-[10px] font-bold uppercase tracking-wider " + (isAdmin ? "text-amber-300" : "text-emerald-300")}>
                {isAdmin ? "Administrateur" : "Client"}
              </span>
            )}
          </span>
        </Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {items.map((it) => <Link key={it.href} href={it.href} className={link}>{it.label}</Link>)}
        </nav>
        {user && (
          <div className="ml-auto flex items-center gap-3">
            {user.role === "client" && (
              <span className="max-w-[9rem] truncate rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1.5 text-[10px] font-semibold text-emerald-200 sm:max-w-none sm:px-3 sm:text-xs">
                {user.expiresAt
                  ? `Expire le ${new Date(user.expiresAt).toLocaleDateString("fr-FR")}`
                  : "Abonnement actif"}
              </span>
            )}
            <LogoutButton />
          </div>
        )}
      </div>
      <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 md:hidden">
        {items.map((it) => <Link key={it.href} href={it.href} className={link}>{it.label}</Link>)}
      </nav>
    </header>
  );
}
