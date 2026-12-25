import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import Header from "@/components/Header";
import ChannelDiagnostic from "@/components/ChannelDiagnostic";
import PlaylistsManager from "@/components/PlaylistsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Playlists — SNOT" };

export default async function PlaylistsPage() {
  const admin = await getAdminUser();
  if (!admin) redirect("/login");
  return (
    <>
      <Header user={admin} />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Playlists</h1>
        <PlaylistsManager />
        <div className="mt-6"><ChannelDiagnostic /></div>
      </main>
    </>
  );
}
