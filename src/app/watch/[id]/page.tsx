import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { resolveWatch } from "@/lib/catalog";
import Header from "@/components/Header";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";
import WatchClient from "@/components/WatchClient";

export const dynamic = "force-dynamic";

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) notFound();
  const { id } = await params;
  const watchId = decodeURIComponent(id);

  const resolved = await resolveWatch(watchId, user); // 1 requête (plus d'appel au fournisseur pour les épisodes)
  if (!resolved) notFound();

  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const playback = toPlaybackUrl(resolved.url, resolved.kind);
  const playUrl = user.role === "client" || needsRelay(playback, proto === "https")
    ? signTarget(playback, { userId: user.id, sessionJti: user.jti })
    : playback;
  return (
    <>
      <Header user={user} />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <WatchClient
          url={playUrl}
          title={resolved.title}
          kind={resolved.kind}
          ext={resolved.ext}
          isClient={user.role === "client"}
          subscriptionExpiresAt={user.role === "client" ? user.expiresAt : null}
          channelCacheScope={`${user.role}:${user.id}`}
          prevId={resolved.prevId ?? null}
          nextId={resolved.nextId ?? null}
          backHref={resolved.backHref}
        />
      </main>
    </>
  );
}
