"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";

interface SessionInfo { jti: string; device: string | null; ip: string | null; createdAt: string; }
interface Client { id: number; phone: string; name: string | null; email: string | null; role: string; expiresAt: string | null; vodEnabled: boolean; createdAt: string; channelCount: number; activeSessions: SessionInfo[]; }
interface ClientChannel { id: string; name: string; logo: string | null; group: string | null; url: string; }
interface ChannelGroup { id: number; name: string; channels: string[]; createdBy: number; createdAt: string; }

function LongPressDeleteButton({ onDelete }: { onDelete: () => void }) {
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);
  const animatingRef = useRef<boolean>(false);

  function startHold(e: React.MouseEvent | React.TouchEvent) {
    e.preventDefault();
    if (animatingRef.current) return;
    animatingRef.current = true;
    startTimeRef.current = Date.now();
    setProgress(0);

    const interval = 50;
    const duration = 3000;

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);

      if (elapsed >= duration) {
        stopHold();
        if (confirm("Confirmer la suppression définitive de ce client ?")) {
          onDelete();
        }
      }
    }, interval);
  }

  function stopHold() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    animatingRef.current = false;
    setProgress(0);
  }

  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    alert("Maintenez appuyé le bouton 3 secondes pour supprimer.");
  }

  return (
    <button
      onMouseDown={startHold}
      onMouseUp={stopHold}
      onMouseLeave={stopHold}
      onTouchStart={startHold}
      onTouchEnd={stopHold}
      onClick={handleClick}
      title="Maintenez 3 secondes pour supprimer"
      className="relative overflow-hidden rounded-lg border border-red-900 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-950 focus:outline-none focus:ring-2 focus:ring-red-500 transition"
    >
      <span className="relative z-10">Supprimer (3s)</span>
      {progress > 0 && (
        <span
          className="absolute inset-0 bg-red-600/50 transition-all duration-75"
          style={{ width: `${progress}%` }}
        />
      )}
    </button>
  );
}

export default function ClientsManager() {
  const [items, setItems] = useState<Client[]>([]);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [months, setMonths] = useState(1);
  const [isTest24h, setIsTest24h] = useState(false);
  const [groups, setGroups] = useState<ChannelGroup[]>([]);
  const [channels, setChannels] = useState<ClientChannel[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedChannelUrls, setSelectedChannelUrls] = useState<string[]>([]);
  const [channelSearch, setChannelSearch] = useState("");
  const [channelGroup, setChannelGroup] = useState("");
  const [channelPage, setChannelPage] = useState(1);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/clients");
    if (res.ok) setItems((await res.json()).clients);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    void Promise.all([fetch("/api/groups"), fetch("/api/groups/channels")])
      .then(async ([groupsRes, channelsRes]) => {
        if (!groupsRes.ok || !channelsRes.ok) throw new Error("Impossible de charger les packs et les chaînes.");
        const [groupsData, channelsData] = await Promise.all([groupsRes.json(), channelsRes.json()]);
        setGroups(groupsData.groups);
        setChannels(channelsData.channels);
      })
      .catch((cause: unknown) => setResourceError(cause instanceof Error ? cause.message : "Erreur de chargement des packs."));
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await fetch("/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, name, email, password, months, test24h: isTest24h, channelUrls: selectedChannelUrls }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Erreur"); return; }
    setPhone(""); setName(""); setEmail(""); setPassword(""); setIsTest24h(false);
    setSelectedGroupId(""); setSelectedChannelUrls([]); setChannelSearch("");
    await load();
  }

  function chooseGroup(groupId: string) {
    setSelectedGroupId(groupId);
    const group = groups.find((item) => String(item.id) === groupId);
    setSelectedChannelUrls(group ? [...group.channels] : []);
  }

  function toggleChannel(url: string) {
    setSelectedChannelUrls((current) => current.includes(url)
      ? current.filter((value) => value !== url)
      : [...current, url]);
  }
  const channelGroups = [...new Set(channels.map((channel) => channel.group).filter((value): value is string => Boolean(value)))].sort();
  const matchingChannels = channels.filter((channel) =>
    (!channelGroup || channel.group === channelGroup) &&
    (!channelSearch.trim() || `${channel.name} ${channel.group ?? ""}`.toLowerCase().includes(channelSearch.trim().toLowerCase()))
  );
  const channelsPerPage = 100;
  const channelPages = Math.max(1, Math.ceil(matchingChannels.length / channelsPerPage));
  const channelMatches = matchingChannels.slice((channelPage - 1) * channelsPerPage, channelPage * channelsPerPage);
  function selectChannelPage() {
    const pageUrls = channelMatches.map((channel) => channel.url);
    setSelectedChannelUrls((current) => [...new Set([...current, ...pageUrls])]);
  }
  function removeChannelPage() {
    const pageUrls = new Set(channelMatches.map((channel) => channel.url));
    setSelectedChannelUrls((current) => current.filter((url) => !pageUrls.has(url)));
  }
  async function remove(id: number) {
    const res = await fetch(`/api/clients/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error ?? "Erreur lors de la suppression");
    }
    await load();
  }
  async function reset(id: number) {
    const pwd = prompt("Nouveau mot de passe (6 caractères min) :");
    if (!pwd) return;
    const res = await fetch(`/api/clients/${id}/reset`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pwd }) });
    if (!res.ok) alert((await res.json().catch(() => ({}))).error ?? "Erreur");
  }
  async function extend(id: number) {
    const m = prompt("Prolonger l'abonnement de combien de mois (1 à 12) ?", "1");
    if (!m) return;
    const num = Number(m);
    if (isNaN(num) || num < 1 || num > 12) { alert("Durée invalide (1 à 12 mois)"); return; }
    const res = await fetch(`/api/clients/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ months: num }) });
    if (res.ok) { alert("Abonnement prolongé avec succès !"); await load(); }
    else { alert((await res.json().catch(() => ({}))).error ?? "Erreur"); }
  }
  async function setTest24h(id: number) {
    if (!confirm("Activer un abonnement de test de 24h pour ce client ?")) return;
    const res = await fetch(`/api/clients/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test24h" }) });
    if (res.ok) { alert("Abonnement de test 24h activé !"); await load(); }
    else { alert((await res.json().catch(() => ({}))).error ?? "Erreur"); }
  }
  async function toggleVod(id: number, currentVod: boolean) {
    const nextVod = !currentVod;
    const res = await fetch(`/api/clients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vodEnabled: nextVod }),
    });
    if (res.ok) await load();
    else alert("Erreur lors de la mise à jour de l'option VOD");
  }
  async function blockAcc(id: number) {
    if (!confirm("Bloquer instantanément ce compte et déconnecter tous ses appareils ?")) return;
    const res = await fetch(`/api/clients/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "block" }) });
    if (res.ok) { alert("Compte bloqué avec succès !"); await load(); }
    else { alert((await res.json().catch(() => ({}))).error ?? "Erreur"); }
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <div className="space-y-6">
      <form onSubmit={add} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-300">Ajouter un nouveau compte client</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <input className={input} placeholder="Nom et prénom" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={input} type="email" placeholder="Adresse e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className={input} placeholder="Téléphone (+225...)" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input className={input} type="password" placeholder="Mot de passe (6 min)" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="client-channel-group">Choisir un pack</label>
          <select
            id="client-channel-group"
            className={input}
            value={selectedGroupId}
            onChange={(e) => chooseGroup(e.target.value)}
          >
            <option value="">Aucun pack</option>
            {groups.map((group) => <option key={group.id} value={group.id}>{group.name} ({group.channels.length} chaînes)</option>)}
          </select>
          <p className="text-xs text-zinc-400">
            {selectedChannelUrls.length} chaîne(s) présélectionnée(s). Vous pouvez modifier la sélection avant d'enregistrer.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              className={input}
              placeholder="Rechercher une chaîne ou un groupe"
              value={channelSearch}
              onChange={(e) => { setChannelSearch(e.target.value); setChannelPage(1); }}
            />
            <select className={input} value={channelGroup} onChange={(e) => { setChannelGroup(e.target.value); setChannelPage(1); }}>
              <option value="">Tous les groupes du catalogue</option>
              {channelGroups.map((group) => <option key={group} value={group}>{group}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>{matchingChannels.length} chaîne(s) dans le catalogue · page {channelPage}/{channelPages}</span>
            <div className="flex gap-2">
              <button type="button" className="rounded border border-zinc-700 px-2 py-1 hover:bg-zinc-900" onClick={selectChannelPage}>Sélectionner la page</button>
              <button type="button" className="rounded border border-zinc-700 px-2 py-1 hover:bg-zinc-900" onClick={removeChannelPage}>Retirer la page</button>
            </div>
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 p-2">
            {resourceError && <p className="text-xs text-red-400">{resourceError}</p>}
            {!resourceError && channels.length === 0 && <p className="text-xs text-zinc-500">Chargement des chaînes…</p>}
            {channelMatches.map((channel) => (
              <label key={channel.url} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-900">
                <input
                  type="checkbox"
                  checked={selectedChannelUrls.includes(channel.url)}
                  onChange={() => toggleChannel(channel.url)}
                  className="h-4 w-4 accent-brand-500"
                />
                <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                {channel.group && <span className="max-w-32 truncate text-zinc-500">{channel.group}</span>}
              </label>
            ))}
            {channels.length > 0 && channelMatches.length === 0 && <p className="p-2 text-xs text-zinc-500">Aucune chaîne ne correspond à ces filtres.</p>}
          </div>
          {channelPages > 1 && <div className="flex items-center justify-between text-xs text-zinc-400">
            <button type="button" disabled={channelPage <= 1} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40" onClick={() => setChannelPage((page) => page - 1)}>← Précédent</button>
            <button type="button" disabled={channelPage >= channelPages} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40" onClick={() => setChannelPage((page) => page + 1)}>Suivant →</button>
          </div>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select disabled={isTest24h} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none text-zinc-300 disabled:opacity-40" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            <option value={1}>1 mois d'abonnement</option>
            <option value={3}>3 mois d'abonnement</option>
            <option value={6}>6 mois d'abonnement</option>
            <option value={12}>12 mois d'abonnement</option>
          </select>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isTest24h}
              onChange={(e) => setIsTest24h(e.target.checked)}
              className="rounded border-zinc-700 accent-brand-500 h-4 w-4"
            />
            Essai gratuit test 24h
          </label>
          <button disabled={busy} className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50 ml-auto">
            {busy ? "…" : "Enregistrer le client"}
          </button>
        </div>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="space-y-3">
        {items.map((c) => {
          const isExpired = c.expiresAt ? new Date(c.expiresAt).getTime() < Date.now() : false;
          const isAdmin = c.role === "admin";
          return (
            <div key={c.id} className={`flex flex-col gap-2 rounded-xl border p-4 ${isExpired ? "border-red-900/50 bg-red-950/20" : "border-zinc-800 bg-zinc-900"}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-base font-bold text-white">{c.name || (isAdmin ? "Administrateur" : "Sans nom")}</p>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${isAdmin ? "bg-amber-500/20 text-amber-300" : "bg-emerald-500/20 text-emerald-300"}`}>
                      {c.role}
                    </span>
                    {c.activeSessions.length > 0 && (
                      <span className="rounded bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-bold text-brand-300 animate-pulse">
                        🟢 Connecté ({c.activeSessions.length} appareil{c.activeSessions.length > 1 ? "s" : ""})
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
                    <span>📞 {formatPhone(c.phone)}</span>
                    {c.email && <span>✉️ {c.email}</span>}
                  </div>
                  <p className="text-xs text-zinc-500">
                    Créé le {new Date(c.createdAt).toLocaleDateString("fr-FR")} ·{" "}
                    {c.expiresAt ? (
                      <span className={isExpired ? "text-red-400 font-semibold" : "text-emerald-400"}>
                        {isExpired ? "Expiré le " : "Expire le "} {new Date(c.expiresAt).toLocaleDateString("fr-FR")}
                      </span>
                    ) : (
                      <span className="text-zinc-400">Illimité</span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => toggleVod(c.id, c.vodEnabled)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${c.vodEnabled ? "border-emerald-600 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50" : "border-zinc-700 bg-zinc-950 text-zinc-500 hover:bg-zinc-800"}`}
                  >
                    VOD: {c.vodEnabled ? "On" : "Off"}
                  </button>
                  <Link
                    href={`/clients/${c.id}`}
                    className={`rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-500 shadow-md transition flex items-center gap-1.5 ${c.channelCount === 0 ? "ring-2 ring-blue-400/50" : ""}`}
                  >
                    📺 Sélection chaînes ({c.channelCount})
                  </Link>
                  <button onClick={() => extend(c.id)} className="rounded-lg border border-brand-700 px-3 py-1.5 text-xs text-brand-300 hover:bg-zinc-800">Abonnement</button>
                  <button onClick={() => setTest24h(c.id)} className="rounded-lg border border-cyan-700 px-3 py-1.5 text-xs text-cyan-300 hover:bg-zinc-800">Test 24h</button>
                  <button onClick={() => blockAcc(c.id)} className="rounded-lg border border-amber-800 px-3 py-1.5 text-xs text-amber-400 hover:bg-amber-950">Bloquer</button>
                  <button onClick={() => reset(c.id)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Mot de passe</button>
                  {!isAdmin && <LongPressDeleteButton onDelete={() => remove(c.id)} />}
                </div>
              </div>
              {c.activeSessions.length > 0 && (
                <div className="mt-2 rounded-lg bg-zinc-950/60 p-2 text-xs text-zinc-400 space-y-1">
                  <p className="font-semibold text-zinc-300">Appareils actifs :</p>
                  {c.activeSessions.map((s) => (
                    <div key={s.jti} className="flex justify-between gap-2 border-t border-zinc-900 pt-1">
                      <span className="truncate">📱 {s.device || "Appareil inconnu"}</span>
                      <span className="text-zinc-500">IP: {s.ip || "N/A"} · {new Date(s.createdAt).toLocaleString("fr-FR")}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {items.length === 0 && <p className="text-sm text-zinc-500">Aucun client pour le moment.</p>}
      </div>
    </div>
  );
}
