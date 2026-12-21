# Your Intelligence

Version 0.2.0 runs [LFM2.5–350M](https://docs.liquid.ai/lfm/models/lfm2-350m) (229 MB) in your browser with the [QVAC SDK](https://docs.qvac.tether.io/sdk/browser).

Your messages and replies are private and stay in your tab, browser and device.

This is the standalone, text-only edition. **For the full version [try Your Intelligence on the web](https://hugoscm.com/tools/your-intelligence)**.

The goal of this repository is not to achieve practical usefulness but **to offer a very simple path for more people to discover they can run models locally on their devices**.

## Start your first chat

You can run the source with Python or use the ready-to-run launcher.

### Run the source with Python

Download the source from GitHub or make a shallow clone with `git clone --depth 1 https://github.com/hugoscm/your-intelligence.git`. Open a terminal in the folder containing `start.py`. Use this command on macOS or Linux.

```sh
python3 start.py
```

On Windows, run `py -3 start.py`. The launcher uses Python's standard library, so there are no packages to install.

The repository includes the browser runtime. You can start the app offline and use **Open model file** if you already have the matching weights.

### Run the release ZIP

**[Download Your Intelligence](https://github.com/hugoscm/your-intelligence/releases/latest/download/your-intelligence.zip)** from the **Assets** section of the latest GitHub release. The ZIP includes the browser runtime and six launchers. The public release works without a GitHub account, Git, or Python.

1. **Extract the whole ZIP.** Keep the `launchers` folder next to `index.html`.
2. **Run the launcher for your computer.**

   | Computer | File in `launchers` | How to start |
   | --- | --- | --- |
   | Mac with Apple silicon | `macOS-Apple-Silicon` | Open Terminal in `launchers` and run `./macOS-Apple-Silicon`. |
   | Mac with an Intel processor | `macOS-Intel` | Open Terminal in `launchers` and run `./macOS-Intel`. |
   | Windows with an Intel or AMD processor | `Windows-x64.exe` | Double-click the file. |
   | Windows on ARM | `Windows-ARM64.exe` | Double-click the file. |
   | Linux on x86-64 | `Linux-x64` | Open a terminal in `launchers` and run `./Linux-x64`. |
   | Linux on ARM64 | `Linux-ARM64` | Open a terminal in `launchers` and run `./Linux-ARM64`. |

The launchers ship without a trusted code-signing certificate. If macOS blocks the launcher, see Apple's instructions for [opening an app from an unidentified developer](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unidentified-developer-mh40616/mac).

### Load the model and chat

1. **Open Local chat.** Keep the launcher running while you chat. If the page doesn't open automatically, visit [http://127.0.0.1:8000](http://127.0.0.1:8000/).
2. **Click Load model.** The app downloads the model from Hugging Face and checks the file. Wait until you see **Model ready.**
3. **Send a message.** In the **Message** box, try “What are three things I could pack for a picnic?” Press **Enter** or click **Send**. The first reply can take longer while the app starts up.

When you’re finished, close the tab and press **Ctrl+C** in the terminal. To use the app again, repeat your startup option. **Load model** reuses the saved download if you use the same local address and your browser has kept a copy.

## While you chat

- Press **Shift+Enter** to add a new line. Click **Stop** during a reply to get your message back so you can edit it.
- Ask a follow-up in the same tab. The model can use earlier messages in that chat. **Clear chat** or a page reload erases the conversation.
- Keep questions short. Each reply is limited to 96 tokens (small pieces of text). If the app says the chat exceeds 1,024 tokens, shorten your message or click **Clear chat** to start over.

## How it works

```mermaid
flowchart TD
    Launcher["Python or ZIP launcher"] -->|Serves app files on localhost| Chat
    HuggingFace["Hugging Face"] -->|Downloads weights when needed| Model

    subgraph Browser["Inside your browser"]
        Chat["Chat tab"] -->|Message and chat history| Worker["QVAC SDK worker"]
        Model["Load and verify model weights"] -->|Verified weights| Worker
        Worker <-->|Local inference| Fabric["QVAC Fabric WebAssembly · WebGPU or CPU"]
        Worker -->|Reply| Chat
    end
```

Before loading a file from Hugging Face, the browser cache or disk, the app verifies its size and SHA-256 checksum. On your first message, it mounts the verified file in the QVAC worker and loads it with `llamacpp-completion`. The app sends the conversation to that worker on each turn and shows the backend reported by the SDK after the reply.

## Compatibility

- Open the launcher's local address or use HTTPS. The browser needs WebAssembly, module workers, the Origin Private File System (OPFS) and Web Locks.
- GPU acceleration requires WebGPU with `shader-f16`. QVAC falls back to CPU when no compatible adapter is available. If the worker fails during a GPU reply, the app retries the same conversation once on CPU.

Tested in Chrome 159.0.8154.108 on Apple silicon running macOS 27.2.1. The SDK reported GPU with WebGPU enabled and CPU with WebGPU disabled.

## If you get stuck

| What you see | What to do |
| --- | --- |
| The browser can’t reach the page | Check that the launcher is still running, then open the address printed in the terminal. |
| The launcher says the port is in use | Run the same command with `--port 8001` at the end and open the new address. |
| **Load model** is disabled | Open the address printed by the launcher in a current browser with site storage enabled. See [Compatibility](#compatibility). |
| The model download fails | Download [LFM2.5-350M-Q4_K_M.gguf](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf), then click **Open model file** and choose that file. Keep it if you want to open it again after reloading. |
| The status says **Retrying on CPU** | Wait for the reply. The app tried your graphics chip (GPU) and switched to your main processor (CPU) automatically. |

## Rebuild the runtime

The checked-in files under `runtime/qvac/` let both launchers work without Node.js. To update the SDK bundle and notices, use Node.js 24.9+ with npm 10.9+ and run these commands from the project root.

```sh
npm ci --ignore-scripts
npm run build
python3 start.py
```

Vite builds the SDK and its worker as ES modules. Use the production bundle for testing because Vite's development server can move the SDK away from its worker. If an SDK upgrade changes the output filenames, update `launcher/assets.txt` for both launchers.

To build `dist/your-intelligence.zip` from the repository, install Go 1.27 and run `python3 scripts/package-release.py`.

## Source and licenses

- **App.** Your Intelligence’s own code is licensed under MIT. [MIT license](LICENSE)
- **Model.** The app downloads Liquid AI’s LFM2.5–350M Q4_K_M weights separately. The weights use the LFM Open License v1.0. [Model weights](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf) · [Model license](licenses/LFM-license.txt)
- **QVAC SDK.** The app bundles [@qvac/sdk 0.27.0](https://www.npmjs.com/package/@qvac/sdk/v/0.27.0) and [@qvac/llm-llamacpp 0.79.0](https://www.npmjs.com/package/@qvac/llm-llamacpp/v/0.79.0) under Apache 2.0. [License and notices](licenses/qvac/) · [JavaScript dependencies](licenses/qvac/dependencies.md)
- **WebAssembly.** The addon's [build manifest](licenses/qvac/build-manifest.json) identifies the Fabric 12429.2.0 sources and checksums for both engines. [Third-party licenses](licenses/qvac/web/)

[![Built with QVAC](https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-banner-dark-stars.svg)](https://github.com/tetherto/qvac)
