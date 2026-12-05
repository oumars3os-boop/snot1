import Link from "next/link";

export default function PosterCard({ href, title, logo, meta }: { href: string; title: string; logo?: string; meta?: string }) {
  return (
    <Link href={href} className="group flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 transition hover:border-brand-500 hover:bg-zinc-800/60">
      <div className="flex aspect-[2/3] items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="px-2 text-center text-sm font-bold text-zinc-600">{title}</span>
        )}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{title}</p>
        {meta && <p className="truncate text-xs text-zinc-500">{meta}</p>}
      </div>
    </Link>
  );
}
