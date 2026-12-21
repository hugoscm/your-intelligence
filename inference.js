import { ContextOverflowError, cancel, close, completion, loadModel, mountBrowserFile } from './runtime/qvac/sdk.js';

let modelId;
let cpuOnly = false;

// A stopped or stalled worker need not respond before the user gets their draft back.
async function waitFor(result, signal, timeout, requestId) {
  let timer, stop;
  const interrupted = new Promise((_, reject) => {
    stop = () => {
      if (requestId) cancel({ requestId }).catch(() => {});
      reject(signal.reason ?? new Error('Local inference timed out.'));
    };
    signal.addEventListener('abort', stop, { once: true });
    timer = setTimeout(stop, timeout);
  });
  try {
    return await Promise.race([result, interrupted]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

async function generate(weights, history, report, signal) {
  if (!modelId) {
    report(cpuOnly ? 'Retrying on CPU…' : 'Starting QVAC…');
    const file = new File([weights], 'LFM2.5-350M-Q4_K_M.gguf');
    const modelSrc = await waitFor(mountBrowserFile(file), signal, 180000);
    const load = loadModel({
      modelSrc, modelType: 'llamacpp-completion',
      modelConfig: { ctxSize: 1024, ...(cpuOnly && { device: 'cpu' }) },
    });
    modelId = await waitFor(load, signal, 180000, load.requestId);
  }
  report('Writing a reply…');
  const run = completion({
    modelId, history, stream: true,
    generationParams: { predict: 96, temperature: 0 },
  });
  const result = await waitFor(run.final, signal, 600000, run.requestId);
  const answer = result.contentText.trim();
  if (!answer) throw new Error('The model returned an empty reply. Try rephrasing your message.');
  const backend = result.stats?.backendDevice?.toUpperCase() ?? 'Auto';
  if (backend === 'CPU') cpuOnly = true;
  return { answer, backend };
}

export async function reply(weights, history, report, signal) {
  for (;;) {
    signal.throwIfAborted();
    try {
      return await generate(weights, history, report, signal);
    } catch (error) {
      if (error instanceof ContextOverflowError) {
        throw new Error('This chat exceeds the 1,024-token context. Clear the chat or shorten your message.');
      }
      // A cancelled completion leaves the model usable. A failed load or a
      // crashed worker needs a fresh mount, including for the single CPU retry.
      if (signal.aborted && modelId) throw error;
      modelId = undefined;
      const shutdown = close();
      if (signal.aborted) {
        shutdown.catch(() => {});
        throw error;
      }
      await shutdown;
      if (cpuOnly) throw error;
      cpuOnly = true;
    }
  }
}
