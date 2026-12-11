"use client";

import { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { normalizeChannelList } from "@/lib/channel-response";

type Channel = ReturnType<typeof normalizeChannelList>[number];

interface ChannelGroup {
  id: number;
  name: string;
  channels: string[];
  createdBy: number;
  createdAt: string;
}

export default function ProgramsManager() {
  const [groups, setGroups] = useState<ChannelGroup[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalogueState, setCatalogueState] = useState<"loading" | "error" | "empty" | "success">("loading");
  const [catalogueRetry, setCatalogueRetry] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [androidNative, setAndroidNative] = useState(false);
  const [openingNative, setOpeningNative] = useState(false);

  useEffect(() => {
    setAndroidNative(Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android");
  }, []);

  async function load() {
    setCatalogueState("loading");
    setError(null);
    try {
      const [groupsRes, channelsRes] = await Promise.all([
        fetch("/api/groups", { cache: "no-store", credentials: "same-origin" }),
        fetch("/api/groups/channels", { cache: "no-store", credentials: "same-origin" }),
      ]);
      if (!groupsRes.ok || !channelsRes.ok) {
        throw new Error("Impossible de charger les programmes et le catalogue.");
      }
      const [groupsData, channelsData] = await Promise.all([groupsRes.json(), channelsRes.json()]);
      if (!Array.isArray(groupsData?.groups)) throw new Error("Format de réponse des programmes invalide.");
      const nextChannels = normalizeChannelList(channelsData);
      setGroups(groupsData.groups);
      setChannels(nextChannels);
      setCatalogueState(nextChannels.length === 0 ? "empty" : "success");
    } catch (cause) {
      setCatalogueState("error");
      setError(cause instanceof Error ? cause.message : "Erreur de chargement.");
      throw cause;
    }
  }

  useEffect(() => {
    let cancelled = false;
    void load().catch((cause: unknown) => {
      if (!cancelled) {
        setCatalogueState("error");
        setError(cause instanceof Error ? cause.message : "Erreur de chargement.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [catalogueRetry]);

  const filteredChannels = useMemo(() => {
    const query = search.trim().toLowerCase();
    return channels.filter((channel) =>
      !query || `${channel.name} ${channel.group ?? ""}`.toLowerCase().includes(query)
    );
  }, [channels, search]);
  const pageSize = 150;
  const totalPages = Math.max(1, Math.ceil(filteredChannels.length / pageSize));
  const pageChannels = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredChannels.slice(start, start + pageSize);
  }, [filteredChannels, currentPage]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  function edit(group: ChannelGroup) {
    setEditingId(group.id);
    setName(group.name);
    setSelected([...new Set(group.channels)]);
    setSearch("");
    setError(null);
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setSelected([]);
    setSearch("");
  }

  function toggle(url: string) {
    setSelected((current) => current.includes(url)
      ? current.filter((value) => value !== url)
      : [...current, url]);
  }

  function togglePage() {
    const pageUrls = pageChannels.map((channel) => channel.url);
    const allSelected = pageUrls.length > 0 && pageUrls.every((url) => selected.includes(url));
    setSelected((current) => allSelected
      ? current.filter((url) => !pageUrls.includes(url))
      : [...new Set([...current, ...pageUrls])]);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(editingId ? `/api/groups/${editingId}` : "/api/groups", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, channels: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Impossible d'enregistrer le programme.");
      resetForm();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible d'enregistrer le programme.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(group: ChannelGroup) {
    if (!confirm(`Supprimer le programme « ${group.name} » ?`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/groups/${group.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Impossible de supprimer le programme.");
      if (editingId === group.id) resetForm();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de supprimer le programme.");
    }
  }

  async function openNativePrograms() {
    setOpeningNative(true);
    setError(null);
    try {
      const { AdminPrograms } = await import("@/lib/adminNative");
      const result = await AdminPrograms.open();
      if (result.changed) await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible d’ouvrir l’interface Android.");
    } finally {
      setOpeningNative(false);
    }
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";

  return (
    <>
      {androidNative && (
        <div className="mb-5">
          <button
            type="button"
            onClick={() => void openNativePrograms()}
            disabled={openingNative}
            className="rounded-lg border border-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {openingNative ? "Ouverture…" : "Ouvrir l’interface Android"}
          </button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
        <form onSubmit={save} className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-lg font-bold">{editingId ? "Modifier un programme" : "Créer un programme"}</h2>
          <input
            required
            maxLength={100}
            className={input}
            placeholder="Nom du programme / pack"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="text-sm text-zinc-400">{selected.length} chaîne(s) sélectionnée(s)</p>
          <input
            className={input}
            placeholder="Rechercher une chaîne ou un groupe"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="max-h-[55vh] space-y-1 overflow-y-auto rounded-xl border border-zinc-800 p-2">
            {catalogueState === "loading" && channels.length === 0 && <p className="p-3 text-sm text-zinc-500">Chargement du catalogue…</p>}
            {catalogueState === "error" && channels.length === 0 && (
              <div className="p-3 text-sm text-red-400">
                <p>{error ?? "Impossible de charger le catalogue."}</p>
                <button type="button" onClick={() => setCatalogueRetry((value) => value + 1)} className="mt-2 underline">Réessayer</button>
              </div>
            )}
            {catalogueState === "empty" && <p className="p-3 text-sm text-zinc-500">Aucune chaîne disponible. Vérifiez que vos playlists sont actives et synchronisées.</p>}
            {catalogueState === "error" && channels.length > 0 && <p role="alert" className="p-2 text-sm text-red-400">{error}</p>}
            {channels.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-zinc-400">
                <span>{filteredChannels.length} chaîne(s) trouvée(s) · {selected.length} sélectionnée(s)</span>
                <button type="button" onClick={togglePage} className="shrink-0 underline">
                  {pageChannels.length > 0 && pageChannels.every((channel) => selected.includes(channel.url)) ? "Retirer cette page" : "Sélectionner cette page"}
                </button>
              </div>
            )}
            {pageChannels.map((channel) => (
              <label key={channel.url} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-zinc-800">
                <input
                  type="checkbox"
                  checked={selected.includes(channel.url)}
                  onChange={() => toggle(channel.url)}
                  className="h-4 w-4 accent-brand-500"
                />
                <span className="min-w-0 flex-1 truncate text-zinc-100">{channel.name}</span>
                {channel.group && <span className="max-w-40 truncate text-xs text-zinc-500">{channel.group}</span>}
              </label>
            ))}
            {channels.length > 0 && filteredChannels.length === 0 && <p className="p-3 text-sm text-zinc-500">Aucune chaîne trouvée.</p>}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-zinc-800 px-2 pt-2 text-xs text-zinc-400">
                <button type="button" disabled={currentPage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} className="disabled:opacity-40">← Précédent</button>
                <span>Page {currentPage} / {totalPages}</span>
                <button type="button" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} className="disabled:opacity-40">Suivant →</button>
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy || !name.trim()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? "Enregistrement…" : editingId ? "Enregistrer les modifications" : "Créer le programme"}
            </button>
            {editingId !== null && <button type="button" onClick={resetForm} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300">Annuler</button>}
          </div>
        </form>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">Programmes enregistrés ({groups.length})</h2>
          {groups.map((group) => (
            <article key={group.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">{group.name}</h3>
                  <p className="mt-1 text-xs text-zinc-400">{group.channels.length} chaîne(s)</p>
                  <p className="mt-1 text-[10px] text-zinc-500">Créé le {new Date(group.createdAt).toLocaleDateString("fr-FR")}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button onClick={() => edit(group)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Modifier</button>
                  <button onClick={() => void remove(group)} className="rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950">Supprimer</button>
                </div>
              </div>
            </article>
          ))}
          {groups.length === 0 && <p className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-sm text-zinc-500">Aucun programme pour le moment.</p>}
        </section>
      </div>
    </>
  );
}
