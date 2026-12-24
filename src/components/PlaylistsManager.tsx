"use client";
import { useEffect, useState } from "react";
import { SERVERS, SINGLE_ADDRESS } from "@/lib/servers";

interface Playlist {
  id: number; name: string; type: string; url: string | null; server: string | null;
  address: string | null; active: boolean; channelCount: number; movieCount: number; seriesCount: number;
}

export default function PlaylistsManager() {
  const [items, setItems] = useState<Playlist[]>([]);
  const [form, setForm] = useState({ address: "", type: "api", name: "", url: "", server: "", username: "", password: "", text: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/playlists");
    const data = await res.json().catch(() => ({}));
    if (res.ok) setItems(data.playlists);
    else setError(data.error ?? `Erreur ${res.status}`);
  }
  const summary = (st: any) =>
    st ? `${st.channels} chaînes · ${st.movies} films · ${st.series} séries importés.${st.warnings?.length ? " Attention : " + st.warnings.join(" · ") : ""}` : null;
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo("Synchronisation en cours… un gros catalogue peut prendre jusqu'à une minute.");
    let res: Response;
    try {
      res = await fetch("/api/playlists", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    } catch { setBusy(false); setInfo(null); setError("Connexion perdue pendant la synchronisation."); return; }
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setInfo(null); setError(data.error ?? `Erreur ${res.status}`); return; }
    setInfo(summary(data.stats));
    setForm({ address: form.address, type: "api", name: "", url: "", server: "", username: "", password: "", text: "" });
    await load();
  }
  async function refresh(id: number) {
    setBusy(true); setError(null); setInfo("Rafraîchissement en cours…");
    const res = await fetch(`/api/playlists/${id}/refresh`, { method: "POST" }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res || !res.ok) { setInfo(null); setError(data?.error ?? "Échec du rafraîchissement"); } else setInfo(summary(data.stats));
    setBusy(false);
    await load();
  }
  async function remove(id: number) {
    if (!confirm("Supprimer cette playlist ?")) return;
    await fetch(`/api/playlists/${id}`, { method: "DELETE" });
    await load();
  }

  async function assign(id: number, address: string) {
    setError(null);
    const res = await fetch(`/api/playlists/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: address || null }),
    }).catch(() => null);
    if (!res?.ok) setError("Impossible de changer l'adresse de la playlist.");
    await load();
  }

  async function runAiSort() {
    setBusy(true); setError(null); setInfo("🤖 L'IA cherche les chaînes africaines et le foot en français...");
    const res = await fetch("/api/admin/ai-sort", { method: "POST" }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res || !res.ok) {
      setInfo(null);
      setError(data?.error ?? "Échec du tri IA Mistral");
    } else {
      setInfo(`✨ En premier plan : ${data.africanCount} chaînes africaines et ${data.footCount} chaînes de foot en français.` + (data.aiUsed ? "" : ` Tri par règles seulement (${data.aiError}).`));
    }
    await load();
  }

  async function checkStreams() {
    setBusy(true); setError(null); setInfo("Test des chaînes en double… Gardez cette page ouverte.");
    let tested = 0, working = 0;
    for (;;) {
      const res = await fetch("/api/admin/check-streams", { method: "POST" }).catch(() => null);
      const data = await res?.json().catch(() => ({}));
      if (!res || !res.ok) { setInfo(null); setError(data?.error ?? "Test interrompu. Relancez : il reprendra."); break; }
      tested += data.checked; working += data.working;
      setInfo(`${tested} flux testés, ${working} fonctionnent, ${data.remaining} restants.`);
      if (!data.remaining || !data.checked) break;
    }
    setBusy(false);
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <div className="space-y-6">
      {/* Panneau de contrôle IA Mistral */}
      <div className="rounded-xl border border-brand-500/40 bg-zinc-900 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-brand-400">🤖 Intelligence Artificielle Mistral (Web & Natif)</h2>
            <p className="text-xs text-zinc-400">Met en premier plan les chaînes africaines, puis le foot en français.</p>
          </div>
          <button disabled={busy} onClick={runAiSort} className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-500 disabled:opacity-50 cursor-pointer">
            {busy ? "Analyse IA…" : "✨ Lancer le tri IA Mistral"}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <p className="text-xs text-zinc-400">Teste les versions d'une même chaîne et garde celle qui joue le mieux. Arrêtez la lecture sur vos appareils pendant le test.</p>
        <button type="button" disabled={busy} onClick={checkStreams} className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-bold disabled:opacity-50">Tester les chaînes</button>
      </div>

      <form onSubmit={add} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex gap-2">
          {(["api", "url", "text"] as const).map((t) => (
            <button type="button" key={t} onClick={() => setForm({ ...form, type: t })}
              className={`rounded-lg px-3 py-1.5 text-sm ${form.type === t ? "bg-brand-600 text-white" : "border border-zinc-700 text-zinc-400"}`}>
              {t === "api" ? "API Xtream" : t === "url" ? "URL M3U" : "Texte M3U"}
            </button>
          ))}
        </div>
        <input className={input} placeholder="Nom (optionnel)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {!SINGLE_ADDRESS && (
        <select className={input} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}>
          <option value="">Les deux adresses</option>
          {SERVERS.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
        </select>
        )}
        {form.type === "api" && (
          <>
            <input className={input} placeholder="Serveur (http://host:port)" value={form.server} onChange={(e) => setForm({ ...form, server: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className={input} placeholder="Identifiant" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              <input className={input} type="password" placeholder="Mot de passe" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          </>
        )}
        {form.type === "url" && <input className={input} placeholder="https://…/liste.m3u" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />}
        {form.type === "text" && <textarea className={input} rows={5} placeholder="#EXTINF:…" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />}
        {error && <p className="text-sm text-red-400">{error}</p>}
        {info && <p className="text-sm text-emerald-400 font-medium">{info}</p>}
        <button disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50">
          {busy ? "Synchronisation…" : "Ajouter et synchroniser"}
        </button>
      </form>

      <div className="space-y-2">
        {items.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="truncate text-xs text-zinc-500">
                {p.type} · {p.channelCount} chaînes · {p.movieCount} films · {p.seriesCount} séries
              </p>
            </div>
            {!SINGLE_ADDRESS && (
            <select aria-label="Adresse de la playlist" value={p.address ?? ""} onChange={(e) => assign(p.id, e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs">
              <option value="">Les deux</option>
              {SERVERS.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
            </select>
            )}
            <button disabled={busy} onClick={() => refresh(p.id)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Rafraîchir</button>
            <button onClick={() => remove(p.id)} className="rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-400 hover:bg-red-950">Supprimer</button>
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-zinc-500">Aucune playlist pour le moment.</p>}
      </div>
    </div>
  );
}
