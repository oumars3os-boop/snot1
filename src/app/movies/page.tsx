import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getMovies } from "@/lib/catalog";
import Header from "@/components/Header";
import PosterCard from "@/components/PosterCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Films — SNOT" };

export default async function MoviesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const movies = await getMovies();
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Films</h1>
        {movies.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">Aucun film dans le catalogue.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {movies.map((m) => (
              <PosterCard key={m.id} href={`/watch/${encodeURIComponent(m.id)}`} title={m.title} logo={m.logo} meta={[m.group, m.year].filter(Boolean).join(" · ")} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
