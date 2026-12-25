export function groupWords(words, duration) {
  const cues = [];
  let bucket = [];
  function flush() {
    if (!bucket.length) return;
    cues.push({
      start: Math.max(0, bucket[0].start),
      end: Math.min(duration, Math.max(bucket.at(-1).end, bucket[0].start + .15)),
      text: bucket.map(w => w.text).join(" ")
    });
    bucket = [];
  }
  for (const word of words) {
    if (!word.text.trim() || word.start >= duration) continue;
    if (bucket.length && word.start - bucket.at(-1).end > .6) flush();
    bucket.push(word);
    const text = bucket.map(w => w.text).join(" ");
    if (bucket.length >= 8 || text.length >= 42 || word.end - bucket[0].start >= 4.2 ||
        (bucket.length >= 2 && /[.!?।]$/.test(word.text))) flush();
  }
  flush();
  return cues;
}

export function stamp(seconds) {
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const pad = (n, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function srt(cues) {
  return cues.filter(c => c.text.trim() && c.end > c.start)
    .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text.trim()}\n`).join("\n");
}

function wrap(ctx, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// The same renderer is used for the preview and the exported video.
export function drawCaption(ctx, text, width, height, size = "Medium", position = "Bottom") {
  if (!text || !width || !height) return;
  const font = Math.max(12, Math.round(height * ({ Small: .046, Medium: .064, Large: .084 }[size] || .064)));
  ctx.save();
  ctx.font = `700 ${font}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const lines = wrap(ctx, text, width * .86);
  const lineHeight = font * 1.22;
  const block = lines.length * lineHeight;
  let top = position === "Top" ? height * .08 : position === "Middle" ? (height - block) / 2 : height * .92 - block;
  top = Math.max(0, top);
  lines.forEach((line, i) => {
    const y = top + lineHeight * (i + .5);
    ctx.lineWidth = Math.max(2, font * .15);
    ctx.strokeStyle = "rgba(15,15,20,.95)";
    ctx.shadowColor = "rgba(0,0,0,.65)";
    ctx.shadowBlur = font * .07;
    ctx.shadowOffsetY = font * .05;
    ctx.strokeText(line, width / 2, y, width * .88);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line, width / 2, y, width * .88);
  });
  ctx.restore();
}
