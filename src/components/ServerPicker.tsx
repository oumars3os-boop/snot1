"use client";

import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { SERVERS } from "@/lib/servers";
import { safeStorage } from "@/lib/safeStorage";

const ServerSwitch = registerPlugin<{ choose(options: { url: string }): Promise<void> }>("ServerSwitch");
export const MANUAL_KEY = "snot_server_manual";

// Choix de l'adresse avant la connexion. "Automatique" = l'adresse prévue pour le compte.
export default function ServerPicker() {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [inTvApp, setInTvApp] = useState(false);
  useEffect(() => setInTvApp(navigator.userAgent.includes("SNOTV-TVCI")), []);

  useEffect(() => {
    const here = window.location.origin;
    if (new URLSearchParams(window.location.search).get("adresse") === "choisie") safeStorage.setItem(MANUAL_KEY, here);
    if (safeStorage.getItem(MANUAL_KEY) === here) setValue(SERVERS.find((s) => new URL(s.url).origin === here)?.url ?? "");
  }, []);

  async function choose(url: string) {
    setValue(url);
    setError(null);
    const here = window.location.origin;
    const same = url && new URL(url).origin === here;
    if (!url) safeStorage.removeItem(MANUAL_KEY);
    else if (same) safeStorage.setItem(MANUAL_KEY, here);
    if (Capacitor.isNativePlatform()) {
      try {
        await ServerSwitch.choose({ url });
      } catch {
        setError("Mettez l'application à jour pour choisir l'adresse.");
      }
    } else if (url && !same) {
      window.location.assign(`${url}/login?adresse=choisie`);
    }
  }

  if (inTvApp || SERVERS.length < 2) return null; // l’application TVCI a son propre choix

  return (
    <label className="mb-3 block space-y-1 text-xs text-zinc-400">
      <span>Adresse du serveur</span>
      <select value={value} onChange={(e) => void choose(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-brand-500">
        <option value="">Automatique (selon le compte)</option>
        {SERVERS.map((s) => (
          <option key={s.url} value={s.url}>{s.label}</option>
        ))}
      </select>
      {error && <span role="alert" className="block text-red-400">{error}</span>}
    </label>
  );
}
