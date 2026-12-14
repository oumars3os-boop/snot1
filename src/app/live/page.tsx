import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { pageChannels } from "@/lib/catalog";
import { readParams, type SP } from "@/lib/params";
import Header from "@/components/Header";
import ErrorBox from "@/components/ErrorBox";
import ClientChannelsView from "@/components/ClientChannelsView";

export const dynamic = "force-dynamic";
export const metadata = { title: "TV en direct — SNOT" };

export default async function LiveTvPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { q, group, page } = readParams(await searchParams);

  let data: Awaited<ReturnType<typeof pageChannels>> | null = null;
  let error: string | null = null;
  try {
    data = await pageChannels(user, { q, group, page });
  } catch (e: any) {
    error = e?.message ?? "Erreur inconnue";
  }

  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {error && <ErrorBox title="Impossible de charger le catalogue" message={error} />}
        {data && <ClientChannelsView items={data.items} />}
      </main>
    </>
  );
}
