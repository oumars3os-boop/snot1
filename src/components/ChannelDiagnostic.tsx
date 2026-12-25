"use client";

import { useState } from "react";
import type { Diagnosis } from "@/lib/diagnose";

interface Found { id: string; name: string }
interface Refusal { at: string; reason: string; channel: string; client: string }

export default function ChannelDiagnostic() {
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [result, setResult] = useState<(Diagnosis & { name: string }) | null>(null);
  const [refusals, setRefusals] = useState<Refusal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function get(path: string) {
    setBusy(true); setMessage(null);
    try {
      const res = await fetch(path, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
      return data;
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Erreur du diagnostic.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function find() {
    setResult(null);
    const data = await get(`/api/channels?limit=10&q=${encodeURIComponent(search.trim())}`);
    if (!data) return;
    setFound(data.channels);
    if (!data.channels.length) setMessage("Aucune chaîne trouvée.");
  }
  async function test(channel: Found) {
    setResult(null);
    const data = await get(`/api/admin/diagnose?id=${encodeURIComponent(channel.id)}`);
    if (data) setResult({ ...data, name: channel.name });
  }
  async function history() {
    const data = await get("/api/admin/diagnose");
    if (data) setRefusals(data.failures);
  }

  const button = "rounded-lg border border-zinc-700 px-3 py-1.5 text-xs disabled:opacity-50";
  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="text-base font-bold">🩺 Pourquoi une chaîne ne joue pas ?</h2>
      <p className="text-xs text-zinc-500">Le test ouvre une connexion chez le fournisseur : à lancer de préférence quand la chaîne n’est pas regardée.</p>
      <form onSubmit={(e) => { e.preventDefault(); void find(); }} className="flex gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom de la chaîne" className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
        <button disabled={busy || !search.trim()} className={button}>Chercher</button>
        <button type="button" disabled={busy} onClick={history} className={button}>Derniers refus</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {found.map((c) => <button key={c.id} disabled={busy} onClick={() => test(c)} className={button}>Tester : {c.name}</button>)}
      </div>
      {busy && <p className="text-sm text-zinc-400">Analyse en cours…</p>}
      {message && <p role="status" className="text-sm text-red-400">{message}</p>}
      {result && (
        <div className={`space-y-1 rounded-lg border p-3 text-sm ${result.ok ? "border-emerald-700" : "border-red-700"}`}>
          <p className="font-semibold">{result.ok ? "✅" : "❌"} {result.name} : {result.cause}</p>
          <p className="text-zinc-300">{result.solution}</p>
          {result.account && <p className="text-xs text-zinc-500">Abonnement : {result.account.status} · connexions {result.account.active}/{result.account.max}{result.account.expires ? ` · expire le ${result.account.expires}` : ""}</p>}
        </div>
      )}
      {refusals && (
        <ul className="space-y-1 text-xs text-zinc-300">
          {!refusals.length && <li>Aucun refus depuis le démarrage du serveur.</li>}
          {refusals.map((r, i) => <li key={i}>{new Date(r.at).toLocaleString("fr-FR")} · {r.channel} · {r.client} · {r.reason}</li>)}
        </ul>
      )}
    </section>
  );
}
