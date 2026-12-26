// Réserve côté serveur : lit le flux du fournisseur en avance et se reconnecte s'il coupe.

export interface BufferOptions {
  length: number | null; // taille annoncée (films), null si inconnue
  live: boolean; // direct continu : une fin de flux est toujours une coupure
  reopen: (received: number) => Promise<Response | null>; // reprend après `received` octets
  signal?: AbortSignal;
  bufferBytes?: number;
  stallMs?: number; // sans donnée pendant ce temps : on se reconnecte
  maxRetries?: number; // échecs de suite avant d'abandonner
  waitMs?: number;
}

// Mémoire totale réservée aux réserves, partagée entre les lectures en cours (1 à 8 Mo chacune).
const TOTAL_BYTES = Number(process.env.STREAM_BUFFER_TOTAL_MB ?? 128) * 1024 * 1024;
const MB = 1024 * 1024;
let viewers = 0;
const share = () => Math.max(MB, Math.min(8 * MB, Math.floor(TOTAL_BYTES / (viewers + 1))));

export function bufferedStream(first: ReadableStream<Uint8Array>, o: BufferOptions): ReadableStream<Uint8Array> {
  const { bufferBytes = share(), stallMs = 15000, maxRetries = 5, waitMs = 1000 } = o;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = first.getReader();
  let received = 0;
  let failures = 0;
  let stopped = false;
  viewers++;
  let released = false;
  const release = () => {
    if (!released) { released = true; viewers--; }
  };

  const drop = () => {
    void reader?.cancel().catch(() => {});
    reader = null;
  };

  async function readChunk() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        reader!.read(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("flux figé")), stallMs); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  return new ReadableStream<Uint8Array>(
    {
      // Appelé tant que la réserve n'est pas pleine, même si le spectateur est en pause.
      async pull(controller) {
        while (!stopped) {
          if (reader) {
            try {
              const { done, value } = await readChunk();
              if (stopped) return;
              if (!done) {
                received += value.byteLength;
                failures = 0;
                controller.enqueue(value);
                return;
              }
              const complete = !o.live && (o.length === null || received >= o.length);
              if (complete) { release(); return controller.close(); }
            } catch {
              if (stopped) return;
            }
            drop();
          }
          // Coupure : reconnexion.
          if (o.signal?.aborted || ++failures > maxRetries || (!o.live && o.length === null)) {
            release();
            return controller.error(new Error("Flux interrompu"));
          }
          await new Promise((resolve) => setTimeout(resolve, waitMs * failures));
          if (stopped) return;
          const next = await o.reopen(received).catch(() => null);
          if (stopped) return void next?.body?.cancel().catch(() => {});
          reader = next?.body?.getReader() ?? null;
        }
      },
      cancel() {
        stopped = true;
        release();
        drop();
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: bufferBytes }),
  );
}
