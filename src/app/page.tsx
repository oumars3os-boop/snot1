import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { catalogCounts } from "@/lib/catalog";
import Header from "@/components/Header";
import ErrorBox from "@/components/ErrorBox";
import ClientHomeDashboard from "@/components/ClientHomeDashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";

  let counts: Awaited<ReturnType<typeof catalogCounts>> | null = null;
  let error: string | null = null;
  try {
    counts = isAdmin ? await catalogCounts() : null;
  } catch (e: any) {
    error = e?.message ?? "Erreur inconnue";
  }

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {error && <ErrorBox title="Impossible de charger le catalogue" message={error} />}

        {!isAdmin && <ClientHomeDashboard />}

        {isAdmin && (
          <section className="space-y-6">
            <h1 className="text-2xl font-bold">Administration SNOT</h1>
            {counts && <p className="text-sm text-zinc-400">{counts.channels} chaînes · {counts.movies} films · {counts.series} séries dans le catalogue.</p>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Link href="/playlists" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 hover:border-brand-500 font-semibold">📁 Gérer les Playlists</Link>
              <Link href="/programs" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 hover:border-brand-500 font-semibold">📺 Mes programmes</Link>
              <Link href="/clients" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 hover:border-brand-500 font-semibold">👥 Gérer les Clients</Link>
              <Link href="/sessions" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 hover:border-brand-500 font-semibold">📱 Appareils connectés</Link>
            </div>
            <div className="pt-4">
              <Link href="/live" className="inline-block rounded-2xl bg-brand-600 px-6 py-3 font-semibold text-white hover:bg-brand-500">
                📺 Voir la TV en direct (Favoris & Chaînes)
              </Link>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
