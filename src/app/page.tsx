import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { catalogCounts, pageChannels } from "@/lib/catalog";
import { readParams, type SP } from "@/lib/params";
import Header from "@/components/Header";
import CatalogFilters from "@/components/CatalogFilters";
import Pagination from "@/components/Pagination";
import ErrorBox from "@/components/ErrorBox";
import ClientChannelsView from "@/components/ClientChannelsView";
import ClientHomeDashboard from "@/components/ClientHomeDashboard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await getCurrentUser();
  const { q, group, page } = readParams(await searchParams);
  const isAdmin = user?.role === "admin";

  let data: Awaited<ReturnType<typeof pageChannels>> | null = null;
  let counts: Awaited<ReturnType<typeof catalogCounts>> | null = null;
  let error: string | null = null;
  try {
    [data, counts] = await Promise.all([pageChannels(user, { q, group, page }), isAdmin ? catalogCounts() : Promise.resolve(null)]);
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
          <section className="mb-8">
            <h1 className="mb-1 text-2xl font-bold">Administration</h1>
            {counts && <p className="mb-4 text-sm text-zinc-400">{counts.channels} chaînes · {counts.movies} films · {counts.series} séries dans le catalogue.</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Link href="/playlists" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Playlists</Link>
              <Link href="/clients" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Clients</Link>
              <Link href="/sessions" className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-brand-500">Appareils</Link>
            </div>
          </section>
        )}

        {data && (
          <section>
            {isAdmin ? (
              <>
                <div className="mb-4">
                  <h2 className="text-2xl font-bold">Chaînes en direct (Administration)</h2>
                  <p className="text-xs text-zinc-400">{data.total} chaîne(s){q || group ? " trouvée(s)" : " disponible(s)"}</p>
                </div>
                <CatalogFilters action="/" q={q} group={group} groups={data.groups} placeholder="Rechercher une chaîne…" />
                <ClientChannelsView items={data.items} />
                <Pagination basePath="/" q={q} group={group} page={data.page} pages={data.pages} />
              </>
            ) : (
              <ClientChannelsView items={data.items} />
            )}
          </section>
        )}
      </main>
    </>
  );
}
