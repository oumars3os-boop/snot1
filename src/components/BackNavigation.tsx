"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { goBack, trackPath } from "@/lib/navBack";

// Bouton Retour de l'application Android : MainActivity appelle window.__handleBackPress().
// Le retour revient à l'écran précédent (voir navBack), sinon à l'écran parent.
export default function BackNavigation() {
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    trackPath(path);
    const w = window as typeof window & { __handleBackPress?: () => boolean; __closeModal?: () => void };
    w.__handleBackPress = () => {
      // Une fenêtre agrandie est ouverte : Retour la ferme d'abord.
      if (w.__closeModal) { w.__closeModal(); return true; }
      if (path === "/") return true; // déjà à l'accueil
      let target: string | null = null;
      if (path === "/live" || path === "/movies" || path === "/series") target = "/";
      else if (path.startsWith("/series/")) target = "/series";
      else if (path.startsWith("/watch/")) {
        let id = path.slice("/watch/".length);
        try { id = decodeURIComponent(id); } catch {}
        const [kind, playlist, serie] = id.split("::");
        target = kind === "movie" ? "/movies" : kind === "ep" ? `/series/${encodeURIComponent(`series::${playlist}::${serie}`)}` : "/";
      }
      if (!target) return false; // connexion, administration : comportement habituel
      goBack(router, target);
      return true;
    };
    return () => { delete w.__handleBackPress; };
  }, [path, router]);

  return null;
}
