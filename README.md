# Your Intelligence

Chat with a small AI on your own computer. You type a message, and your browser runs a [tiny model](https://docs.liquid.ai/lfm/models/lfm2-350m) (229 MB) to write a reply. 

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

On first startup, Python downloads and verifies the 78 MB Debian image used for GPU acceleration. It saves the image in `runtime/` and reuses it on later runs. If the download fails, the app opens with CPU fallback.

### Run the release ZIP

**[Download Your Intelligence](https://github.com/hugoscm/your-intelligence/releases/latest/download/your-intelligence.zip)** from the **Assets** section of the latest GitHub release. The ZIP already includes the Debian image. The public release works without a GitHub account, Git, or Python.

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
        Chat["Chat tab"] -->|Message and chat history| Worker["Browser worker"]
        Model["Load and verify model weights"] -->|Verified weights| Worker
        Worker <-->|Local inference| Fabric["QVAC Fabric in an Unkernel VM"]
        Worker -->|Reply| Chat
    end
```

The model loader can reuse cached weights or verify a GGUF file you open. The worker tries hardware GPU acceleration through WebGPU and falls back to the CPU if needed.

## Compatibility

Tested with the extracted release ZIP on an Apple silicon Mac running macOS 27.2.1. Each browser downloaded and verified the model and generated a local chat reply.

| Browser | Tested version | Backend verified |
| --- | --- | --- |
| Google Chrome | 158.0.8127.108 | GPU with default settings. CPU fallback also worked with WebGPU disabled. |
| Mozilla Firefox | 160.0.1 | GPU in a regular browser window. |
| Safari | 27.2 | CPU fallback. The inference worker could not obtain a usable hardware WebGPU adapter on this Mac. |

- The app must run from the launcher's local address or an HTTPS site. 
- Your browser needs Web Workers and WebAssembly JavaScript Promise Integration (JSPI), including `WebAssembly.Suspending` and `WebAssembly.promising`. 
- A usable hardware WebGPU adapter is required for GPU acceleration. 
- The app can fall back to CPU when GPU startup fails.

## If you get stuck

| What you see | What to do |
| --- | --- |
| The browser can’t reach the page | Check that the launcher is still running, then open the address printed in the terminal. |
| The launcher says the port is in use | Run the same command with `--port 8001` at the end and open the new address. |
| **Load model** is disabled and the page mentions HTTPS or JSPI | Open the address printed by the launcher in a browser with WebAssembly JSPI. See [Compatibility](#compatibility). |
| The model download fails | Download [LFM2.5-350M-Q4_K_M.gguf](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf), then click **Open model file** and choose that file. Keep it if you want to open it again after reloading. |
| The status says **Retrying on CPU** | Wait for the reply. The app tried your graphics chip (GPU) and switched to your main processor (CPU) automatically. |

## Source and licenses

- **App.** Your Intelligence’s own code is licensed under MIT. [MIT license](LICENSE)
- **Model.** The app downloads Liquid AI’s LFM2.5–350M Q4_K_M weights separately. The weights use the LFM Open License v1.0. [Model weights](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf) · [Model license](licenses/LFM-license.txt)
- **Bundled runtime.** The ZIP includes the software that runs the model in your browser and its third-party license notices. [Bundled notices](licenses/)


**Runtime sources and third-party licenses**

- **QVAC Fabric** runs inference on the CPU or GPU. Both inference servers are MIT-licensed. [CPU server source](https://github.com/tetherto/qvac-fabric-llm.cpp/tree/9bc53fb4203230f13fa240012c955cde5f33ff15) · [GPU server source](https://github.com/tetherto/qvac-fabric-llm.cpp/tree/v12032.2.0) · [MIT license](licenses/fabric-engine.txt)
  - The CPU server includes musl and GCC runtime components. The GCC components use GPLv3 with the GCC Runtime Library Exception. [musl notice](licenses/musl/COPYRIGHT) · [GPLv3](licenses/gcc/COPYING3) · [GCC exception](licenses/gcc/COPYING.RUNTIME)
  - The GPU server includes the QVAC ARM64 module 0.34.0 under Apache 2.0. [Published package](https://www.npmjs.com/package/@qvac/fabric-linux-arm64/v/0.34.0) · [Apache 2.0 license](licenses/fabric-module/LICENSE) · [Module notices](licenses/fabric-module/NOTICE)
  - The GPU bundle also includes the Vulkan loader and other libraries. [Vulkan loader notices](licenses/vulkan-loader.txt) · [Library notices](licenses/fabric-vendors/)
- **Unkernel** provides the browser SDK and the virtual machine. The SDK uses MIT. The kernel bundle includes Linux, BusyBox, and other software under their respective licenses. [Source and build scripts](https://github.com/pithings/unkernel/tree/v0.2.0-261128-df6d726) · [SDK license](licenses/unkernel/LICENSE-MIT) · [Kernel GPL terms](licenses/unkernel/LICENSE) · [Third-party notices](licenses/unkernel/THIRD-PARTY.md)
- **Debian** provides the Linux guest image for the GPU server. Its packages retain their upstream licenses. [Image build recipe](https://github.com/pithings/unkernel/tree/v0.2.0-261128-df6d726/guest/distro/debian) · [Debian source archive](https://snapshot.debian.org/) · [Bundled Debian notices](licenses/debian/)


[![Built with QVAC](https://raw.githubusercontent.com/tetherto/qvac/refs/heads/main/docs/branding/qvac-banner-dark-stars.svg)](https://github.com/tetherto/qvac)
