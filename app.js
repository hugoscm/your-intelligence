import { acquireModel } from './model.js';
import { reply } from './inference.js';

const byId = id => document.getElementById(id);
const draft = byId('draft');
const history = byId('history');
const turns = [];
let weights, download, pending;

const supported = window.isSecureContext && typeof Worker === 'function'
  && typeof WebAssembly === 'object' && typeof navigator.storage?.getDirectory === 'function'
  && typeof navigator.locks?.request === 'function';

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

async function runTurn(content) {
  const controller = new AbortController();
  pending = controller;
  const element = append('user', content);
  draft.value = '';
  controls();
  try {
    const user = { role: 'user', content };
    const { answer, backend } = await reply(weights, [...turns, user], status, controller.signal);
    byId('backend').textContent = backend;
    append('assistant', answer);
    turns.push(user, { role: 'assistant', content: answer });
    status('Model ready.');
  } catch (error) {
    draft.value = content;
    element.remove();
    byId('empty').hidden = turns.length > 0;
    if (controller.signal.aborted) status('Reply stopped.');
    else status(error.message, true);
  } finally {
    pending = undefined;
    controls();
    draft.focus();
  }
}

byId('composer').addEventListener('submit', event => {
  event.preventDefault();
  const content = draft.value.trim();
  if (!content || !weights || pending || download) return;
  runTurn(content);
});

byId('stop').onclick = () => {
  if (download) {
    download.abort();
    status('Model loading stopped.');
  } else if (pending) {
    status('Stopping reply…');
    pending.abort();
  }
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
  ? 'Use a browser with WebAssembly, module workers, private file storage (OPFS) and Web Locks.'
  : 'Open this page over HTTPS or localhost to load the model.', true);
controls();
