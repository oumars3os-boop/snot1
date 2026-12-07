import Link from "next/link";

export default function Pagination({ basePath, q, group, page, pages }: { basePath: string; q: string; group: string; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (group) sp.set("group", group);
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const btn = "rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900";
  const off = "rounded-lg border border-zinc-800 px-4 py-2 text-sm text-zinc-600";
  return (
    <nav className="mt-6 flex items-center justify-center gap-3">
      {page > 1 ? <Link href={href(page - 1)} className={btn}>← Précédent</Link> : <span className={off}>← Précédent</span>}
      <span className="text-sm text-zinc-400">Page {page} / {pages}</span>
      {page < pages ? <Link href={href(page + 1)} className={btn}>Suivant →</Link> : <span className={off}>Suivant →</span>}
    </nav>
  );
}
