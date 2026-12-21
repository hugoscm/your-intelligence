Build a small, runnable project that lets someone chat with a GGUF language model entirely in their browser. Start from an empty directory, write the app yourself, and choose your own name and interface. Work from upstream documentation and dependencies. Do not fetch or copy an existing browser inference demo.

Use the [QVAC SDK for browsers](https://docs.qvac.tether.io/sdk/browser) for local inference. Bundle `@qvac/sdk@0.27.0` with Vite in production mode and set the worker format to ES modules. Serve the SDK, its dedicated worker, and both WebAssembly variants locally. Keep the chat history in memory in the tab.

Use the same model for download, cache reuse, and local file import. Accept a file from disk only if its contents match the pinned weights. Check the byte count and SHA-256 on all three paths before passing weights to the worker. [Pinned model file](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-Q4_K_M.gguf)

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `LFM2.5-350M-Q4_K_M.gguf` | 229312224 | `7e6f72643caafc9a68256686638c4d7916f2cec76d1df478d4c3ddcd95a6aed4` |

Serve the app on localhost or HTTPS. Check for WebAssembly, workers, OPFS and Web Locks, and explain any missing prerequisites. Use `mountBrowserFile` with a verified File, then `loadModel` with model type `llamacpp-completion`. Reuse the model across turns. Let QVAC use WebGPU with `shader-f16` where available and the CPU otherwise.

Provide multi-turn chat with `completion`, request cancellation with `cancel`, and clearing. If a GPU load or reply fails, close the SDK, remount the file and retry once on CPU with the same history. Show the backend from the completion statistics and keep a single copy of each turn.

Use this architecture.

```mermaid
flowchart TD
    Localhost["Local web server"] -->|Serves browser app| Chat
    HuggingFace["Hugging Face"] -->|Downloads weights when needed| Model
    GGUF["Local GGUF file"] --> Model

    subgraph Browser["Inside the browser"]
        Chat["Chat tab"] -->|Message and history| Worker["QVAC SDK worker"]
        Model["Load and verify model weights"] -->|Verified weights| Worker
        Worker <-->|Local inference| Fabric["QVAC Fabric WebAssembly"]
        Fabric --> GPU["WebGPU"]
        Fabric --> CPU["CPU fallback"]
        Worker -->|Reply| Chat
    end
```

Include upstream notices and a short README explaining how to run the app locally and which browser features it needs.

## Verify the build

- Open the app on localhost. Chrome 159 on Apple silicon macOS is a known working browser and hardware combination for both backends. Record the browser version, OS, and hardware actually tested.
- Download the model once, reload the page, and confirm the cached weights load without a second model download. Import a matching local file and confirm a changed file of the same size fails verification.
- With WebGPU disabled, send a prompt and confirm the app automatically returns a real CPU reply. Where a hardware adapter is available, enable WebGPU and confirm a nonempty reply **and** a GPU backend in the SDK completion statistics.
- Exercise a GPU failure during generation. Confirm the same pending prompt completes on CPU without resubmission or a duplicated turn. Also try a follow-up that uses an earlier message, stop a reply, and clear the conversation.
- Report the observed results and identify any checks you could not run.
