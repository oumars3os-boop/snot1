"use client";
import { useEffect, useState } from "react";

interface Session { jti: string; device: string | null; ip: string | null; createdAt: string; revoked: boolean; current: boolean; }

export default function SessionsManager() {
  const [items, setItems] = useState<Session[]>([]);
  async function load() {
    const res = await fetch("/api/sessions");
    if (res.ok) setItems((await res.json()).sessions);
  }
  useEffect(() => { load(); }, []);
  async function revoke(jti: string) {
    await fetch(`/api/sessions/${encodeURIComponent(jti)}`, { method: "DELETE" });
    await load();
  }
  async function revokeOthers() {
    await fetch("/api/sessions/revoke-others", { method: "POST" });
    await load();
  }
  return (
    <div className="space-y-2">
      <div className="mb-3">
        <button onClick={revokeOthers} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">
          Révoquer tous les autres appareils
        </button>
      </div>
      {items.map((s) => (
        <div key={s.jti} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {s.device ?? "Appareil"} {s.current && <span className="ml-1 rounded bg-brand-600/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-300">cet appareil</span>}
              {s.revoked && <span className="ml-1 rounded bg-zinc-700 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">révoqué</span>}
            </p>
            <p className="truncate text-xs text-zinc-500">{s.ip ?? ""} · {new Date(s.createdAt).toLocaleString("fr-FR")}</p>
          </div>
          {!s.current && !s.revoked && (
            <button onClick={() => revoke(s.jti)} className="rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-400 hover:bg-red-950">Révoquer</button>
          )}
        </div>
      ))}
      {items.length === 0 && <p className="text-sm text-zinc-500">Aucune session.</p>}
    </div>
  );
}
