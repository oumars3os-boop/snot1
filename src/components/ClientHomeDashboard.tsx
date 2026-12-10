"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function ClientHomeDashboard() {
  const router = useRouter();
  const [macAddr, setMacAddr] = useState("01:47:00:24:00:20");
  const [countdown, setCountdown] = useState<number | null>(3);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    try {
      let mac = localStorage.getItem("snot_tv_mac");
      if (!mac) {
        const hex = () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0").toUpperCase();
        mac = `01:47:${hex()}:${hex()}:${hex()}:${hex()}`;
        localStorage.setItem("snot_tv_mac", mac);
      }
      setMacAddr(mac);
    } catch {}
  }, []);

  // Compte à rebours automatique de 3 à 0 sur l'accueil pour lancer automatiquement la TV en direct
  useEffect(() => {
    try {
      const returned = sessionStorage.getItem("snot_returned_menu");
      if (returned) {
        setCountdown(null);
        return;
      }
    } catch {}

    setCountdown(3);
    let count = 3;
    timerRef.current = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setCountdown(null);
        router.push("/live");
      } else {
        setCountdown(count);
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [router]);

  function cancelTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(null);
    try {
      sessionStorage.setItem("snot_returned_menu", "true");
    } catch {}
  }

  function launchYouTube() {
    cancelTimer();
    try {
      window.location.href = "intent://#Intent;package=com.google.android.youtube;end";
    } catch {
      try {
        window.open("vnd.youtube://", "_blank");
      } catch {
        window.open("https://www.youtube.com", "_blank");
      }
    }
  }

  return (
    <div className="space-y-6 pb-4">
      {/* Barre de navigation supérieure style TV Launcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          <Link href="/" onClick={cancelTimer} className="flex items-center gap-2 rounded-xl bg-brand-600/20 border border-brand-500/40 px-4 py-2 text-sm font-bold text-white shadow-md focus:outline-none focus:ring-4 focus:ring-brand-500">
            🏠 Accueil
          </Link>
          <Link href="/live" onClick={cancelTimer} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500">
            ⭐ Favoris & Chaînes
          </Link>
          <Link href="/movies" onClick={cancelTimer} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500">
            🎬 Films
          </Link>
          <Link href="/series" onClick={cancelTimer} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500">
            🍿 Séries
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={async () => {
              cancelTimer();
              try {
                const res = await fetch("/api/client/vlc-token");
                if (res.ok) {
                  const data = await res.json();
                  window.open(data.playlistUrl, "_blank");
                }
              } catch {
                alert("Erreur lors du téléchargement de la playlist.");
              }
            }}
            className="flex items-center gap-2 rounded-xl bg-orange-600/20 border border-orange-500/50 px-4 py-2 text-xs font-bold text-orange-300 hover:bg-orange-600/30 transition"
          >
            📙 Télécharger ma playlist VLC (.m3u)
          </button>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 px-4 py-2 text-xs font-mono font-semibold text-zinc-400">
            MAC: {macAddr}
          </div>
          <Link href="/clients" onClick={cancelTimer} className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-brand-500" title="Paramètres">
            ⚙️
          </Link>
        </div>
      </div>

      {/* Message d'en-tête */}
      <div className="text-center py-2">
        <p className="text-sm sm:text-base font-medium text-zinc-400">
          {countdown !== null && countdown > 0
            ? `⏳ Lancement automatique de la TV en direct dans ${countdown}s...`
            : "Sélectionnez une option pour lancer automatiquement votre application ou votre vidéo"}
        </p>
      </div>

      {/* Grille des 4 cartes principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Carte 1 : LIVE TV (Violet) -> Lancement automatique après compte à rebours 3s -> 0 */}
        <Link
          href="/live"
          onClick={cancelTimer}
          className="group relative flex flex-col justify-between rounded-3xl bg-[#6332c5] p-6 text-white shadow-2xl transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-white min-h-[200px]"
        >
          <div className="space-y-2">
            <span className="inline-block rounded-lg bg-black/30 px-3 py-1 text-xs font-bold tracking-wider uppercase animate-pulse">
              {countdown !== null && countdown > 0 ? `⏳ LANCEMENT (${countdown}s)` : "LIVE TV"}
            </span>
            <div className="flex items-center gap-3 pt-2">
              <span className="text-3xl">📺</span>
              <h2 className="text-xl sm:text-2xl font-black tracking-wide">TV EN DIRECT</h2>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-purple-200 font-medium pt-4">
            {countdown !== null && countdown > 0 ? `Démarrage automatique dans ${countdown}s...` : "Chaînes en direct & Favoris décodeur"}
          </p>
        </Link>

        {/* Carte 2 : MOVIES */}
        <Link
          href="/movies"
          onClick={cancelTimer}
          className="group relative flex flex-col justify-between rounded-3xl bg-[#374151] p-6 text-white shadow-2xl transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-white min-h-[200px]"
        >
          <div className="space-y-2">
            <span className="inline-block rounded-lg bg-black/30 px-3 py-1 text-xs font-bold tracking-wider uppercase">
              MOVIES
            </span>
            <div className="flex items-center gap-3 pt-2">
              <span className="text-3xl">🎬</span>
              <h2 className="text-xl sm:text-2xl font-black tracking-wide">FILMS (VOD)</h2>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-zinc-300 font-medium pt-4">
            Catalogue complet de films à la demande
          </p>
        </Link>

        {/* Carte 3 : SERIES */}
        <Link
          href="/series"
          onClick={cancelTimer}
          className="group relative flex flex-col justify-between rounded-3xl bg-[#7c2d12] p-6 text-white shadow-2xl transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-white min-h-[200px]"
        >
          <div className="space-y-2">
            <span className="inline-block rounded-lg bg-black/30 px-3 py-1 text-xs font-bold tracking-wider uppercase">
              SERIES
            </span>
            <div className="flex items-center gap-3 pt-2">
              <span className="text-3xl">🍿</span>
              <h2 className="text-xl sm:text-2xl font-black tracking-wide">SÉRIES TV</h2>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-amber-200 font-medium pt-4">
            Saisons et épisodes de séries TV
          </p>
        </Link>

        {/* Carte 4 : YOUTUBE (Active l'application native) */}
        <button
          onClick={launchYouTube}
          className="group relative flex flex-col justify-between rounded-3xl bg-[#dc2626] p-6 text-left text-white shadow-2xl transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-4 focus:ring-white min-h-[200px] cursor-pointer"
        >
          <div className="space-y-2">
            <span className="inline-block rounded-lg bg-black/30 px-3 py-1 text-xs font-bold tracking-wider uppercase">
              YOUTUBE
            </span>
            <div className="flex items-center gap-3 pt-2">
              <span className="text-3xl">▶️</span>
              <h2 className="text-xl sm:text-2xl font-black tracking-wide">YOUTUBE</h2>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-red-100 font-medium pt-4">
            Lancer l'application YouTube de la TV
          </p>
        </button>
      </div>
    </div>
  );
}
