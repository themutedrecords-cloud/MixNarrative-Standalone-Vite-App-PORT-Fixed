import { Muxer, ArrayBufferTarget } from "mp4-muxer";

// ─── Text overlay ─────────────────────────────────────────────────────────────
export interface TextOverlay {
  enabled: boolean;
  text: string;
  color: string;
  fontFamily: string;
  sizePct: number;
  alignH: "left" | "center" | "right";
  alignV: "top" | "middle" | "bottom";
}

export const DEFAULT_TEXT_OVERLAY: TextOverlay = {
  enabled: false,
  text: "",
  color: "#ffffff",
  fontFamily: "Arial, sans-serif",
  sizePct: 8,
  alignH: "center",
  alignV: "bottom",
};

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  overlay: TextOverlay
) {
  if (!overlay.enabled || !overlay.text.trim()) return;
  const lines = overlay.text.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) return;

  const fontSize = Math.round((overlay.sizePct / 100) * h);
  const lineHeight = fontSize * 1.3;
  const totalH = lineHeight * lines.length;
  const pad = w * 0.05;

  let startY: number;
  if (overlay.alignV === "top") startY = pad;
  else if (overlay.alignV === "bottom") startY = h - pad - totalH;
  else startY = (h - totalH) / 2;

  let x: number;
  if (overlay.alignH === "left") { x = pad; ctx.textAlign = "left"; }
  else if (overlay.alignH === "right") { x = w - pad; ctx.textAlign = "right"; }
  else { x = w / 2; ctx.textAlign = "center"; }

  ctx.save();
  ctx.font = `bold ${fontSize}px ${overlay.fontFamily}`;
  ctx.textBaseline = "top";

  for (let i = 0; i < lines.length; i++) {
    const y = startY + i * lineHeight;
    ctx.shadowColor = "rgba(0,0,0,0.95)";
    ctx.shadowBlur = fontSize * 0.22;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.lineWidth = Math.max(2, fontSize * 0.09);
    ctx.lineJoin = "round";
    ctx.strokeText(lines[i], x, y);
    ctx.fillStyle = overlay.color;
    ctx.fillText(lines[i], x, y);
  }
  ctx.restore();
}

// ─── Crop box computation (shared with editor) ────────────────────────────────
export function computeCropBox(
  imageW: number,
  imageH: number,
  frameW: number,
  frameH: number
): { cropW: number; cropH: number } {
  const platformRatio = frameW / frameH;
  const imageRatio = imageW / imageH;
  let cropW: number, cropH: number;
  if (imageRatio >= platformRatio) {
    cropH = imageH;
    cropW = Math.round(cropH * platformRatio);
  } else {
    cropW = imageW;
    cropH = Math.round(cropW / platformRatio);
  }
  return { cropW, cropH };
}

// ─── Canvas composition ───────────────────────────────────────────────────────
export interface ComposeImageOptions {
  image: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  offsetX: number;
  offsetY: number;
  textOverlay?: TextOverlay;
}

export function composeImageToCanvas(opts: ComposeImageOptions): HTMLCanvasElement {
  const { image, frameWidth, frameHeight, offsetX, offsetY, textOverlay } = opts;

  const canvas = document.createElement("canvas");
  canvas.width = frameWidth;
  canvas.height = frameHeight;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, frameWidth, frameHeight);

  const { cropW, cropH } = computeCropBox(image.naturalWidth, image.naturalHeight, frameWidth, frameHeight);
  const maxOffsetX = Math.max(0, image.naturalWidth - cropW);
  const maxOffsetY = Math.max(0, image.naturalHeight - cropH);
  const srcX = Math.max(0, Math.min(offsetX, maxOffsetX));
  const srcY = Math.max(0, Math.min(offsetY, maxOffsetY));

  ctx.drawImage(image, srcX, srcY, cropW, cropH, 0, 0, frameWidth, frameHeight);

  if (textOverlay) drawTextOverlay(ctx, frameWidth, frameHeight, textOverlay);

  return canvas;
}

// ─── Export options ───────────────────────────────────────────────────────────
export interface VideoExportOptions {
  mixedBuffer: AudioBuffer;
  imageElement: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  offsetX: number;
  offsetY: number;
  textOverlay?: TextOverlay;
  onStatus?: (msg: string) => void;
  onProgress?: (pct: number) => void;
}

export function videoExtension(mimeType: string): string {
  return mimeType.startsWith("video/mp4") ? "mp4" : "webm";
}

export function hasWebCodecsSupport(): boolean {
  return (
    typeof VideoEncoder !== "undefined" &&
    typeof AudioEncoder !== "undefined" &&
    typeof VideoFrame !== "undefined" &&
    typeof AudioData !== "undefined"
  );
}

// ─── WebCodecs path (Chrome / Edge) ──────────────────────────────────────────
async function exportVideoWebCodecs(
  rawCanvas: HTMLCanvasElement,
  mixedBuffer: AudioBuffer,
  onStatus?: (msg: string) => void,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; mimeType: string }> {
  const { width, height } = rawCanvas;
  const sampleRate = mixedBuffer.sampleRate;
  const nCh = mixedBuffer.numberOfChannels;
  const totalSamples = mixedBuffer.length;
  const durationSec = mixedBuffer.duration;
  const mimeType = "video/mp4";

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width, height },
    audio: { codec: "aac", sampleRate, numberOfChannels: nCh },
    fastStart: "in-memory",
  });

  onStatus?.("Encoding video frame…");
  onProgress?.(15);

  let videoEncodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta!),
    error: (e) => { videoEncodeError = e; },
  });

  videoEncoder.configure({
    codec: "avc1.42002A",
    width,
    height,
    bitrate: 4_000_000,
    framerate: 1,
  });

  const bmp = await createImageBitmap(rawCanvas);
  const totalFrames = Math.max(2, Math.ceil(durationSec));
  for (let i = 0; i < totalFrames; i++) {
    const frame = new VideoFrame(bmp, { timestamp: i * 1_000_000, duration: 1_000_000 });
    videoEncoder.encode(frame, { keyFrame: i === 0 });
    frame.close();
  }
  bmp.close();
  await videoEncoder.flush();
  if (videoEncodeError) throw videoEncodeError;
  onProgress?.(25);

  onStatus?.("Encoding audio…");

  let audioEncodeError: Error | null = null;
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta!),
    error: (e) => { audioEncodeError = e; },
  });

  audioEncoder.configure({
    codec: "mp4a.40.2",
    sampleRate,
    numberOfChannels: nCh,
    bitrate: 192_000,
  });

  const planar = new Float32Array(nCh * totalSamples);
  for (let ch = 0; ch < nCh; ch++) {
    planar.set(mixedBuffer.getChannelData(ch), ch * totalSamples);
  }

  const CHUNK = sampleRate;
  const totalChunks = Math.ceil(totalSamples / CHUNK);

  for (let c = 0; c < totalChunks; c++) {
    const offset = c * CHUNK;
    const nFrames = Math.min(CHUNK, totalSamples - offset);
    const chunkData = new Float32Array(nCh * nFrames);
    for (let ch = 0; ch < nCh; ch++) {
      chunkData.set(
        planar.subarray(ch * totalSamples + offset, ch * totalSamples + offset + nFrames),
        ch * nFrames
      );
    }
    const audioData = new AudioData({
      format: "f32-planar",
      sampleRate,
      numberOfFrames: nFrames,
      numberOfChannels: nCh,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: chunkData,
    });
    audioEncoder.encode(audioData);
    audioData.close();
    onProgress?.(25 + Math.round(((c + 1) / totalChunks) * 65));
  }

  await audioEncoder.flush();
  if (audioEncodeError) throw audioEncodeError;

  onStatus?.("Muxing…");
  onProgress?.(92);
  muxer.finalize();

  const { buffer } = muxer.target as ArrayBufferTarget;
  onProgress?.(100);
  return { blob: new Blob([buffer], { type: mimeType }), mimeType };
}

// ─── MediaRecorder fallback (Firefox) ────────────────────────────────────────
function pickMimeType(): string {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4",
  ];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "video/webm";
}

async function exportVideoMediaRecorder(
  rawCanvas: HTMLCanvasElement,
  mixedBuffer: AudioBuffer,
  onStatus?: (msg: string) => void,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; mimeType: string }> {
  const duration = mixedBuffer.duration;
  const mimeType = pickMimeType();

  const videoStream = (rawCanvas as HTMLCanvasElement & {
    captureStream(fps?: number): MediaStream;
  }).captureStream(1);

  const audioCtx = new AudioContext({ sampleRate: mixedBuffer.sampleRate });
  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = mixedBuffer;
  source.connect(dest);

  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  return new Promise((resolve, reject) => {
    const chunks: Blob[] = [];
    let recorder: MediaRecorder;

    try {
      recorder = new MediaRecorder(combined, { mimeType });
    } catch (e) {
      audioCtx.close();
      reject(new Error(`MediaRecorder not supported: ${e}`));
      return;
    }

    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

    recorder.onstop = () => {
      audioCtx.close();
      videoStream.getTracks().forEach((t) => t.stop());
      onProgress?.(100);
      resolve({ blob: new Blob(chunks, { type: mimeType }), mimeType });
    };

    recorder.onerror = () => {
      audioCtx.close();
      reject(new Error("MediaRecorder error — please try again"));
    };

    let elapsed = 0;
    const interval = setInterval(() => {
      elapsed += 0.25;
      onProgress?.(Math.round(Math.min(97, 10 + (elapsed / duration) * 87)));
      if (elapsed >= duration + 1) clearInterval(interval);
    }, 250);

    recorder.start(500);
    source.start(0);
    onStatus?.("Recording in real time…");

    source.onended = () => {
      clearInterval(interval);
      onProgress?.(98);
      onStatus?.("Finalizing…");
      setTimeout(() => recorder.stop(), 300);
    };
  });
}

// ─── Public export function ───────────────────────────────────────────────────
export async function exportVideo(opts: VideoExportOptions): Promise<{ blob: Blob; mimeType: string }> {
  const {
    mixedBuffer, imageElement,
    frameWidth, frameHeight,
    offsetX, offsetY,
    textOverlay,
    onStatus, onProgress,
  } = opts;

  onStatus?.("Composing image frame…");
  onProgress?.(5);

  const evenW = frameWidth % 2 === 0 ? frameWidth : frameWidth - 1;
  const evenH = frameHeight % 2 === 0 ? frameHeight : frameHeight - 1;

  const rawCanvas = composeImageToCanvas({
    image: imageElement,
    frameWidth: evenW,
    frameHeight: evenH,
    offsetX,
    offsetY,
    textOverlay,
  });

  onProgress?.(10);

  if (hasWebCodecsSupport()) {
    onStatus?.("Fast encoding (WebCodecs)…");
    try {
      return await exportVideoWebCodecs(rawCanvas, mixedBuffer, onStatus, onProgress);
    } catch (e) {
      console.warn("WebCodecs failed, falling back to MediaRecorder:", e);
    }
  }

  onStatus?.("Starting recorder…");
  return exportVideoMediaRecorder(rawCanvas, mixedBuffer, onStatus, onProgress);
}
