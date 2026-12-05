import Link from "next/link";
import type { Channel } from "@/lib/catalog";

export default function ChannelCard({ channel }: { channel: Channel }) {
  return (
    <Link
      href={`/watch/${encodeURIComponent(channel.id)}`}
      className="group flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 transition hover:border-brand-500 hover:bg-zinc-800/60"
    >
      <div className="flex h-20 items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
        {channel.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={channel.logo} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
        ) : (
          <span className="text-2xl font-bold text-zinc-600">{channel.name.slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{channel.name}</p>
        {channel.group && <p className="truncate text-xs text-zinc-500">{channel.group}</p>}
      </div>
    </Link>
  );
}
