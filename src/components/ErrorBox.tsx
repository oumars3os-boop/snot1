export default function ErrorBox({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-5 text-sm">
      <p className="font-semibold text-red-300">{title}</p>
      <p className="mt-1 break-words text-red-200/80">{message}</p>
    </div>
  );
}
