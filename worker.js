// SPDX-License-Identifier: MIT
// Guest startup and transport adapted from Your Intelligence. See licenses/adapted-code-MIT.txt.
import { createKernel } from './runtime/sdk/web.mjs';

const endpoint = 'http://127.0.0.1:8080';
let kernel;
let cpuSampling = false;

async function readAsset(name) {
  const response = await fetch(new URL('./runtime/' + name, import.meta.url));
  if (!response.ok) throw new Error('Could not load ' + name + ' (HTTP ' + response.status + ').');
  return new Uint8Array(await response.arrayBuffer());
}

async function gpuDisk() {
  const bytes = await readAsset('vk-debian.erofs');
  return {
    size: bytes.length, readOnly: true,
    read(offset, views) {
      for (const view of views) {
        view.set(bytes.subarray(offset, offset + view.length));
        offset += view.length;
      }
    },
    write() { throw new Error('The system image is read-only.'); },
  };
}

async function checkAdapter() {
  const adapter = await navigator.gpu?.requestAdapter();
  const info = adapter?.info;
  const description = [info?.device, info?.description, info?.architecture].join(' ');
  if (!adapter || info?.isFallbackAdapter || adapter.isFallbackAdapter ||
      /swiftshader|llvmpipe|lavapipe|software rasterizer|microsoft basic render/i.test(description)) {
    throw new Error('No hardware WebGPU adapter available.');
  }
  if (/android/i.test(navigator.userAgent) && (!info?.vendor || /qualcomm/i.test(info.vendor))) {
    const { installAdrenoShaderWorkaround } = await import('./runtime/adreno.js');
    installAdrenoShaderWorkaround(() => { cpuSampling = true; });
  }
}

async function start(weights, gpu) {
  if (gpu) await checkAdapter();
  const [serverBytes, modelBytes, distro] = await Promise.all([
    readAsset(gpu ? 'llama-server-vulkan.tgz' : 'llama-server'),
    weights.arrayBuffer(),
    gpu ? gpuDisk() : undefined,
  ]);
  const vm = await createKernel({
    distro, vk: gpu, memoryMiB: gpu ? 1536 : 1152,
    mounts: { '/assets': { fs: { server: serverBytes, model: new Uint8Array(modelBytes) }, readOnly: true } },
  });
  const dir = '/tmp/fabric';
  const setup = await vm.exec('sh', ['-ec', [
    'mkdir -p /tmp/fabric && cd /tmp/fabric',
    gpu ? 'tar xzf /assets/server' : 'cp /assets/server llama-server && chmod +x llama-server && ip link set lo up',
    'cp /assets/model model.gguf',
  ].join('\n')]);
  if (setup.exitCode !== 0) throw new Error('Could not prepare the local engine.');
  const deviceArgs = gpu ? [
    '--device', 'Vulkan0', '--fit', 'off', '-ngl', '99',
    '--flash-attn', 'on', '--cache-type-k', 'tbq4_0', '--cache-type-v', 'pq4_0', '-b', '128', '-ub', '64',
  ] : ['-ngl', '0'];
  const server = await vm.spawn(dir + '/llama-server', [
    '-m', dir + '/model.gguf', '--alias', 'liquid', '--host', '127.0.0.1', '--port', '8080',
    ...deviceArgs, '-t', '1', '-np', '1', '-c', '1024', '--threads-http', '1',
  ], {
    pty: false, cwd: dir,
    env: gpu ? { LD_LIBRARY_PATH: dir, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/kw_icd.json' } : undefined,
  });
  server.stdout.pipeTo(new WritableStream()).catch(() => {});
  server.stderr.pipeTo(new WritableStream()).catch(() => {});
  let exited = false;
  server.ended.finally(() => { exited = true; }).catch(() => {});
  const deadline = performance.now() + 120000;
  while (!exited && performance.now() < deadline) {
    let ready;
    try {
      const health = await vm.fetch(endpoint + '/health', { signal: AbortSignal.timeout(5000) });
      ready = health.ok && (await health.json()).status === 'ok';
    } catch { /* The guest needs time to bind its loopback port. */ }
    if (ready) {
      if (gpu && vm.vk?.status.state !== 'ready') throw new Error('Vulkan initialization failed.');
      return vm;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('The local engine could not start. Check available memory and retry.');
}

self.onmessage = async ({ data }) => {
  const gpu = data.backend === 'GPU';
  try {
    if (!kernel) {
      self.postMessage({ status: 'Starting local ' + data.backend + ' engine…' });
      kernel = await start(data.weights, gpu);
    }
    self.postMessage({ generating: true, status: 'Writing a reply on ' + data.backend + '…' });
    const before = kernel.vk?.stats.renderer?.dispatches ?? 0;
    const response = await kernel.fetch(endpoint + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'liquid', messages: data.messages, max_tokens: 96, temperature: 0,
        ...(cpuSampling && { backend_sampling: false }),
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      const detail = body.error?.message ?? 'Local generation failed.';
      const error = response.status === 413 || /context|too long|exceed/i.test(detail)
        ? 'This chat exceeds the 1,024-token context. Clear the chat or shorten your message.' : detail;
      self.postMessage({ error, requestError: response.status >= 400 && response.status < 500 });
      return;
    }
    const dispatches = (kernel.vk?.stats.renderer?.dispatches ?? 0) - before;
    if (gpu && (dispatches <= 0 || kernel.vk.stats.losses)) throw new Error('GPU compute did not complete.');
    const answer = body.choices?.[0]?.message?.content?.trim();
    if (!answer) throw new Error('The model returned an empty reply. Try rephrasing your message.');
    self.postMessage({ answer, backend: data.backend, dispatches });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
