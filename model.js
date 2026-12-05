// Model identity from the MIT-licensed Your Intelligence installer.
const url = 'https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf';
const size = 229312224;
const sha256 = '7e6f72643caafc9a68256686638c4d7916f2cec76d1df478d4c3ddcd95a6aed4';
const cacheName = 'foss-browser-inference-model-v1';

async function verify(blob) {
  if (blob.size !== size) throw new Error('Choose the 229 MB LFM2.5-350M-Q4_K_M.gguf file.');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  if (Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') !== sha256) {
    throw new Error('The model checksum differs. Download the pinned GGUF file and try again.');
  }
}

async function readModel(response, signal, progress) {
  const reader = response.body.getReader();
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel);
  try {
    signal.throwIfAborted();
    const bytes = new Uint8Array(size);
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (value.byteLength > size - received) {
        cancel();
        throw new Error('Model exceeds the expected 229 MB. Try the matching GGUF file.');
      }
      bytes.set(value, received);
      received += value.byteLength;
      progress?.(received);
    }
    if (received !== size) throw new Error('Incomplete model file. Try loading it again.');
    return new Blob([bytes]);
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

export async function acquireModel(file, report, signal) {
  let cache;
  if (!file) {
    try {
      cache = await caches.open(cacheName);
      const cached = await cache.match(url);
      if (cached) {
        report('Checking saved model…');
        const blob = await readModel(cached, signal);
        await verify(blob);
        return blob;
      }
    } catch {
      signal.throwIfAborted();
      await cache?.delete(url).catch(() => {});
    }
  }
  signal.throwIfAborted();
  let blob = file;
  if (!blob) {
    report('Connecting to Hugging Face…');
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Model download failed (HTTP ' + response.status + '). Try again or open a model file.');
    blob = await readModel(response, signal, received => {
      report('Downloading model… ' + Math.floor(received / 1e6) + ' of 229 MB');
    });
  }
  report('Checking model file…');
  await verify(blob);
  signal.throwIfAborted();
  if (cache) await cache.put(url, new Response(blob)).catch(() => {});
  return blob;
}
