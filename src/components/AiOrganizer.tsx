"use client";

import { useState } from "react";
import { SERVERS, SINGLE_ADDRESS } from "@/lib/servers";

interface Folder { name: string; urls: string[]; examples: string[] }

const IDEAS = ["Classe tout par thème : sport, cinéma, infos, enfants, musique", "Les chaînes françaises et africaines", "Uniquement le sport en français"];

export default function AiOrganizer() {
  const [instruction, setInstruction] = useState("");
  const [address, setAddress] = useState("");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function ask() {
    setBusy(true); setMessage(null); setFolders([]);
    try {
      const res = await fetch("/api/admin/ai-organize", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction, address: address || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
      setFolders(data.folders);
      if (!data.folders.length) setMessage("Aucune chaîne ne correspond. Reformulez la demande.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Erreur de l'assistant.");
    }
    setBusy(false);
  }

  async function save(folder: Folder) {
    setBusy(true); setMessage(null);
    const res = await fetch("/api/groups", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: folder.name, channels: folder.urls }),
    }).catch(() => null);
    if (res?.ok) {
      setFolders((list) => list.filter((f) => f !== folder));
      setMessage(`« ${folder.name} » enregistré. Actualisez la page pour le voir dans la liste.`);
    } else setMessage("Enregistrement impossible.");
    setBusy(false);
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <section className="space-y-3 rounded-xl border border-brand-500/40 bg-zinc-900 p-4">
      <h2 className="text-base font-bold text-brand-400">🤖 Assistant IA : trier et organiser les chaînes</h2>
      <div className="flex flex-wrap gap-2">
        {IDEAS.map((idea) => (
          <button key={idea} type="button" onClick={() => setInstruction(idea)} className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-800">{idea}</button>
        ))}
      </div>
      <textarea className={input} rows={2} maxLength={500} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Exemple : fais un pack famille sans chaînes pour adultes" />
      {!SINGLE_ADDRESS && (
      <select aria-label="Adresse" className={input} value={address} onChange={(e) => setAddress(e.target.value)}>
        <option value="">Toutes les playlists</option>
        {SERVERS.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
      </select>
      )}
      <button type="button" disabled={busy || !instruction.trim()} onClick={ask} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Analyse en cours…" : "Proposer des dossiers"}
      </button>
      {message && <p role="status" className="text-sm text-zinc-300">{message}</p>}
      {folders.map((folder) => (
        <div key={folder.name} className="flex items-center gap-3 rounded-lg border border-zinc-800 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{folder.name} ({folder.urls.length})</p>
            <p className="truncate text-xs text-zinc-500">{folder.examples.join(", ")}</p>
          </div>
          <button type="button" disabled={busy} onClick={() => save(folder)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs">Enregistrer</button>
        </div>
      ))}
    </section>
  );
}
