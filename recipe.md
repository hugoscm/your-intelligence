Build a small, runnable project that lets someone chat with a GGUF language model entirely in their browser. Start from an empty directory, write the app yourself, and choose your own name and interface. Work from upstream documentation and dependencies. Do not fetch or copy an existing browser inference demo.

Use native browser APIs and a dedicated worker to run [QVAC Fabric's llama-server](https://github.com/tetherto/qvac-fabric-llm.cpp) inside an ARM64 [Unkernel](https://github.com/pithings/unkernel) guest. Try Vulkan over WebGPU using Unkernel's Debian guest image, and fall back automatically to a CPU-only guest. Keep the inference API and chat history on-device. Research the pinned components and derive the build flags, guest setup, and API calls yourself.

Use Unkernel `0.2.0-261128-df6d726` for the browser SDK and Debian image. Build the CPU server from Fabric commit `9bc53fb4203230f13fa240012c955cde5f33ff15`. Pair the GPU server built from tag `v12032.2.0` with the Vulkan backend from `@qvac/fabric-linux-arm64@0.34.0`.

Use the same model for download, cache reuse, and local file import. Accept a file from disk only if its contents match the pinned weights. Check the byte count and SHA-256 on all three paths before passing weights to the worker. [Pinned model file](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf)

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `LFM2.5-350M-Q4_K_M.gguf` | 229312224 | `7e6f72643caafc9a68256686638c4d7916f2cec76d1df478d4c3ddcd95a6aed4` |

Serve the app on localhost or HTTPS. Both backends need a dedicated worker and WebAssembly JavaScript Promise Integration (JSPI). Check for `WebAssembly.Suspending` and `WebAssembly.promising` before loading the model and explain any missing prerequisite in the interface. Only the GPU path needs a hardware WebGPU adapter.

Provide multi-turn chat, cancellation, and clearing. If GPU startup or generation fails, retry the pending turn automatically in a CPU guest with the same weights and history. Show which backend produced the reply and keep a single copy of the turn in the conversation.

Use this architecture.

```mermaid
flowchart TD
    Localhost["Local web server"] -->|Serves browser app| Chat
    HuggingFace["Hugging Face"] -->|Downloads weights when needed| Model
    GGUF["Local GGUF file"] --> Model

    subgraph Browser["Inside the browser"]
        Chat["Chat tab"] -->|Message and history| Worker["Browser worker"]
        Model["Load and verify model weights"] -->|Verified weights| Worker
        Worker <-->|Local inference| Fabric["QVAC Fabric in an Unkernel VM"]
        Fabric --> GPU["Vulkan over WebGPU"]
        Fabric --> CPU["CPU fallback"]
        Worker -->|Reply| Chat
    end
```

Include upstream notices and a short README explaining how to run the app locally and which browser features it needs.

## Verify the build

- Open the app on localhost. Chrome 158 on Apple silicon macOS is a known working browser and hardware combination for both backends. Record the browser version, OS, and hardware actually tested.
- Download the model once, reload the page, and confirm the cached weights load without a second model download. Import a matching local file and confirm a changed file of the same size fails verification.
- With WebGPU disabled, send a prompt and confirm the app automatically returns a real CPU reply. Where a hardware adapter is available, enable WebGPU and confirm a nonempty reply **and** an increase in GPU compute dispatches during that request.
- Exercise a GPU failure during generation. Confirm the same pending prompt completes on CPU without resubmission or a duplicated turn. Also try a follow-up that uses an earlier message, stop a reply, and clear the conversation.
- Report the observed results and identify any checks you could not run.
