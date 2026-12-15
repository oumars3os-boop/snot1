"use client";

import { useEffect, useRef } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { VlcPlayer } from "@/lib/vlcNative";

export interface VlcChannel {
  id: string;
  name: string;
  group?: string;
  logo?: string;
}

/** Vrai uniquement dans l'application Android (Capacitor) qui embarque le plugin libVLC. */
export function canUseNativeVlc(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("VlcPlayer");
  } catch {
    return false;
  }
}

function absoluteUrl(url: string): string {
  try {
    return new URL(url, window.location.origin).toString();
  } catch {
    return url;
  }
}

/**
 * Lecture dans le lecteur VLC INTÉGRÉ à l'application (libVLC, affiché par-dessus le WebView).
 * Aucune application externe n'est ouverte.
 */
export default function NativeVlcPlayer({
  url,
  channels,
  currentChannelId,
  onClosed,
  onChannelSelected,
  onUnavailable,
}: {
  url: string;
  channels: VlcChannel[];
  currentChannelId: string;
  onClosed: () => void;
  onChannelSelected: (id: string) => void;
  onUnavailable: () => void;
}) {
  const sessionRef = useRef(`vlc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const startedRef = useRef(false);
  const disposedRef = useRef(false);
  const channelsRef = useRef<VlcChannel[]>(channels);
  const currentRef = useRef(currentChannelId);
  const callbacksRef = useRef({ onClosed, onChannelSelected, onUnavailable });

  channelsRef.current = channels;
  currentRef.current = currentChannelId;
  callbacksRef.current = { onClosed, onChannelSelected, onUnavailable };

  async function pushChannels() {
    if (!startedRef.current || disposedRef.current) return;
    const list = channelsRef.current;
    if (list.length) await VlcPlayer.setChannels({ channels: JSON.stringify(list) });
    if (currentRef.current) await VlcPlayer.setCurrentChannel({ channelId: currentRef.current });
  }

  // Écouteurs natifs + arrêt propre au démontage (sans déclencher « closed »).
  useEffect(() => {
    disposedRef.current = false;
    const handles: PluginListenerHandle[] = [];
    let cancelled = false;
    const sessionId = sessionRef.current;

    (async () => {
      try {
        const registered = [
          await VlcPlayer.addListener("closed", () => {
            if (!disposedRef.current) callbacksRef.current.onClosed();
          }),
          await VlcPlayer.addListener("channelSelected", (event) => {
            if (!disposedRef.current && event?.id) callbacksRef.current.onChannelSelected(event.id);
          }),
        ];
        if (cancelled) registered.forEach((h) => void h.remove());
        else handles.push(...registered);
      } catch {}
    })();

    return () => {
      cancelled = true;
      disposedRef.current = true;
      startedRef.current = false;
      handles.forEach((h) => void h.remove());
      VlcPlayer.stop({ sessionId }).catch(() => {});
    };
  }, []);

  // Lecture : (re)lance VLC à chaque changement d'URL (zapping). Le plateau natif est conservé.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await VlcPlayer.play({ url: absoluteUrl(url), sessionId: sessionRef.current });
        if (disposedRef.current) {
          VlcPlayer.stop({ sessionId: sessionRef.current }).catch(() => {});
          return;
        }
        if (!alive) return;
        startedRef.current = true;
        // Le plugin vide la liste à chaque nouveau démarrage : on la renvoie après play().
        await pushChannels();
      } catch {
        if (alive && !disposedRef.current) callbacksRef.current.onUnavailable();
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Liste des chaînes chargée après coup / chaîne courante modifiée.
  useEffect(() => {
    pushChannels().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channels, currentChannelId]);

  return (
    <div className="flex h-full w-full items-center justify-center bg-black">
      <p className="animate-pulse text-sm font-semibold text-zinc-400">Lecteur VLC intégré…</p>
    </div>
  );
}
