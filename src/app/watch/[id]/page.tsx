import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { resolveWatch } from "@/lib/catalog";
import Header from "@/components/Header";
import { needsRelay, signTarget, toPlaybackUrl } from "@/lib/stream";
import WatchClient from "@/components/WatchClient";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  // On garde la chaîne demandée : après reconnexion, on revient dessus au lieu de repasser par la liste.
  if (!user) redirect(`/login?next=${encodeURIComponent(`/watch/${id}`)}`);
  let watchId = id;
  try { watchId = decodeURIComponent(id); } catch {}

  const resolved = await resolveWatch(watchId, user);
  if (!resolved) {
    return (
      <>
        <Header user={user} />
        <main className="mx-auto max-w-4xl px-4 py-20 text-center space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 max-w-md mx-auto space-y-4 shadow-2xl">
            <h1 className="text-xl font-bold text-red-400">⚠️ Chaîne non disponible</h1>
            <p className="text-sm text-zinc-400">Cette chaîne n'est plus accessible ou n'est pas assignée à votre compte.</p>
            <Link href="/" className="inline-block rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white hover:bg-brand-500">
              ← Retour à l'accueil
            </Link>
          </div>
        </main>
      </>
    );
  }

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
