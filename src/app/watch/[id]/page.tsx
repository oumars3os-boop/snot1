import { redirect, notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canClientWatchChannel, getChannelsForUser, resolveWatchUrl } from "@/lib/catalog";
import Header from "@/components/Header";
import WatchClient from "@/components/WatchClient";

export const dynamic = "force-dynamic";

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const watchId = decodeURIComponent(id);
  // Garde-fou serveur : un client ne peut ouvrir que ses chaînes autorisées (404 sinon)
  if (!(await canClientWatchChannel(user, watchId))) notFound();
  const resolved = await resolveWatchUrl(watchId);
  if (!resolved) notFound();
  const visible = await getChannelsForUser(user);
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <WatchClient
          url={resolved.url}
          title={resolved.title}
          kind={resolved.kind}
          navIds={visible.map((c) => c.id)}
          currentId={resolved.kind === "live" ? watchId : null}
        />
      </main>
    </>
  );
}
