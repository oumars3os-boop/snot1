import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getSeriesEpisodes } from "@/lib/catalog";
import Header from "@/components/Header";

export const dynamic = "force-dynamic";

export default async function SeriesDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const episodes = await getSeriesEpisodes(id);
  if (episodes.length === 0) notFound();
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Épisodes</h1>
        <div className="flex flex-col gap-2">
          {episodes.map((e) => (
            <Link
              key={e.id}
              href={`/watch/${encodeURIComponent(e.id)}`}
              className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 hover:border-brand-500"
            >
              <span className="text-sm font-medium">{e.title}</span>
              <span className="text-xs text-zinc-500">▶</span>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
