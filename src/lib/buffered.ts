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

export function bufferedStream(first: ReadableStream<Uint8Array>, o: BufferOptions): ReadableStream<Uint8Array> {
  const { bufferBytes = 8 * 1024 * 1024, stallMs = 15000, maxRetries = 5, waitMs = 1000 } = o;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = first.getReader();
  let received = 0;
  let failures = 0;
  let stopped = false;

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
              if (complete) return controller.close();
            } catch {
              if (stopped) return;
            }
            drop();
          }
          // Coupure : reconnexion.
          if (o.signal?.aborted || ++failures > maxRetries || (!o.live && o.length === null)) {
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
        drop();
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: bufferBytes }),
  );
}
