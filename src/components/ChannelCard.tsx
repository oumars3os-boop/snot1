import Link from "next/link";
import type { ChannelLite } from "@/lib/catalog";
import { imgSrc } from "@/lib/stream";
import SmartImg from "./SmartImg";

export default function ChannelCard({ channel }: { channel: ChannelLite }) {
  return (
    <Link
      href={`/watch/${encodeURIComponent(channel.id)}`}
      className="group flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 transition hover:border-brand-500 hover:bg-zinc-800/60"
    >
      <div className="flex h-20 items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
        <SmartImg src={imgSrc(channel.logo)} fallback={channel.name.slice(0, 2).toUpperCase()} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{channel.name}</p>
        {channel.group && <p className="truncate text-xs text-zinc-500">{channel.group}</p>}
      </div>
    </Link>
  );
}
