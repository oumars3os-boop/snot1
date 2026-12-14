"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { AuthSessionBridge } from "@/lib/authSessionBridge";

type Audience = "admin" | "client" | "any";

function AuthFormContent({ mode, audience, notice }: { mode: "login" | "register"; audience: Audience; notice?: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [devSecret, setDevSecret] = useState("");
  const [useDevMode, setUseDevMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const payload: { phone: string; password: string; devSecret?: string } = { phone, password };
    if (mode === "register" && useDevMode) {
      payload.devSecret = devSecret;
    }

    let res: Response;
    try {
      res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
        cache: "no-store",
      });
    } catch {
      setBusy(false);
      setError("Impossible de joindre le serveur. Vérifiez votre connexion internet.");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      setError(data.error ?? `Erreur serveur (${res.status})`);
      return;
    }

    if (data.token) {
      try {
        localStorage.setItem("snot_native_token", data.token);
      } catch {}
    }

    try {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        const nativeCookie = await AuthSessionBridge.flushAndVerifySessionCookie();
        if (!nativeCookie.sessionCookiePresent) {
          setBusy(false);
          setError("Le serveur a accepté la connexion, mais Android n’a pas conservé le cookie de session. Vérifiez la date/heure de la box et réessayez.");
          return;
        }
      }
      const sessionResponse = await fetch("/api/auth/me", {
        credentials: "include",
        cache: "no-store",
      });
      const session = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok || !session.user) {
        setBusy(false);
        setError("Connexion acceptée, mais la session n’a pas été conservée par l’appareil. Vérifiez les cookies puis réessayez.");
        return;
      }
    } catch {
      setBusy(false);
      setError("La session a été créée mais ne peut pas être vérifiée. Vérifiez la connexion puis réessayez.");
      return;
    }

    const next = search.get("next");
    const target = next && next.startsWith("/") && !next.startsWith("//")
      ? next
      : data.role === "admin"
      ? "/playlists"
      : "/";
    router.replace(target);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
        <div className="mb-6 flex items-center gap-2 text-lg font-bold">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
          </span>
          SNOT
          {audience !== "any" && (
            <span
              className={
                "ml-auto rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider " +
                (audience === "admin" ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40" : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40")
              }
            >
              {audience === "admin" ? "Administrateur" : "Client"}
            </span>
          )}
        </div>
        <h1 className="mb-1 text-lg font-semibold">
          {mode === "register" ? "Création de compte admin" : audience === "admin" ? "Connexion administrateur" : audience === "client" ? "Connexion client" : "Connexion"}
        </h1>
        <p className="mb-6 text-sm text-zinc-400">
          {mode === "login" ? "Adresse MAC (ou téléphone) et mot de passe." : "Créez un compte administrateur (premier compte ou option développeur)."}
        </p>
        {notice && <p className="mb-4 rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">{notice}</p>}
        <form onSubmit={submit} className="space-y-3" autoComplete="on">
          <input
            value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="00:1A:79:XX:XX:XX ou Téléphone" autoComplete="username"
            name="username" required
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />
          <input
            type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe (6 min)" autoComplete={mode === "login" ? "current-password" : "new-password"}
            name="password" required
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />

          {mode === "register" && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useDevMode}
                  onChange={(e) => setUseDevMode(e.target.checked)}
                  className="rounded border-zinc-700 accent-brand-500"
                />
                Option développeur (création admin additionnel)
              </label>
              {useDevMode && (
                <input
                  type="password"
                  value={devSecret}
                  onChange={(e) => setDevSecret(e.target.value)}
                  placeholder="Clé secrète développeur (DEV_SECRET)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-brand-500"
                />
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
          >
            {busy ? "…" : mode === "login" ? "Se connecter" : "Créer le compte admin"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AuthForm(props: { mode: "login" | "register"; audience?: Audience; notice?: string }) {
  return (
    <Suspense fallback={null}>
      <AuthFormContent mode={props.mode} audience={props.audience ?? "any"} notice={props.notice} />
    </Suspense>
  );
}
