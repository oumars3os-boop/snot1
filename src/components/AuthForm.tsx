"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function AuthFormContent({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const search = useSearchParams();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, password }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Erreur"); return; }
    router.push(search.get("next") || "/");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
        <div className="mb-6 flex items-center gap-2 text-lg font-bold">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
          </span>
          SNOT
        </div>
        <h1 className="mb-1 text-lg font-semibold">{mode === "login" ? "Connexion" : "Premier compte (admin)"}</h1>
        <p className="mb-6 text-sm text-zinc-400">
          {mode === "login" ? "Numéro de téléphone et mot de passe." : "Créez le compte administrateur de l'application."}
        </p>
        <form onSubmit={submit} className="space-y-3">
          <input
            value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="+225 07 12 34 56 78" inputMode="tel" autoComplete="username"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />
          <input
            type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe" autoComplete={mode === "login" ? "current-password" : "new-password"}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button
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

export default function AuthForm(props: { mode: "login" | "register" }) {
  return (
    <Suspense fallback={null}>
      <AuthFormContent {...props} />
    </Suspense>
  );
}
