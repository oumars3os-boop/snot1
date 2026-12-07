import Link from "next/link";

// Recherche + filtre par groupe : simple formulaire GET (aucun JavaScript requis, résultats filtrés en base).
export default function CatalogFilters({ action, q, group, groups, placeholder }: { action: string; q: string; group: string; groups: string[]; placeholder: string }) {
  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand-500";
  return (
    <form action={action} method="get" className="mb-4 flex flex-col gap-2 sm:flex-row">
      <input name="q" defaultValue={q} placeholder={placeholder} className={input} />
      <select name="group" defaultValue={group} className={input + " sm:max-w-xs"}>
        <option value="">Toutes les catégories</option>
        {groups.map((g) => <option key={g} value={g}>{g}</option>)}
      </select>
      <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500">Rechercher</button>
      {(q || group) && <Link href={action} className="rounded-lg border border-zinc-700 px-4 py-2 text-center text-sm text-zinc-300 hover:bg-zinc-900">Effacer</Link>}
    </form>
  );
}
