import { acquireModel } from './model.js';

const byId = id => document.getElementById(id);
const draft = byId('draft');
const history = byId('history');
const turns = [];
let weights, worker, download, pending, timeout;
let backend = 'GPU';

const supported = window.isSecureContext && typeof Worker === 'function'
  && typeof globalThis.WebAssembly?.Suspending === 'function'
  && typeof globalThis.WebAssembly?.promising === 'function';

function status(message, error = false) {
  byId('status').textContent = message;
  byId('status').classList.toggle('error', error);
}

function controls() {
  const busy = Boolean(pending || download);
  for (const id of ['local', 'load']) {
    byId(id).disabled = !supported || busy;
    byId(id).hidden = Boolean(weights);
  }
  draft.disabled = !weights || busy;
  byId('send').disabled = draft.disabled || !draft.value.trim();
  byId('send').hidden = busy;
  byId('stop').hidden = !busy;
  byId('clear').disabled = busy || !turns.length;
}

async function load(file) {
  const controller = new AbortController();
  download = controller;
  controls();
  try {
    const blob = await acquireModel(file, message => {
      if (!controller.signal.aborted) status(message);
    }, controller.signal);
    if (!controller.signal.aborted) {
      weights = blob;
      status('Model ready.');
    }
  } catch (error) {
    if (!controller.signal.aborted) status(error.message, true);
  } finally {
    if (download === controller) download = undefined;
    byId('file').value = '';
    controls();
    if (weights) draft.focus();
  }
}

function append(role, content) {
  const turn = document.createElement('div');
  turn.className = 'turn';
  const label = document.createElement('strong');
  label.textContent = role === 'user' ? 'You' : 'LFM2.5';
  const message = document.createElement('p');
  message.textContent = content;
  turn.append(label, message);
  byId('empty').hidden = true;
  history.append(turn);
  history.scrollTop = history.scrollHeight;
  return turn;
}

function discardWorker() {
  worker?.terminate();
  worker = undefined;
  byId('backend').textContent = 'Auto';
}

function finish(error, stopped = false) {
  clearTimeout(timeout);
  if (!pending) return;
  if (error || stopped) {
    discardWorker();
    draft.value = pending.content;
    pending.element.remove();
    byId('empty').hidden = turns.length > 0;
    status(error || 'Reply stopped.', Boolean(error));
  } else {
    status('Model ready.');
  }
  pending = undefined;
  controls();
  draft.focus();
}

function handleFailure(message, requestError = false) {
  clearTimeout(timeout);
  if (!requestError && backend === 'GPU') {
    discardWorker();
    backend = 'CPU';
    status('GPU unavailable. Retrying on CPU…');
    runTurn();
    return;
  }
  finish(message);
}

function runTurn() {
  const content = pending.content;
  try {
    const starting = !worker;
    worker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const current = worker;
    worker.onerror = event => {
      if (worker === current) handleFailure(event.message || 'The browser could not run the inference worker.');
    };
    worker.onmessageerror = () => {
      if (worker === current) handleFailure('Could not read the inference result.');
    };
    worker.onmessage = ({ data }) => {
      if (worker !== current || !pending) return;
      if (data.status) {
        status(data.status);
        if (data.generating) {
          clearTimeout(timeout);
          timeout = setTimeout(() => handleFailure('Local generation timed out.'), 600000);
        }
        return;
      }
      if (data.error) { handleFailure(data.error, data.requestError); return; }
      byId('backend').textContent = data.backend;
      append('assistant', data.answer);
      turns.push({ role: 'user', content }, { role: 'assistant', content: data.answer });
      finish();
    };
    timeout = setTimeout(() => handleFailure('The inference worker timed out.'), 180000);
    worker.postMessage({ backend, messages: [...turns, { role: 'user', content }], weights: starting ? weights : undefined });
  } catch (error) { handleFailure(error.message); }
}

byId('composer').addEventListener('submit', event => {
  event.preventDefault();
  const content = draft.value.trim();
  if (!content || !weights || pending || download) return;
  pending = { content, element: append('user', content) };
  draft.value = '';
  controls();
  status('Starting reply…');
  runTurn();
});

byId('stop').onclick = () => {
  if (download) {
    download.abort();
    status('Model loading stopped.');
  } else { finish(null, true); }
};
byId('load').onclick = () => load();
byId('local').onclick = () => byId('file').click();
byId('file').onchange = event => {
  const file = event.target.files[0];
  if (file) load(file);
};
byId('clear').onclick = () => {
  turns.length = 0;
  history.querySelectorAll('.turn').forEach(turn => turn.remove());
  byId('empty').hidden = false;
  status('Chat cleared.');
  controls();
  draft.focus();
};
draft.oninput = controls;
draft.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    byId('composer').requestSubmit();
  }
};
if (!supported) status(window.isSecureContext
  ? 'This browser needs WebAssembly JSPI to run the model. Try a current version of Chrome, Edge, Firefox or Safari with JSPI support.'
  : 'Open this page over HTTPS or localhost to load the model.', true);
controls();
