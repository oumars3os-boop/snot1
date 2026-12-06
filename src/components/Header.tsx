import Link from "next/link";
import type { AuthedUser } from "@/lib/auth";
import { formatPhone } from "@/lib/phone";

export default async function Header({ user }: { user?: AuthedUser | null }) {
  const isAdmin = user?.role === "admin";
  const items = isAdmin
    ? [
        { href: "/", label: "Accueil" },
        { href: "/movies", label: "Films" },
        { href: "/series", label: "Séries" },
        { href: "/playlists", label: "Playlists" },
        { href: "/clients", label: "Clients" },
        { href: "/sessions", label: "Appareils" },
      ]
    : [
        { href: "/", label: "Chaînes" },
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
            <span className={"text-[10px] font-bold uppercase tracking-wider " + (isAdmin ? "text-amber-300" : "text-emerald-300")}>
              {isAdmin ? "Administrateur" : "Direct / Public"}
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
        <div className="ml-auto flex items-center gap-3">
          {user ? (
            <>
              <span className="hidden items-center gap-2 rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400 sm:flex">
                <span className={"rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide " + (isAdmin ? "bg-amber-500/20 text-amber-300" : "bg-emerald-500/20 text-emerald-300")}>{isAdmin ? "Administrateur" : "Client"}</span>
                {formatPhone(user.phone)}
              </span>
              <form action={async () => {
                "use server";
                const { clearSessionCookie } = await import("@/lib/auth");
                const { revokeSession } = await import("@/lib/db");
                const { getCurrentUser } = await import("@/lib/auth");
                const u = await getCurrentUser();
                if (u) await revokeSession(u.jti);
                await clearSessionCookie();
                const { redirect } = await import("next/navigation");
                redirect("/");
              }}>
                <button className="rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">Déconnexion</button>
              </form>
            </>
          ) : (
            <Link href="/login" className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-500">
              Espace Admin
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
