import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getChannelsForUser, getMovies, getSeries } from "@/lib/catalog";
import Header from "@/components/Header";
import ChannelCard from "@/components/ChannelCard";
import PosterCard from "@/components/PosterCard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const channels = await getChannelsForUser(user);
  const movies = await getMovies();
  const series = await getSeries();

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        {user.role === "admin" ? (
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
            <h1 className="mb-4 text-2xl font-bold">Chaînes</h1>
            {channels.length === 0 ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
                Aucune chaîne n'est disponible pour votre compte pour le moment. Contactez l'administrateur.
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
