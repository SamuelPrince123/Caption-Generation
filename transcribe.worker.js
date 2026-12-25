// Speech recognition runs in this browser worker. No video is uploaded.
let pipe = null;
let modelName = "";
const files = new Map();
const send = (type, data = {}) => self.postMessage({ type, ...data });

self.onmessage = async ({ data }) => {
  if (data.type !== "transcribe") return;
  try {
    const model = data.language === "english" ? "Xenova/whisper-tiny.en" : "Xenova/whisper-tiny";
    if (!pipe || modelName !== model) {
      send("status", { text: "Loading speech tools and model…" });
      const { pipeline, env } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1");
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      if (env.backends.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;
      if (pipe) { await pipe.dispose(); pipe = null; }
      files.clear();
      pipe = await pipeline("automatic-speech-recognition", model, {
        dtype: "q8",
        progress_callback: event => {
          if (event.status === "progress" && event.total) {
            files.set(event.file, { loaded: event.loaded, total: event.total });
          } else if (event.status === "done" && files.has(event.file)) {
            const f = files.get(event.file); f.loaded = f.total;
          } else return;
          const values = [...files.values()];
          const loaded = values.reduce((n, f) => n + f.loaded, 0);
          const total = values.reduce((n, f) => n + f.total, 0);
          send("download", { loaded, total });
        }
      });
      modelName = model;
    }
    send("status", { text: "Transcribing narration…" });
    const options = { return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5 };
    if (data.language !== "english") {
      options.task = "transcribe";
      if (data.language !== "auto") options.language = data.language;
    }
    // Process bounded windows so the interface receives real progress.
    const audio = data.audio;
    const rate = 16000, window = 30 * rate, stride = 25 * rate;
    const words = [];
    for (let start = 0; start < audio.length; start += stride) {
      const end = Math.min(start + window, audio.length);
      const result = await pipe(audio.slice(start, end), options);
      const base = start / rate;
      const first = start === 0 ? 0 : 2.5;
      const last = end === audio.length ? Infinity : 27.5;
      for (const chunk of result.chunks || []) {
        const a = chunk.timestamp?.[0];
        const b = chunk.timestamp?.[1] ?? a + .3;
        if (Number.isFinite(a) && a >= first && a < last && chunk.text.trim()) {
          words.push({ start: base + a, end: base + Math.max(a + .05, b), text: chunk.text.trim() });
        }
      }
      send("progress", { value: Math.min(1, end / audio.length) });
      if (end === audio.length) break;
    }
    send("done", { words });
  } catch (error) {
    send("error", { text: error?.message || String(error) });
  }
};
