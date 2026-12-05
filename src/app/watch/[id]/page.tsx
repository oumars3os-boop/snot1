import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { canClientWatchChannel, getChannelsForUser, resolveWatchUrl } from "@/lib/catalog";
import Header from "@/components/Header";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";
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
  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const playback = toPlaybackUrl(resolved.url, resolved.kind);
  const playUrl = needsRelay(playback, proto === "https") ? signTarget(playback) : playback;
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <WatchClient
          url={playUrl}
          title={resolved.title}
          kind={resolved.kind}
          navIds={visible.map((c) => c.id)}
          currentId={resolved.kind === "live" ? watchId : null}
        />
      </main>
    </>
  );
}
