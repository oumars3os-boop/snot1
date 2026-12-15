"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";
import { normalizeChannelList } from "@/lib/channel-response";

type ChannelRow = ReturnType<typeof normalizeChannelList>[number];
type ChannelPack = { id: number; name: string; channels: string[] };

type ChannelStatus = "loading" | "online" | "offline";
const ITEMS_PER_PAGE = 12; // 3 colonnes x 4 lignes (ou 2 sur mobile)

type QuickCategory = "all" | "french" | "sport" | "documentary";

function cleanChannelName(name: string) {
  return name.replace(/\b(UHD|4K|FHD|HD|SD|HEVC|FRENCH|FR|720P|1080P|2160P)\b/gi, "").replace(/[\[\]()]/g, " ").replace(/\s+/g, " ").trim().toLocaleUpperCase("fr");
}
function channelQuality(channel: ChannelRow) {
  const value = `${channel.name} ${channel.group ?? ""}`.toUpperCase();
  if (/\b(UHD|4K|2160P)\b/.test(value)) return 4;
  if (/\b(FHD|1080P)\b/.test(value)) return 3;
  if (/\b(HD|720P)\b/.test(value)) return 2;
  return 1;
}
function keepBestChannelVariants(rows: ChannelRow[]): ChannelRow[] {
  const best = new Map<string, ChannelRow>();
  for (const row of rows) {
    const key = cleanChannelName(row.name) || row.name.toUpperCase();
    const previous = best.get(key);
    if (!previous || channelQuality(row) > channelQuality(previous)) best.set(key, { ...row, allowed: row.allowed || Boolean(previous?.allowed) });
    else if (row.allowed && !previous.allowed) best.set(key, { ...previous, allowed: true });
  }
  return [...best.values()];
}
function matchesFrenchChannel(channel: ChannelRow) {
  const value = `${channel.name} ${channel.group ?? ""}`.toUpperCase();
  return /\b(FR|FRA|FRANCE|FRENCH|FRANCAIS|FRANÇAIS|TF1|FR2|FRANCE 2|FRANCE 3|M6|CANAL|CNEWS|BFM|RMC|BEIN|EUROSPORT|ARTE|TV5|RTI|AFRICA|AFRIQUE)\b/.test(value);
}
function matchesSportChannel(channel: ChannelRow) {
  return /\b(SPORT|SPORTS|BEIN|RMC SPORT|EUROSPORT|CANAL\+ SPORT|DAZN)\b/i.test(`${channel.name} ${channel.group ?? ""}`);
}
function matchesDocumentaryChannel(channel: ChannelRow) {
  return /\b(DOCUMENTAIRE|DOCUMENTARY|DOCU|DISCOVERY|NATIONAL GEO|NAT GEO|HISTORY|PLANETE|ANIMAL|WILD|SCIENCE|HISTOIRE)\b/i.test(`${channel.name} ${channel.group ?? ""}`);
}

export default function ClientChannelsManager({ clientId, clientPhone, frenchOnly = false }: { clientId: number; clientPhone: string; frenchOnly?: boolean }) {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [packs, setPacks] = useState<ChannelPack[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedPackId, setSelectedPackId] = useState("");
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [maxChannels, setMaxChannels] = useState<number>(20000);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [quickCategory, setQuickCategory] = useState<QuickCategory>(frenchOnly ? "french" : "all");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [activeTab, setActiveTab] = useState<"all" | "selected">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "error" | "empty" | "success">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // Status et tickets proxy par URL de chaîne (mémorisés)
  const [statuses, setStatuses] = useState<Record<string, ChannelStatus>>({});
  const [testTrigger, setTestTrigger] = useState(0); // Permet de forcer un "Tout retester"

  // Modal plein écran pour zoomer/activer le son d'une chaîne
  const [modalUrl, setModalUrl] = useState<string | null>(null);
  const [modalTitle, setModalTitle] = useState("");
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);

  // Le lecteur agrandi utilise aussi HLS.js : un simple <video src> ne lit pas
  // les playlists M3U8 dans beaucoup de WebView Android.
  useEffect(() => {
    const video = modalVideoRef.current;
    if (!video || !modalUrl) return;
    let cancelled = false;
    let hls: any = null;
    const start = async () => {
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: true, maxBufferLength: 8, maxMaxBufferLength: 16, liveSyncDurationCount: 3 });
        hls.loadSource(modalUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => { video.muted = true; void video.play(); });
        });
      } else {
        video.src = modalUrl;
        video.play().catch(() => { video.muted = true; void video.play(); });
      }
    };
    void start().catch(() => undefined);
    return () => {
      cancelled = true;
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [modalUrl]);

  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    setLoadError(null);
    (async () => {
      try {
        const [res, packsRes] = await Promise.all([
          fetch(`/api/clients/${clientId}/channels`, { cache: "no-store", credentials: "same-origin" }),
          fetch("/api/groups", { cache: "no-store", credentials: "same-origin" }),
        ]);
        const contentType = res.headers.get("content-type") ?? "";
        const data = contentType.includes("application/json")
          ? await res.json()
          : null;
        if (!res.ok) {
          throw new Error(
            data?.error
              ? `${data.error} (HTTP ${res.status})`
              : `Le serveur a répondu HTTP ${res.status} sans détail exploitable.`
          );
        }
        if (!data) throw new Error("Réponse inattendue du serveur (JSON attendu).");
        const packsData = packsRes.ok ? await packsRes.json().catch(() => null) : null;
        const nextChannels = keepBestChannelVariants(normalizeChannelList(data));
        const nextMax = Number(data.maxChannels);
        if (!cancelled) {
          setChannels(nextChannels);
          setPacks(Array.isArray(packsData?.groups) ? packsData.groups : []);
          if (!packsRes.ok || !Array.isArray(packsData?.groups)) {
            setSelectionNotice("Impossible de charger les packs ; la sélection manuelle reste disponible.");
          }
          setMaxChannels(Number.isFinite(nextMax) && nextMax >= 0 ? nextMax : 20000);
          setSelected(new Set(nextChannels.filter((channel) => channel.allowed).map((channel) => channel.url)));
          setLoadState(nextChannels.length === 0 ? "empty" : "success");
        }
      } catch (cause) {
        if (!cancelled) {
          setLoadState("error");
          setLoadError(cause instanceof Error ? cause.message : "Erreur de chargement du catalogue.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, loadAttempt]);

  const groups = useMemo(
    () => [...new Set(channels.map((c) => c.group).filter((g): g is string => Boolean(g)))].sort(),
    [channels]
  );

  // Filtrage selon l'onglet (Toutes vs Sélectionnées)
  const tabFiltered = useMemo(() => {
    if (activeTab === "selected") {
      return channels.filter((c) => selected.has(c.url));
    }
    return channels;
  }, [channels, activeTab, selected]);

  // Filtrage par recherche, groupe et statut
  const visible = useMemo(() => {
    return tabFiltered.filter((c) => {
      const matchGroup = !group || c.group === group;
      const matchSearch = !search || `${c.name} ${c.group ?? ""}`.toLocaleLowerCase("fr").includes(search.toLocaleLowerCase("fr"));
      const matchCategory = quickCategory === "all" ? true : quickCategory === "french" ? matchesFrenchChannel(c) : quickCategory === "sport" ? matchesSportChannel(c) : matchesDocumentaryChannel(c);
      const st = statuses[c.url] || "loading";
      const matchStatus =
        statusFilter === "all" ? true :
        st === "loading" ? true :
        statusFilter === "online" ? st === "online" :
        statusFilter === "offline" ? st === "offline" : true;
      return matchGroup && matchSearch && matchStatus && matchCategory;
    });
  }, [tabFiltered, group, search, statusFilter, statuses, quickCategory]);

  // Réinitialiser la page à 1 lors du changement de filtre ou d'onglet
  useEffect(() => {
    setCurrentPage(1);
  }, [search, group, statusFilter, activeTab, quickCategory]);

  // Pagination par 12 éléments
  const totalPages = Math.max(1, Math.ceil(visible.length / ITEMS_PER_PAGE));
  const paginatedChannels = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return visible.slice(start, start + ITEMS_PER_PAGE);
  }, [visible, currentPage]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  function toggle(url: string) {
    setSelectedPackId("");
    setSelectionNotice(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(url)) {
        next.delete(url);
      } else {
        if (next.size >= maxChannels) {
          alert(`Quota maximum atteint (${maxChannels} chaînes).`);
          return prev;
        }
        next.add(url);
      }
      return next;
    });
  }

  function applyPack(packId: string) {
    setSelectedPackId(packId);
    setSelectionNotice(null);
    if (!packId) return;
    const pack = packs.find((item) => String(item.id) === packId);
    if (!pack) return;
    const activeUrls = new Set(channels.map((channel) => channel.url));
    const urls = [...new Set(pack.channels.filter((url) => activeUrls.has(url)))];
    if (urls.length > maxChannels) {
      setSelectionNotice(`Ce pack dépasse le quota du client (${maxChannels} chaînes) ; la sélection n'a pas été modifiée.`);
      setSelectedPackId("");
      return;
    }
    setSelected(new Set(urls));
    const unavailableCount = pack.channels.length - urls.length;
    if (unavailableCount > 0) {
      setSelectionNotice(`${unavailableCount} chaîne(s) du pack ne sont plus disponibles et n'ont pas été sélectionnées.`);
    }
  }

  function selectAllOnlineOnPage() {
    setSelectedPackId("");
    const onlineUrls = paginatedChannels.filter((c) => statuses[c.url] === "online").map((c) => c.url);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const u of onlineUrls) {
        if (next.size < maxChannels) next.add(u);
      }
      return next;
    });
  }

  function selectAllOnPage() {
    setSelectedPackId("");
    const pageUrls = [...new Set(paginatedChannels.map((channel) => channel.url))];
    setSelected((prev) => {
      const additions = pageUrls.filter((url) => !prev.has(url));
      if (prev.size + additions.length > maxChannels) {
        alert(`Quota maximum atteint (${maxChannels} chaînes).`);
        return prev;
      }
      return new Set([...prev, ...additions]);
    });
  }

  function removeAllOnPage() {
    setSelectedPackId("");
    const pageUrls = new Set(paginatedChannels.map((channel) => channel.url));
    setSelected((prev) => new Set([...prev].filter((url) => !pageUrls.has(url))));
  }

  function removeOfflineOnPage() {
    setSelectedPackId("");
    const offlineUrls = paginatedChannels.filter((c) => statuses[c.url] === "offline").map((c) => c.url);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const u of offlineUrls) {
        next.delete(u);
      }
      return next;
    });
  }

  function retestAllOnPage() {
    setStatuses((prev) => {
      const next = { ...prev };
      for (const c of paginatedChannels) {
        delete next[c.url];
      }
      return next;
    });
    setTestTrigger((n) => n + 1);
  }

  async function save() {
    setBusy(true);
    setSaved(null);
    setSaveError(false);
    try {
      const res = await fetch(`/api/clients/${clientId}/channels`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: [...selected] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Erreur lors de l'enregistrement.");
      setSaved(`Sélection enregistrée (${Number(data.count) || 0} chaîne(s)).`);
    } catch (cause) {
      setSaveError(true);
      setSaved(cause instanceof Error ? cause.message : "Erreur lors de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Aperçu & Sélection — {formatPhone(clientPhone)}</h1>
          <p className="text-sm text-zinc-400">
            <span className={selected.size > maxChannels ? "text-red-400 font-bold" : "text-emerald-400 font-bold"}>
              {selected.size} sélectionnée(s)
            </span>{" "}
            / Quota maximum : {maxChannels} chaînes
          </p>
        </div>
        <Link href="/clients" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">← Clients</Link>
      </div>

      {/* Onglets (Tab 1 : Toutes / Tab 2 : Sélectionnées) */}
      <div className="flex border-b border-zinc-800">
        <button
          onClick={() => setActiveTab("all")}
          className={
            "px-6 py-3 text-sm font-bold border-b-2 transition " +
            (activeTab === "all" ? "border-brand-500 text-brand-400 bg-zinc-900/40" : "border-transparent text-zinc-400 hover:text-zinc-200")
          }
        >
          📺 Mes chaînes TV ({channels.length})
        </button>
        <button
          onClick={() => setActiveTab("selected")}
          className={
            "px-6 py-3 text-sm font-bold border-b-2 transition " +
            (activeTab === "selected" ? "border-brand-500 text-brand-400 bg-zinc-900/40" : "border-transparent text-zinc-400 hover:text-zinc-200")
          }
        >
          ⭐ Chaînes sélectionnées ({selected.size})
        </button>
      </div>

      {/* Filtres & Actions en masse */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 shadow-xl">
        <div className="flex flex-wrap gap-2">
          {([ ["all", "📺 Toutes les chaînes"], ["french", "🇫🇷 Chaînes françaises"], ["sport", "⚽ Sports"], ["documentary", "🎥 Documentaires"] ] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => { setQuickCategory(key); setGroup(""); }} aria-pressed={quickCategory === key}
              className={"rounded-lg border px-3 py-2 text-xs font-bold transition " + (quickCategory === key ? "border-brand-500 bg-brand-600/25 text-brand-200" : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800")}>
              {label}
            </button>
          ))}
        </div>
        {groups.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3">
            <span className="w-full text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Groupes du catalogue</span>
            {groups.map((item) => (
              <button key={item} type="button" onClick={() => { setGroup(item); setQuickCategory("all"); }}
                aria-pressed={group === item}
                className={"rounded-full border px-3 py-1.5 text-xs transition " + (group === item ? "border-brand-500 bg-brand-600/25 text-brand-200" : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800")}>
                {item}
              </button>
            ))}
            {group && <button type="button" onClick={() => setGroup("")} className="rounded-full px-3 py-1.5 text-xs text-zinc-400 underline">Effacer le groupe</button>}
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <select className={input} value={selectedPackId} onChange={(event) => applyPack(event.target.value)}>
            <option value="">Appliquer un pack enregistré…</option>
            {packs.map((pack) => <option key={pack.id} value={pack.id}>{pack.name} ({pack.channels.length} chaînes)</option>)}
          </select>
          <input className={input} placeholder="Rechercher une chaîne…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className={input} value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Tous les groupes</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className={input} value={statusFilter} onChange={(e: any) => setStatusFilter(e.target.value)}>
            <option value="all">Statut : Tous</option>
            <option value="online">Statut : En ligne 🟢</option>
            <option value="offline">Statut : Hors service 🔴</option>
          </select>
        </div>
        {selectionNotice && <p className="text-xs text-amber-300" role="status">{selectionNotice}</p>}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-800 items-center justify-between">
          <div className="flex flex-wrap gap-2">
            <button onClick={selectAllOnPage} className="rounded-lg border border-brand-500/50 bg-brand-600/20 px-3 py-1.5 text-xs font-bold text-brand-300 hover:bg-brand-600/30">
              ☑️ Sélectionner cette page
            </button>
            <button onClick={removeAllOnPage} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:bg-zinc-900">
              Retirer cette page
            </button>
            <button onClick={selectAllOnlineOnPage} className="rounded-lg bg-emerald-600/20 border border-emerald-500/50 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-600/30">
              ✅ Sélectionner les en ligne de cette page
            </button>
            <button onClick={removeOfflineOnPage} className="rounded-lg bg-red-600/20 border border-red-500/50 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-600/30">
              ❌ Retirer les hors service de cette page
            </button>
          </div>
          <button onClick={retestAllOnPage} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:bg-zinc-900">
            🔄 Tout retester (Page)
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-400">
        <span>{visible.length} chaîne(s) trouvée(s) — sélectionnez les carreaux souhaités.</span>
        <span className="text-emerald-300">Aperçus vidéo automatiques, sans son</span>
      </div>

      {/* Grille paginée : exactement 12 carreaux visibles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 p-2 rounded-xl border border-zinc-800 bg-black/40 min-h-[480px]">
        {loadState === "loading" && <p className="col-span-full py-20 text-center text-sm text-zinc-400">Chargement du catalogue…</p>}
        {loadState === "error" && (
          <div className="col-span-full py-20 text-center text-sm text-red-400" role="alert">
            <p>{loadError}</p>
            <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)} className="mt-3 underline">Réessayer</button>
          </div>
        )}
        {loadState === "empty" && <p className="col-span-full py-20 text-center text-sm text-zinc-500">Aucune chaîne active dans le catalogue. Vérifiez la synchronisation et l’état des playlists.</p>}
        {paginatedChannels.map((channel) => (
          <ChannelPreviewTile
            key={`${channel.id}-${testTrigger}`}
            channel={channel}
            isSelected={selected.has(channel.url)}
            onToggle={() => toggle(channel.url)}
            onExpand={(ticketUrl) => {
              setModalTitle(channel.name);
              setModalUrl(ticketUrl);
            }}
            onStatusChange={(st) => {
              setStatuses((prev) => ({ ...prev, [channel.url]: st }));
            }}
          />
        ))}
        {loadState === "success" && paginatedChannels.length === 0 && (
          <p className="col-span-full py-20 text-center text-sm text-zinc-500">Aucune chaîne sur cette page.</p>
        )}
      </div>

      {/* Pagination par 12 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <button
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
          >
            ← Précédent
          </button>
          <span className="text-sm font-semibold text-zinc-300">
            Page {currentPage} sur {totalPages} ({visible.length} chaînes au total)
          </span>
          <button
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 disabled:opacity-40"
          >
            Suivant →
          </button>
        </div>
      )}

      {/* Bouton Enregistrer */}
      <div className="flex items-center gap-3 pt-4">
        <button disabled={busy} onClick={save} className="rounded-lg bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50 shadow-lg">
          {busy ? "Enregistrement…" : "Enregistrer la sélection"}
        </button>
        {saved && <span role={saveError ? "alert" : "status"} className={`text-sm font-semibold ${saveError ? "text-red-400" : "text-emerald-400"}`}>{saved}</span>}
      </div>

      {/* Modal Plein Écran pour zoomer et écouter le son */}
      {modalUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4">
          <div className="relative w-full max-w-4xl aspect-video bg-black rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl">
            <video
              ref={modalVideoRef}
              autoPlay
              controls
              playsInline
              className="w-full h-full object-contain"
            />
            <button
              onClick={() => setModalUrl(null)}
              className="absolute top-4 right-4 rounded-full bg-zinc-900/80 border border-zinc-700 px-4 py-2 text-sm font-bold text-white hover:bg-zinc-800"
            >
              ✕ Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Carreaux de prévisualisation individuelle avec hls.js (Détruit à la fermeture / changement de page) */
function ChannelPreviewTile({
  channel,
  isSelected,
  onToggle,
  onExpand,
  onStatusChange,
}: {
  channel: ChannelRow;
  isSelected: boolean;
  onToggle: () => void;
  onExpand: (ticketUrl: string) => void;
  onStatusChange: (st: ChannelStatus) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<ChannelStatus>("loading");
  const [ticketUrl, setTicketUrl] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const hlsRef = useRef<any>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Charger le ticket proxy sécurisé admin dès le montage du carreau
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    onStatusChange("loading");
    setTicketUrl(null);
    (async () => {
      try {
        const res = await fetch(`/api/admin/stream-proxy?url=${encodeURIComponent(channel.url)}`, {
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || typeof data.ticket !== "string" || !data.ticket) {
          throw new Error(data.error ?? "Aperçu indisponible.");
        }
        if (!cancelled) setTicketUrl(data.ticket);
      } catch {
        if (!cancelled) {
          setStatus("offline");
          onStatusChange("offline");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [channel.url, retry]);

  // Initialiser hls.js sur le carreau
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ticketUrl) return;

    let cancelled = false;
    setStatus("loading");
    onStatusChange("loading");

    // Laisser le temps au fournisseur et au manifeste HLS de répondre.
    timeoutRef.current = setTimeout(() => {
      if (!cancelled && video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        setStatus("offline");
        onStatusChange("offline");
      }
    }, 22000);

    // Les chaînes du catalogue sont des flux live. Le ticket signé chiffre l'URL
    // d'origine, donc son extension n'est pas visible côté navigateur.
    import("hls.js").then(({ default: Hls }) => {
      if (cancelled) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 4, maxBufferLength: 3, maxMaxBufferLength: 6, maxBufferSize: 8 * 1000 * 1000, liveSyncDurationCount: 3, capLevelToPlayerSize: true, manifestLoadingTimeOut: 12000, manifestLoadingMaxRetry: 2, fragLoadingTimeOut: 15000, fragLoadingMaxRetry: 2 });
        hlsRef.current = hls;
        hls.loadSource(ticketUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          video.play().then(() => {
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            setStatus("online");
            onStatusChange("online");
          }).catch(() => {});
        });
        let fatalRetries = 0;
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (!data?.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && fatalRetries < 2) {
            fatalRetries += 1;
            hls.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && fatalRetries < 2) {
            fatalRetries += 1;
            hls.recoverMediaError();
            return;
          }
          if (timeoutRef.current) clearTimeout(timeoutRef.current);
          setStatus("offline");
          onStatusChange("offline");
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = ticketUrl;
        video.addEventListener("loadedmetadata", () => {
          if (cancelled) return;
          video.play().then(() => {
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            setStatus("online");
            onStatusChange("online");
          }).catch(() => {});
        });
      } else {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setStatus("offline");
        onStatusChange("offline");
      }
    }).catch(() => {
      if (!cancelled) {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setStatus("offline");
        onStatusChange("offline");
      }
    });

    return () => {
      cancelled = true;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      hlsRef.current?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [ticketUrl]);

  return (
    <div
      className={
        "relative flex flex-col rounded-xl border bg-zinc-900 overflow-hidden shadow-md transition " +
        (isSelected ? "border-brand-500 ring-2 ring-brand-500/50 bg-brand-950/20" : "border-zinc-800 hover:border-zinc-700")
      }
    >
      {/* En-tête : Checkbox & Badge de Statut */}
      <div className="absolute top-2 left-2 right-2 z-10 flex items-center justify-between">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onToggle}
          className="h-5 w-5 accent-brand-500 cursor-pointer shadow"
        />
        <span
          className={
            "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow " +
            (status === "online" ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50" :
             status === "offline" ? "bg-red-500/20 text-red-300 border border-red-500/50" :
             "bg-zinc-700/50 text-zinc-300 border border-zinc-600 animate-pulse")
          }
        >
          {status === "online" ? "En ligne" : status === "offline" ? "Hors service" : "Chargement..."}
        </span>
      </div>

      {/* Miniature Vidéo Muette (Autoplay) */}
      <div
        className="relative w-full aspect-video bg-black cursor-pointer group"
        onClick={() => ticketUrl && onExpand(ticketUrl)}
        title="Cliquer pour agrandir avec le son"
      >
        <video
          ref={videoRef}
          muted
          autoPlay
          playsInline
          preload="auto"
          {...({ "webkit-playsinline": "true" } as Record<string, string>)}
          className="w-full h-full object-cover pointer-events-none"
        />
        {status !== "online" && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950">
            {channel.logo && !logoFailed
              ? <img src={channel.logo} alt="" onError={() => setLogoFailed(true)} className="h-full w-full object-contain p-8" />
              : <span className="px-4 text-center text-sm font-semibold text-zinc-400">{channel.name}</span>}
          </div>
        )}
        <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition flex items-center justify-center opacity-0 group-hover:opacity-100">
          <span className="rounded-lg bg-black/70 px-2 py-1 text-[11px] font-bold text-white">🔍 Agrandir</span>
        </div>
      </div>

      {/* Nom & Groupe de la chaîne */}
      <div className="p-2 flex flex-col justify-between flex-1 gap-1">
        <span className="text-xs font-bold text-white truncate" title={channel.name}>{channel.name}</span>
        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span className="truncate">{channel.group || "Général"}</span>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setLogoFailed(false);
                setRetry((value) => value + 1);
              }}
              className="text-brand-400 hover:underline"
            >
              Retester
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
