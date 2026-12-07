"use client";
import { useState } from "react";

// Image avec repli (initiales) si elle ne charge pas ; chargement différé pour garder les listes rapides.
export default function SmartImg({ src, alt = "", fallback, className }: { src?: string; alt?: string; fallback: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className="px-2 text-center text-sm font-bold text-zinc-600">{fallback}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}
