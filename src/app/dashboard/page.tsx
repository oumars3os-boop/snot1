"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function getUser() {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.push("/login-supabase");
      } else {
        setUser(data.user);
      }
      setLoading(false);
    }
    getUser();
  }, [router]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login-supabase");
    router.refresh();
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-white">Chargement du tableau de bord...</div>;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-8 shadow-xl text-center space-y-4">
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <p className="text-sm text-zinc-400">Bienvenue, <span className="text-white font-semibold">{user?.email}</span> !</p>

        <div className="pt-4 flex flex-col gap-2">
          <Link href="/supabase-test" className="w-full rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800 transition-colors text-center">
            Retour au test Supabase Auth
          </Link>
          <button
            onClick={handleSignOut}
            className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-500 transition-colors"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    </div>
  );
}
