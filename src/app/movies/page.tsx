import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import { pageMovies } from "@/lib/catalog";
import { readParams, type SP } from "@/lib/params";
import Header from "@/components/Header";
import PosterCard from "@/components/PosterCard";
import CatalogFilters from "@/components/CatalogFilters";
import Pagination from "@/components/Pagination";
import ErrorBox from "@/components/ErrorBox";

export const dynamic = "force-dynamic";
export const metadata = { title: "Films — SNOT" };

export default async function MoviesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await getCurrentUser();
  if (user && user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    redirect("/?error=" + encodeURIComponent("Cette option n'est pas disponible sur votre compte."));
  }

  const { q, group, page } = readParams(await searchParams);
  let data: Awaited<ReturnType<typeof pageMovies>> | null = null;
  let error: string | null = null;
  try { data = await pageMovies({ q, group, page }); } catch (e: any) { error = e?.message ?? "Erreur inconnue"; }

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-1 text-2xl font-bold">Films</h1>
        {error && <ErrorBox title="Impossible de charger les films" message={error} />}
        {data && (
          <>
            <p className="mb-4 text-xs text-zinc-400">{data.total} film(s)</p>
            <CatalogFilters action="/movies" q={q} group={group} groups={data.groups} placeholder="Rechercher un film…" />
            {data.items.length === 0 ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
                {q || group ? "Aucun film ne correspond à cette recherche." : "Aucun film dans le catalogue (ajoutez une playlist API Xtream)."}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {data.items.map((m) => (
                  <PosterCard key={m.id} href={`/watch/${encodeURIComponent(m.id)}`} title={m.title} logo={m.logo} meta={[m.group, m.year].filter(Boolean).join(" · ")} />
                ))}
              </div>
            )}
            <Pagination basePath="/movies" q={q} group={group} page={data.page} pages={data.pages} />
          </>
        )}
      </main>
    </>
  );
}
