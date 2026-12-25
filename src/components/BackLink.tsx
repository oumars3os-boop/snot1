"use client";

import { useRouter } from "next/navigation";
import { goBack } from "@/lib/navBack";

export default function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <button type="button" onClick={() => goBack(router, href)} className="mb-4 inline-block text-sm text-zinc-400 hover:text-zinc-100">
      {children}
    </button>
  );
}
