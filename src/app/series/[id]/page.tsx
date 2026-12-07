import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { isVodEnabledForClient } from "@/lib/db";
import { episodeWatchId, getSeriesPage } from "@/lib/catalog";
import { imgSrc } from "@/lib/stream";
import Header from "@/components/Header";
import SmartImg from "@/components/SmartImg";
import ErrorBox from "@/components/ErrorBox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function SeriesDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (user && user.role === "client" && !(await isVodEnabledForClient(user.id))) {
    redirect("/?error=" + encodeURIComponent("Cette option n'est pas disponible sur votre compte."));
  }

  const { id } = await params;
  const s = await getSeriesPage(decodeURIComponent(id));
  if (!s) notFound();
  const [, pid, sid] = s.id.split("::");
  const total = s.detail.seasons.reduce((n, x) => n + x.episodes.length, 0);

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <Link href="/series" className="mb-4 inline-block text-sm text-zinc-400 hover:text-zinc-100">← Séries</Link>
        <div className="mb-6 flex gap-4">
          <div className="flex aspect-[2/3] w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 sm:w-36">
            <SmartImg src={imgSrc(s.logo)} fallback={s.title} className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{s.title}</h1>
            <p className="mt-1 text-xs text-zinc-400">
              {[s.detail.year, s.detail.genre, s.detail.rating && `★ ${s.detail.rating}`, `${s.detail.seasons.length} saison(s)`, `${total} épisode(s)`].filter(Boolean).join(" · ")}
            </p>
            {s.detail.plot && <p className="mt-3 line-clamp-6 text-sm text-zinc-300">{s.detail.plot}</p>}
          </div>
        </div>

        {s.providerError && <ErrorBox title="Le fournisseur n'a pas renvoyé les épisodes" message={`${s.providerError}. Réessayez dans un instant.`} />}
        {!s.providerError && total === 0 && (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">Aucun épisode disponible pour cette série.</p>
        )}

        <div className="space-y-6">
          {s.detail.seasons.map((se) => (
            <section key={se.season}>
              <h2 className="mb-2 text-lg font-semibold">Saison {se.season}</h2>
              <div className="flex flex-col gap-2">
                {se.episodes.map((e) => (
                  <Link
                    key={e.id}
                    href={`/watch/${encodeURIComponent(episodeWatchId(pid, sid, e))}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 hover:border-brand-500"
                  >
                    <span className="min-w-0 truncate text-sm font-medium"><span className="mr-2 text-zinc-500">E{e.num}</span>{e.title}</span>
                    <span className="text-xs text-zinc-500">▶</span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
