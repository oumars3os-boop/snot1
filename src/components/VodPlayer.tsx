"use client";

// Lecteur des films et séries (distinct du lecteur des chaînes) : pause, reculer, avancer,
// barre de progression et liste des épisodes, sans jamais quitter le plein écran.
import { useEffect, useRef, useState } from "react";
import { parseTvKeyEvent } from "@/lib/tvRemote";

interface Episode { id: string; label: string }

const clock = (t: number) => {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
const store = {
  get(id: string) { try { return Number(localStorage.getItem(`pos:${id}`)) || 0; } catch { return 0; } },
  set(id: string, t: number) { try { localStorage.setItem(`pos:${id}`, String(Math.floor(t))); } catch {} },
};

export default function VodPlayer({ id: firstId, url: firstUrl, title: firstTitle, onBack, onNative }: {
  id: string; url: string; title: string; onBack: () => void; onNative?: (url: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const [item, setItem] = useState({ id: firstId, url: firstUrl, title: firstTitle });
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [visible, setVisible] = useState(true);
  const [paused, setPaused] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const isSeries = firstId.startsWith("ep::");
  const index = episodes.findIndex((e) => e.id === item.id);
  const next = index >= 0 ? episodes[index + 1] : undefined;
  const prev = index > 0 ? episodes[index - 1] : undefined;

  function show() {
    setVisible(true);
    if (hideRef.current) clearTimeout(hideRef.current);
    hideRef.current = setTimeout(() => setVisible(false), 4000);
  }

  function toggle() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
    show();
  }

  function seek(to: number) {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.min(Math.max(to, 0), Math.max(v.duration - 1, 0));
    setTime(v.currentTime);
    show();
  }
  const jump = (delta: number) => seek((videoRef.current?.currentTime ?? 0) + delta);

  async function play(id: string) {
    setOpen(false);
    if (id === item.id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/watch/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      window.history.replaceState(null, "", `/watch/${encodeURIComponent(id)}`);
      setItem({ id, url: data.url, title: data.title });
    } catch {
      setLoading(false);
      setError("Impossible d’ouvrir cet épisode.");
    }
  }

  function openList() {
    if (!episodes.length) return show();
    setSelected(Math.max(index, 0));
    setOpen(true);
  }

  useEffect(() => {
    show();
    if (isSeries) {
      fetch(`/api/watch/${encodeURIComponent(firstId)}?list=1`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d?.episodes && setEpisodes(d.episodes))
        .catch(() => {});
    }
    return () => { if (hideRef.current) clearTimeout(hideRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: { destroy(): void } | null = null;
    let cancelled = false;
    setError(null);
    setLoading(true);
    setTime(0);
    setDuration(0);

    // Reprise là où on s'était arrêté.
    const resume = () => {
      const at = store.get(item.id);
      if (at > 10 && at < video.duration - 30) video.currentTime = at;
    };
    video.addEventListener("loadedmetadata", resume, { once: true });
    const start = () => video.play().catch(() => { setPaused(true); setLoading(false); });

    (async () => {
      if (item.url.toLowerCase().includes(".m3u8")) {
        const { default: Hls } = await import("hls.js");
        if (cancelled) return;
        if (Hls.isSupported()) {
          const player = new Hls({ maxBufferLength: 60, maxMaxBufferLength: 120 });
          hls = player;
          player.on(Hls.Events.ERROR, (_e, data) => { if (data.fatal) setError("Cette vidéo ne peut pas être lue."); });
          player.loadSource(item.url);
          player.attachMedia(video);
          return void start();
        }
      }
      video.src = item.url;
      void start();
    })();

    return () => {
      cancelled = true;
      if (video.currentTime > 0) store.set(item.id, video.currentTime);
      video.removeEventListener("loadedmetadata", resume);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [item, retry]);

  // Retour de l'application Android : ferme d'abord la liste des épisodes.
  useEffect(() => {
    if (!open) return;
    const w = window as typeof window & { __closeModal?: () => void };
    w.__closeModal = () => setOpen(false);
    return () => { delete w.__closeModal; };
  }, [open]);

  useEffect(() => {
    if (open) selectedRef.current?.scrollIntoView({ block: "center" });
  }, [open, selected]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = e.key === "MediaFastForward" || e.keyCode === 228 ? "FF"
        : e.key === "MediaRewind" || e.keyCode === 227 ? "RW"
        : e.key === " " ? "PLAY_PAUSE" : parseTvKeyEvent(e);
      if (action === "UNKNOWN" || action.startsWith("NUM_") || action.startsWith("VOL_") || action === "MUTE") return;
      e.preventDefault();
      if (action === "BACK") return open ? setOpen(false) : onBack();
      if (action === "PLAY_PAUSE") return toggle();
      if (open) {
        if (action === "UP") setSelected((i) => Math.max(i - 1, 0));
        else if (action === "DOWN") setSelected((i) => Math.min(i + 1, episodes.length - 1));
        else if (action === "OK" && episodes[selected]) void play(episodes[selected].id);
        else if (action === "LEFT" || action === "RIGHT") setOpen(false);
        return;
      }
      if (action === "OK") toggle();
      else if (action === "LEFT" || action === "RW") jump(e.repeat ? -30 : -10);
      else if (action === "RIGHT" || action === "FF") jump(e.repeat ? 30 : 10);
      else if (action === "CH_UP" && next) void play(next.id);
      else if (action === "CH_DOWN" && prev) void play(prev.id);
      else if (action === "UP" || action === "DOWN") openList();
      else show();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const controls = visible || paused || open;
  const button = "min-h-12 min-w-14 rounded-xl border border-zinc-700 bg-zinc-900/90 px-4 text-sm font-bold text-white disabled:opacity-40";

  return (
    <div ref={rootRef} className="relative h-full w-full bg-black" onPointerMove={show}>
      <video
        ref={videoRef}
        playsInline
        className="h-full w-full object-contain"
        onClick={() => (visible ? toggle() : show())}
        onPlay={() => { setPaused(false); show(); }}
        onPause={() => setPaused(true)}
        onWaiting={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setTime(t);
          if (Math.floor(t) % 5 === 0 && t > 0) store.set(item.id, t);
        }}
        onEnded={() => { store.set(item.id, 0); if (next) void play(next.id); else onBack(); }}
        onError={() => { if (videoRef.current?.getAttribute("src")) { setLoading(false); setError("Ce format n’est pas lu par ce lecteur ou le lien est en erreur."); } }}
      />

      {loading && !error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
        </div>
      )}

      {controls && !error && (
        <>
          <div className="absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/90 to-transparent p-4">
            <button tabIndex={-1} onClick={onBack} className={button}>← Retour</button>
            <p className="truncate text-base font-bold text-white">{item.title}</p>
          </div>
          <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/95 to-transparent p-4">
            <div className="flex items-center gap-3 text-xs font-bold text-white">
              <span>{clock(time)}</span>
              <input
                type="range" min={0} max={duration || 0} value={time} tabIndex={-1} aria-label="Position"
                onChange={(e) => seek(Number(e.target.value))}
                className="h-8 flex-1 accent-brand-500"
              />
              <span>{clock(duration)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isSeries && <button tabIndex={-1} disabled={!prev} onClick={() => prev && play(prev.id)} className={button}>⏮</button>}
              <button tabIndex={-1} onClick={() => jump(-10)} className={button}>⏪ 10 s</button>
              <button tabIndex={-1} onClick={toggle} className={button}>{paused ? "▶ Lecture" : "⏸ Pause"}</button>
              <button tabIndex={-1} onClick={() => jump(10)} className={button}>10 s ⏩</button>
              {isSeries && <button tabIndex={-1} disabled={!next} onClick={() => next && play(next.id)} className={button}>⏭</button>}
              {isSeries && <button tabIndex={-1} onClick={openList} className={button}>Épisodes</button>}
              {onNative ? (
                <button tabIndex={-1} onClick={() => onNative(item.url)} className={button}>VLC</button>
              ) : (
                <button tabIndex={-1} className={button} onClick={() => {
                  if (document.fullscreenElement) void document.exitFullscreen();
                  else void rootRef.current?.requestFullscreen?.().catch(() => {});
                }}>⛶</button>
              )}
            </div>
          </div>
        </>
      )}

      {open && (
        <div className="absolute inset-y-0 right-0 z-10 flex w-[min(88vw,24rem)] flex-col gap-2 overflow-y-auto border-l border-zinc-700 bg-zinc-950/95 p-3">
          <button tabIndex={-1} onClick={() => setOpen(false)} className={button}>✕ Fermer</button>
          {episodes.map((ep, i) => (
            <button
              key={ep.id} tabIndex={-1} ref={i === selected ? selectedRef : null} onClick={() => play(ep.id)}
              className={`rounded-xl border p-3 text-left text-sm text-white ${i === selected ? "border-brand-300 bg-brand-600/50 ring-2 ring-brand-300" : "border-zinc-800 bg-zinc-900"}`}
            >
              {ep.id === item.id ? "▶ " : ""}{ep.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/95 p-6 text-center">
          <p className="text-base text-white">⚠️ {error}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={() => setRetry((n) => n + 1)} className={button}>Réessayer</button>
            {onNative && <button onClick={() => onNative(item.url)} className={button}>Ouvrir avec VLC</button>}
            <button onClick={onBack} className={button}>← Retour</button>
          </div>
        </div>
      )}
    </div>
  );
}
