import { groupWords, srt, drawCaption } from "./captions.js";

const $ = id => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), ctx = overlay.getContext("2d");
let file = null, url = null, cues = [], worker = null, busy = false, job = 0, mode = null;
let recorder = null, exportCancelled = false, audioGraph = null, frame = 0;
let exportStream = null, exportResolve = null, exportReject = null;

function status(text, fraction = null, moving = false) {
  $("status").textContent = text;
  $("progress").parentElement.classList.toggle("indeterminate", moving);
  $("progress").style.width = (fraction === null ? 0 : Math.max(0, Math.min(1, fraction)) * 100) + "%";
}
function controls() {
  const ready = !!file && Number.isFinite(video.duration) && video.videoWidth > 0;
  $("generate").disabled = !ready || busy;
  $("cancel").disabled = !busy;
  $("file").disabled = busy;
  $("open").disabled = busy;
  $("language").disabled = busy;
  $("size").disabled = busy;
  $("position").disabled = busy;
  $("add").disabled = !ready || busy;
  $("srt").disabled = $("export").disabled = !cues.length || busy;
  for (const el of $("lines").querySelectorAll("input,textarea,button")) el.disabled = busy;
}
function setBusy(value) {
  busy = value;
  video.controls = !value;
  controls();
}
function clock(t) {
  if (!Number.isFinite(t)) return "0:00";
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}
function loadFile(next) {
  if (!next || busy) return;
  if (!next.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(next.name)) {
    status("Choose a video file."); return;
  }
  video.pause();
  if (url) URL.revokeObjectURL(url);
  file = next; cues = []; url = URL.createObjectURL(next);
  $("filename").textContent = next.name;
  $("duration").textContent = "";
  $("empty").hidden = true; $("stage").hidden = false;
  video.src = url;
  renderLines(); controls();
  status("Loading video metadata…", null, true);
}
$("open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", e => { loadFile(e.target.files[0]); e.target.value = ""; });
for (const event of ["dragenter", "dragover", "dragleave", "drop"]) {
  $("dropzone").addEventListener(event, e => {
    e.preventDefault(); e.stopPropagation();
    $("dropzone").classList.toggle("drag", event === "dragenter" || event === "dragover");
    if (event === "drop") loadFile(e.dataTransfer.files[0]);
  });
}
video.addEventListener("loadedmetadata", () => {
  if (!video.videoWidth || !Number.isFinite(video.duration)) {
    status("This video format could not be read."); return;
  }
  overlay.width = video.videoWidth; overlay.height = video.videoHeight;
  const aspect = video.videoWidth / video.videoHeight;
  $("stage").style.width = `min(100%, ${58 * aspect}vh)`;
  $("stage").style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  $("duration").textContent = clock(video.duration);
  status("Video ready. Generate captions or add a line manually.", 1);
  controls(); paint();
});
video.addEventListener("error", () => {
  status("This browser cannot decode the video. Try an H.264 MP4 or WebM.");
  $("generate").disabled = true;
});
function active(time) {
  return cues.find(c => c.text.trim() && time >= c.start && time < c.end);
}
function paint() {
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const cue = active(video.currentTime);
  if (cue) drawCaption(ctx, cue.text, overlay.width, overlay.height, $("size").value, $("position").value);
}
function previewLoop() {
  paint();
  if (!video.paused && !video.ended) frame = requestAnimationFrame(previewLoop);
}
video.addEventListener("play", () => { cancelAnimationFrame(frame); previewLoop(); });
for (const name of ["seeked", "timeupdate", "pause"]) video.addEventListener(name, paint);
for (const id of ["size", "position"]) $(id).addEventListener("change", paint);

function renderLines() {
  const list = $("lines"); list.replaceChildren();
  $("count").textContent = cues.length + (cues.length === 1 ? " line" : " lines");
  if (!cues.length) {
    const p = document.createElement("p"); p.className = "empty-lines";
    p.textContent = "Generated captions will appear here. You can edit their text and timing.";
    list.append(p);
  }
  cues.forEach((cue, index) => {
    const card = document.createElement("div"); card.className = "cue";
    const times = document.createElement("div"); times.className = "cue-times";
    const label = document.createElement("strong"); label.textContent = "#" + (index + 1);
    times.append(label);
    for (const key of ["start", "end"]) {
      const input = document.createElement("input"); input.type = "number"; input.min = "0";
      input.max = String(video.duration || 0); input.step = ".1";
      input.value = cue[key].toFixed(2); input.setAttribute("aria-label", key + " seconds");
      input.addEventListener("change", () => {
        const n = Number(input.value);
        if (!Number.isFinite(n) || n < 0 || n > video.duration || (key === "start" ? n >= cue.end : n <= cue.start)) {
          input.value = cue[key].toFixed(2); status("Enter a valid start and end time."); return;
        }
        cue[key] = n; video.currentTime = cue.start; paint();
      });
      times.append(input);
    }
    const text = document.createElement("textarea"); text.value = cue.text;
    text.setAttribute("aria-label", "Caption text " + (index + 1));
    text.addEventListener("input", () => { cue.text = text.value; paint(); });
    const actions = document.createElement("div"); actions.className = "cue-actions";
    for (const [title, fn] of [
      ["Preview", () => { video.pause(); video.currentTime = cue.start; paint(); }],
      ["Delete", () => { cues.splice(index, 1); renderLines(); paint(); }]
    ]) {
      const b = document.createElement("button"); b.className = "text-button"; b.textContent = title;
      b.addEventListener("click", fn); actions.append(b);
    }
    card.append(times, text, actions); list.append(card);
  });
  controls();
}
$("add").addEventListener("click", () => {
  const start = Math.min(video.currentTime, Math.max(0, video.duration - .1));
  cues.push({ start, end: Math.min(video.duration, start + 3), text: "New caption" });
  cues.sort((a,b) => a.start - b.start); renderLines(); paint();
});

async function decodeAudio(selected) {
  const audio = new AudioContext();
  try {
    const decoded = await audio.decodeAudioData(await selected.arrayBuffer());
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const source = offline.createBufferSource(); source.buffer = decoded; source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0).slice();
  } finally { await audio.close(); }
}
$("generate").addEventListener("click", async () => {
  if (!file || busy) return;
  const id = ++job;
  mode = "generate";
  video.pause(); setBusy(true);
  status("Reading the video's audio…", null, true);
  try {
    const audio = await decodeAudio(file);
    if (id !== job) return;
    if (audio.length < 1600) throw new Error("The audio is too short.");
    status("Loading speech tools and model…", null, true);
    if (!worker) worker = new Worker(new URL("./transcribe.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      if (id !== job) return;
      if (data.type === "status") status(data.text, null, true);
      if (data.type === "download") status(
        `Downloading model · ${(data.loaded / 1048576).toFixed(1)} / ${(data.total / 1048576).toFixed(1)} MB`,
        data.total ? data.loaded / data.total : null, !data.total);
      if (data.type === "progress") status("Transcribing narration…", data.value);
      if (data.type === "done") {
        cues = groupWords(data.words, video.duration);
        renderLines(); paint(); mode = null; setBusy(false);
        status(cues.length ? `Generated ${cues.length} caption lines. Review them before exporting.` : "No speech detected. Try another language.", 1);
      }
      if (data.type === "error") fail(data.text, id);
    };
    worker.onerror = e => fail(e.message || "Speech worker failed to load.", id);
    worker.postMessage({ type: "transcribe", audio, language: $("language").value }, [audio.buffer]);
  } catch (e) { fail(e.message || "Could not decode the video audio.", id); }
});
function fail(message, id) {
  if (id !== job) return;
  if (worker) { worker.terminate(); worker = null; }
  mode = null;
  setBusy(false);
  status("Could not generate captions: " + message + " Try an MP4 with AAC audio or check the model connection.");
}
function download(blob, name) {
  const href = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = href; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
function base() { return (file?.name || "video").replace(/\.[^.]+$/, ""); }
$("srt").addEventListener("click", () => {
  download(new Blob(["\uFEFF", srt(cues)], { type: "text/plain;charset=utf-8" }), base() + ".srt");
  status("SRT download ready.", 1);
});

const mimeTypes = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const mime = typeof MediaRecorder !== "undefined" ? mimeTypes.find(t => MediaRecorder.isTypeSupported(t)) : null;
const extension = mime?.startsWith("video/mp4") ? "mp4" : "webm";
$("format-note").textContent = mime ? `Exports ${extension.toUpperCase()} in real time. Keep this tab open.` : "Video export is unavailable in this browser. Try Chrome or Edge.";
if (!mime) $("export").title = "MediaRecorder is unavailable";
function seekToStart() {
  if (video.currentTime < .01) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { video.removeEventListener("seeked", done); reject(new Error("Could not seek to the beginning.")); }, 10000);
    function done() { clearTimeout(timer); resolve(); }
    video.addEventListener("seeked", done, { once: true }); video.currentTime = 0;
  });
}
async function getAudioGraph() {
  if (!audioGraph) {
    const ac = new AudioContext();
    const source = ac.createMediaElementSource(video);
    const destination = ac.createMediaStreamDestination();
    source.connect(ac.destination); source.connect(destination);
    audioGraph = { ac, destination };
  }
  await audioGraph.ac.resume();
  return audioGraph;
}
$("export").addEventListener("click", async () => {
  if (!file || !cues.length || busy) return;
  if (!mime || !HTMLCanvasElement.prototype.captureStream) {
    status("Export is unavailable in this browser. Try Chrome or Edge."); return;
  }
  mode = "export"; setBusy(true); video.pause(); exportCancelled = false;
  status("Preparing video export…", null, true);
  try {
    const graph = await getAudioGraph();
    await seekToStart();
    if (exportCancelled) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const pen = canvas.getContext("2d");
    function draw() {
      pen.drawImage(video, 0, 0, canvas.width, canvas.height);
      const cue = active(video.currentTime);
      if (cue) drawCaption(pen, cue.text, canvas.width, canvas.height, $("size").value, $("position").value);
      status(`Exporting ${extension.toUpperCase()} · ${Math.round(video.currentTime / video.duration * 100)}%`, video.currentTime / video.duration);
      frame = requestAnimationFrame(draw);
    }
    const picture = canvas.captureStream(30);
    exportStream = new MediaStream([...picture.getVideoTracks(), ...graph.destination.stream.getAudioTracks()]);
    recorder = new MediaRecorder(exportStream, { mimeType: mime, videoBitsPerSecond: 8000000 });
    const chunks = [];
    const finished = new Promise((resolve, reject) => { exportResolve = resolve; exportReject = reject; });
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = e => exportReject(e.error || new Error("Recording failed."));
    recorder.onstop = () => exportResolve();
    const ended = () => { if (recorder?.state === "recording") recorder.stop(); };
    video.addEventListener("ended", ended, { once: true });
    try {
      draw(); recorder.start(1000); await video.play(); await finished;
      if (!exportCancelled && chunks.length) {
        const actual = recorder.mimeType || mime;
        const ext = actual.includes("mp4") ? "mp4" : "webm";
        download(new Blob(chunks, { type: actual }), base() + "-captioned." + ext);
        status(`${ext.toUpperCase()} exported. Your download is ready.`, 1);
        alert(`Export complete. Your captioned ${ext.toUpperCase()} is ready to download.`);
      } else status("Export cancelled.");
    } finally { video.removeEventListener("ended", ended); }
  } catch (e) { status("Export failed: " + (e.message || e)); }
  finally {
    cancelAnimationFrame(frame); video.pause();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    exportStream?.getVideoTracks().forEach(t => t.stop());
    recorder = null; exportStream = null; exportResolve = null; exportReject = null;
    mode = null; setBusy(false); paint();
  }
});
$("cancel").addEventListener("click", () => {
  if (mode === "export") {
    exportCancelled = true; video.pause();
    if (recorder?.state === "recording") recorder.stop();
    status("Stopping export…", null, true);
  } else if (busy) {
    ++job;
    if (worker) { worker.terminate(); worker = null; }
    mode = null; setBusy(false); status("Caption generation cancelled.");
  }
});
controls();
