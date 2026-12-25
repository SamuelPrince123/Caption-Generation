// Render using a separate video element. The visible preview never plays.
export function waitForMedia(media, event, minimumReady, signal, timeout = 30000) {
  if (signal.aborted) return Promise.reject(new DOMException("Cancelled", "AbortError"));
  if (media.readyState >= minimumReady) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Video preparation timed out.")), timeout);
    const ready = () => finish();
    const error = () => finish(new Error("The browser could not decode this video."));
    const abort = () => finish(new DOMException("Cancelled", "AbortError"));
    function finish(err) {
      clearTimeout(timer);
      media.removeEventListener(event, ready);
      media.removeEventListener("error", error);
      signal.removeEventListener("abort", abort);
      if (err) reject(err); else resolve();
    }
    media.addEventListener(event, ready, { once: true });
    media.addEventListener("error", error, { once: true });
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function renderVideo({ url, mime, signal, paint, progress }) {
  const decoder = document.createElement("video");
  decoder.playsInline = true;
  decoder.preload = "auto";
  decoder.setAttribute("aria-hidden", "true");
  // Keep a tiny viewport element so browsers continue decoding video frames.
  decoder.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:0";
  document.body.append(decoder);
  let audio, stream, picture, recording, frame = 0, watchdog = 0;
  let abortRecording = () => {};
  try {
    // Route audio only into the recording stream, never to the speakers.
    audio = new AudioContext();
    const resumed = audio.resume();
    const source = audio.createMediaElementSource(decoder);
    const destination = audio.createMediaStreamDestination();
    source.connect(destination);
    decoder.src = url;
    decoder.load();
    await resumed;
    await waitForMedia(decoder, "loadeddata", 2, signal);
    if (!decoder.videoWidth || !Number.isFinite(decoder.duration) || decoder.duration <= 0) {
      throw new Error("Video dimensions or duration are unavailable.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = decoder.videoWidth;
    canvas.height = decoder.videoHeight;
    const pen = canvas.getContext("2d");
    if (!pen) throw new Error("Could not create the export canvas.");
    const draw = () => {
      pen.drawImage(decoder, 0, 0, canvas.width, canvas.height);
      paint(pen, decoder.currentTime, canvas.width, canvas.height);
    };
    draw();
    picture = canvas.captureStream(30);
    stream = new MediaStream([...picture.getVideoTracks(), ...destination.stream.getAudioTracks()]);
    recording = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
    const chunks = [];
    let renderError = null;
    const finished = new Promise((resolve, reject) => {
      recording.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recording.onerror = e => reject(e.error || new Error("Video recording failed."));
      recording.onstop = resolve;
    });
    // Attach a handler immediately in case recording fails during play().
    finished.catch(() => {});
    const stop = () => { if (recording.state === "recording") recording.stop(); };
    abortRecording = () => { decoder.pause(); stop(); };
    signal.addEventListener("abort", abortRecording, { once: true });
    decoder.addEventListener("ended", stop, { once: true });
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    recording.start(1000);
    await decoder.play();
    let lastTime = -1, lastAdvance = performance.now();
    const tick = () => {
      if (signal.aborted || decoder.ended || recording.state !== "recording") return;
      try {
        if (decoder.readyState >= 2) draw();
        progress(decoder.currentTime, decoder.duration);
        frame = requestAnimationFrame(tick);
      } catch (e) { renderError = e; stop(); }
    };
    tick();
    watchdog = setInterval(() => {
      if (decoder.currentTime > lastTime + .01) {
        lastTime = decoder.currentTime; lastAdvance = performance.now();
      } else if (performance.now() - lastAdvance > 30000) {
        renderError = new Error("Video rendering stopped advancing. Try a smaller video and keep the tab visible.");
        stop();
      }
    }, 1000);
    await finished;
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (renderError) throw renderError;
    if (!chunks.length) throw new Error("The browser produced an empty recording.");
    const type = recording.mimeType || mime;
    return new Blob(chunks, { type });
  } finally {
    signal.removeEventListener("abort", abortRecording);
    cancelAnimationFrame(frame);
    clearInterval(watchdog);
    decoder.pause();
    if (recording && recording.state !== "inactive") recording.stop();
    stream?.getTracks().forEach(track => track.stop());
    picture?.getTracks().forEach(track => track.stop());
    decoder.removeAttribute("src"); decoder.load(); decoder.remove();
    if (audio && audio.state !== "closed") await audio.close().catch(() => {});
  }
}
