import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSeries } from "@/lib/catalog";
import Header from "@/components/Header";
import PosterCard from "@/components/PosterCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Séries — SNOT" };

export default async function SeriesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const series = await getSeries();
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Séries</h1>
        {series.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">Aucune série dans le catalogue.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {series.map((s) => (
              <PosterCard key={s.id} href={`/series/${encodeURIComponent(s.id)}`} title={s.title} logo={s.logo} meta={[s.group, s.year].filter(Boolean).join(" · ")} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
