"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

export default function SupabaseTestPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    async function checkUser() {
      const { data } = await supabase.auth.getUser();
      setUser(data.user);
      setLoading(false);
    }
    checkUser();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) setMessage(`Erreur inscription : ${error.message}`);
    else setMessage("Inscription réussie ! Vérifiez vos emails si la confirmation est activée, ou connectez-vous.");
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMessage(`Erreur connexion : ${error.message}`);
    else setMessage("Connexion réussie !");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setMessage("Déconnecté.");
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-white">Chargement...</div>;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-8 shadow-xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-bold">Test Auth Supabase</h1>
          <Link href="/" className="text-xs text-brand-400 hover:underline">← Accueil</Link>
        </div>

        {user ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <p className="font-semibold">Connecté avec succès !</p>
              <p className="mt-1 break-all text-xs opacity-80">Email : {user.email}</p>
              <p className="break-all text-xs opacity-80">ID : {user.id}</p>
            </div>
            <button
              onClick={handleSignOut}
              className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-500 transition-colors"
            >
              Se déconnecter
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handleSignIn} className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="votre@email.com"
                  required
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Mot de passe</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500"
                />
              </div>
              {message && (
                <p className={`text-xs p-2 rounded ${message.includes("réussie") ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
                  {message}
                </p>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-500 transition-colors"
                >
                  Se connecter
                </button>
                <button
                  type="button"
                  onClick={handleSignUp}
                  className="flex-1 rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-800 transition-colors"
                >
                  S'inscrire
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
