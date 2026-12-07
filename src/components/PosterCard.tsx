import Link from "next/link";
import { imgSrc } from "@/lib/stream";
import SmartImg from "./SmartImg";

export default function PosterCard({ href, title, logo, meta }: { href: string; title: string; logo?: string; meta?: string }) {
  return (
    <Link href={href} className="group flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 transition hover:border-brand-500 hover:bg-zinc-800/60">
      <div className="flex aspect-[2/3] items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
        <SmartImg src={imgSrc(logo)} fallback={title} className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium" title={title}>{title}</p>
        {meta && <p className="truncate text-xs text-zinc-500">{meta}</p>}
      </div>
    </Link>
  );
}
