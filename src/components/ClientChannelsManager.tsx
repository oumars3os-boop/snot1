"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";

interface ChannelRow { id: string; name: string; logo: string | null; group: string | null; url: string; allowed: boolean; }

// Sélection des chaînes autorisées pour un client (cases à cocher, recherche, filtre par groupe).
export default function ClientChannelsManager({ clientId, clientPhone }: { clientId: number; clientPhone: string }) {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [shown, setShown] = useState(200);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/clients/${clientId}/channels`);
      if (res.ok) {
        const data = await res.json();
        setChannels(data.channels);
        setSelected(new Set(data.channels.filter((c: ChannelRow) => c.allowed).map((c: ChannelRow) => c.url)));
      }
    })();
  }, [clientId]);

  const groups = useMemo(
    () => [...new Set(channels.map((c) => c.group).filter((g): g is string => Boolean(g)))].sort(),
    [channels]
  );
  const visible = channels.filter((c) =>
    (!group || c.group === group) &&
    (!search || c.name.toLowerCase().includes(search.toLowerCase()))
  );

  useEffect(() => { setShown(200); }, [search, group]);

  function toggle(url: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url); else next.add(url);
      return next;
    });
  }
  function toggleAll(v: boolean) {
    setSelected(v ? new Set(visible.map((c) => c.url)) : new Set());
  }
  async function save() {
    setBusy(true); setSaved(null);
    const res = await fetch(`/api/clients/${clientId}/channels`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: [...selected] }),
    });
    setBusy(false);
    if (res.ok) setSaved("Sélection enregistrée.");
    else setSaved("Erreur lors de l'enregistrement.");
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Chaînes de {formatPhone(clientPhone)}</h1>
          <p className="text-sm text-zinc-400">{selected.size} chaîne(s) sélectionnée(s) — le client ne verra que celles-ci.</p>
        </div>
        <Link href="/clients" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">← Clients</Link>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={input} placeholder="Rechercher une chaîne…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={input} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Tous les groupes</option>
          {groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <div className="flex gap-2">
          <button onClick={() => toggleAll(true)} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">Tout cocher</button>
          <button onClick={() => toggleAll(false)} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">Tout décocher</button>
        </div>
      </div>
      <div className="max-h-[50vh] space-y-1 overflow-y-auto rounded-xl border border-zinc-800 p-2">
        {visible.slice(0, shown).map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-zinc-900">
            <input type="checkbox" checked={selected.has(c.url)} onChange={() => toggle(c.url)} className="h-4 w-4 accent-brand-500" />
            <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
            {c.group && <span className="truncate text-xs text-zinc-500">{c.group}</span>}
          </label>
        ))}
        {visible.length === 0 && <p className="p-3 text-sm text-zinc-500">Aucune chaîne.</p>}
        {visible.length > shown && (
          <button onClick={() => setShown((n) => n + 300)} className="w-full rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">
            Afficher plus ({visible.length - shown} restantes)
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy} onClick={save} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50">
          {busy ? "…" : "Enregistrer"}
        </button>
        {saved && <span className="text-sm text-zinc-400">{saved}</span>}
      </div>
    </div>
  );
}
