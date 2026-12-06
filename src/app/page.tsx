import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getChannelsForUser, getMovies, getSeries } from "@/lib/catalog";
import Header from "@/components/Header";
import ChannelCard from "@/components/ChannelCard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  const channels = await getChannelsForUser(user);
  const movies = await getMovies();
  const series = await getSeries();

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div
          className={
            "mb-6 flex items-center gap-3 rounded-2xl border px-5 py-4 " +
            (user?.role === "admin" ? "border-amber-500/40 bg-amber-500/10" : "border-emerald-500/40 bg-emerald-500/10")
          }
        >
          <span className={"flex h-12 w-12 items-center justify-center rounded-xl " + (user?.role === "admin" ? "bg-amber-500" : "bg-emerald-500")}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
          </span>
          <div>
            <div className="text-lg font-bold leading-tight">SNOT Streaming</div>
            <div className={"text-sm font-bold uppercase tracking-wider " + (user?.role === "admin" ? "text-amber-300" : "text-emerald-300")}>
              {user?.role === "admin" ? "Panneau Administrateur" : "Accès Direct au Catalogue"}
            </div>
          </div>
        </div>

        {user?.role === "admin" ? (
          <section>
            <h1 className="mb-1 text-2xl font-bold">Administration</h1>
            <p className="mb-6 text-sm text-zinc-400">
              {channels.length} chaînes · {movies.length} films · {series.length} séries dans le catalogue.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Link href="/playlists" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Playlists</Link>
              <Link href="/clients" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Clients</Link>
              <Link href="/sessions" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Appareils</Link>
            </div>
          </section>
        ) : (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold">Chaînes en direct</h1>
                <p className="text-xs text-zinc-400">{channels.length} chaînes disponibles en accès direct</p>
              </div>
            </div>

            {channels.length === 0 ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
                Aucune chaîne n'est disponible pour le moment.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {channels.map((c) => (
                  <ChannelCard key={c.id} channel={c} />
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </>
  );
}
