export default function Loading() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center bg-zinc-950">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
      <span className="sr-only">Chargement…</span>
    </div>
  );
}
