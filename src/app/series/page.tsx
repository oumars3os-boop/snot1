import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import { pageSeries } from "@/lib/catalog";
import { readParams, type SP } from "@/lib/params";
import Header from "@/components/Header";
import PosterCard from "@/components/PosterCard";
import CatalogFilters from "@/components/CatalogFilters";
import Pagination from "@/components/Pagination";
import ErrorBox from "@/components/ErrorBox";

export const dynamic = "force-dynamic";
export const metadata = { title: "Séries — SNOT" };

export default async function SeriesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await getCurrentUser();
  if (user && user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    redirect("/?error=" + encodeURIComponent("Cette option n'est pas disponible sur votre compte."));
  }

  const { q, group, page } = readParams(await searchParams);
  let data: Awaited<ReturnType<typeof pageSeries>> | null = null;
  let error: string | null = null;
  try { data = await pageSeries({ q, group, page }); } catch (e: any) { error = e?.message ?? "Erreur inconnue"; }

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-1 text-2xl font-bold">Séries</h1>
        {error && <ErrorBox title="Impossible de charger les séries" message={error} />}
        {data && (
          <>
            <p className="mb-4 text-xs text-zinc-400">{data.total} série(s)</p>
            <CatalogFilters action="/series" q={q} group={group} groups={data.groups} placeholder="Rechercher une série…" />
            {data.items.length === 0 ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
                {q || group ? "Aucune série ne correspond à cette recherche." : "Aucune série dans le catalogue (ajoutez une playlist API Xtream)."}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {data.items.map((m) => (
                  <PosterCard key={m.id} href={`/series/${encodeURIComponent(m.id)}`} title={m.title} logo={m.logo} meta={[m.group, m.year].filter(Boolean).join(" · ")} />
                ))}
              </div>
            )}
            <Pagination basePath="/series" q={q} group={group} page={data.page} pages={data.pages} />
          </>
        )}
      </main>
    </>
  );
}
