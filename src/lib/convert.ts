import { PROVIDER_PROXY } from "@/lib/providerFetch";
import { IPTV_USER_AGENT } from "./userAgent";
import { spawn } from "child_process";

// Convertit un flux en direct vers un format unique : MPEG-TS, vidéo H.264, son AAC.
// La conversion consomme beaucoup de processeur : leur nombre simultané est limité.
const MAX = Math.max(1, Number(process.env.MAX_CONVERSIONS) || 2);
const START_TIMEOUT_MS = 12000;
let running = 0;

export async function convertStream(url: string, signal: AbortSignal): Promise<Response> {
  if (running >= MAX) return Response.json({ error: "Convertisseur occupé" }, { status: 503 });
  running++;

  const ff = spawn("ffmpeg", [
    "-nostdin", "-loglevel", "error",
    "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
    "-user_agent", IPTV_USER_AGENT,
    "-rw_timeout", "10000000",
    "-analyzeduration", "1000000", "-probesize", "1000000",
    "-i", url,
    "-map", "0:v:0?", "-map", "0:a:0?",
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
    "-vf", "scale=-2:'min(720,ih)'", "-pix_fmt", "yuv420p",
    "-g", "50", "-maxrate", "3000k", "-bufsize", "6000k",
    "-c:a", "aac", "-b:a", "128k", "-ac", "2",
    "-f", "mpegts", "pipe:1",
  ], {
    stdio: ["ignore", "pipe", "ignore"],
    env: PROVIDER_PROXY ? { ...process.env, http_proxy: PROVIDER_PROXY } : process.env,
  });

  let released = false;
  const stop = () => {
    if (!released) { released = true; running--; }
    ff.kill("SIGKILL");
  };
  ff.once("close", stop);
  ff.once("error", stop);
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();

  // On ne répond qu'une fois la première image convertie : sinon le lecteur attendrait sans fin.
  const first = await new Promise<Buffer | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), START_TIMEOUT_MS);
    const done = (chunk: Buffer | null) => { clearTimeout(timer); resolve(chunk); };
    ff.stdout.once("data", (chunk: Buffer) => { ff.stdout.pause(); done(chunk); });
    ff.once("close", () => done(null));
    ff.once("error", () => done(null));
  });
  if (!first) {
    stop();
    return Response.json({ error: "Conversion impossible" }, { status: 502 });
  }

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(first));
      ff.stdout.on("data", (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk));
        if ((controller.desiredSize ?? 1) <= 0) ff.stdout.pause();
      });
      ff.stdout.once("end", () => { try { controller.close(); } catch {} });
    },
    pull() { ff.stdout.resume(); },
    cancel() { stop(); },
  }, { highWaterMark: 32 });

  return new Response(body, {
    headers: { "Content-Type": "video/mp2t", "Cache-Control": "private, no-store, no-transform" },
  });
}
