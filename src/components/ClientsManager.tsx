"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";

interface Client { id: number; phone: string; createdAt: string; channelCount: number; }

export default function ClientsManager() {
  const [items, setItems] = useState<Client[]>([]);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/clients");
    if (res.ok) setItems((await res.json()).clients);
  }
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await fetch("/api/clients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, password }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Erreur"); return; }
    setPhone(""); setPassword("");
    await load();
  }
  async function remove(id: number) {
    if (!confirm("Supprimer ce client et sa sélection de chaînes ?")) return;
    await fetch(`/api/clients/${id}`, { method: "DELETE" });
    await load();
  }
  async function reset(id: number) {
    const pwd = prompt("Nouveau mot de passe (6 caractères min) :");
    if (!pwd) return;
    const res = await fetch(`/api/clients/${id}/reset`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pwd }) });
    if (!res.ok) alert((await res.json().catch(() => ({}))).error ?? "Erreur");
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <div className="space-y-6">
      <form onSubmit={add} className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:flex-row">
        <input className={input} placeholder="+225 07 12 34 56 78" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <input className={input} type="password" placeholder="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50">
          {busy ? "…" : "Créer le client"}
        </button>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="space-y-2">
        {items.map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{formatPhone(c.phone)}</p>
              <p className="text-xs text-zinc-500">créé le {new Date(c.createdAt).toLocaleDateString("fr-FR")}</p>
            </div>
            <Link
              href={`/clients/${c.id}`}
              className={`rounded-lg border px-3 py-1.5 text-xs hover:bg-zinc-800 ${c.channelCount === 0 ? "border-amber-700 text-amber-400" : "border-zinc-700 text-zinc-300"}`}
            >
              Chaînes ({c.channelCount})
            </Link>
            <button onClick={() => reset(c.id)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Mot de passe</button>
            <button onClick={() => remove(c.id)} className="rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-400 hover:bg-red-950">Supprimer</button>
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-zinc-500">Aucun client pour le moment.</p>}
      </div>
    </div>
  );
}
