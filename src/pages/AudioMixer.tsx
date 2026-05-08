import { useState, useRef, useCallback, useEffect } from "react";
import {
  Music, Mic, Play, Pause, Download, Loader2, X, Volume2,
  RefreshCw, Image, VideoIcon, FileAudio, Puzzle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import WaveformVisualizer from "@/components/WaveformVisualizer";
import VideoFrameEditor from "@/components/VideoFrameEditor";
import { getPlatform, PLATFORMS, type Platform } from "@/lib/platforms";
import { exportVideo, videoExtension, hasWebCodecsSupport, DEFAULT_TEXT_OVERLAY, type TextOverlay } from "@/lib/videoExport";

// ─── Types ────────────────────────────────────────────────────────────────────
interface AudioFile {
  file: File;
  name: string;
  duration: number;
  buffer: AudioBuffer;
}

type ExportStatus = "idle" | "building" | "encoding" | "done" | "error";

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// ─── Shared mix builder ───────────────────────────────────────────────────────
async function buildMixBuffer(
  narratorBuffer: AudioBuffer,
  musicBuffer: AudioBuffer,
  fadeSeconds: number,
  musicVolume: number
): Promise<AudioBuffer> {
  const sampleRate = narratorBuffer.sampleRate;
  const outputSamples = Math.ceil(narratorBuffer.duration * sampleRate);
  const numChannels = Math.max(narratorBuffer.numberOfChannels, musicBuffer.numberOfChannels);
  const offlineCtx = new OfflineAudioContext(numChannels, outputSamples, sampleRate);

  const narSrc = offlineCtx.createBufferSource();
  narSrc.buffer = narratorBuffer;
  narSrc.connect(offlineCtx.destination);
  narSrc.start(0);

  const musicSamples = Math.ceil(musicBuffer.duration * sampleRate);
  const loopedBuf = offlineCtx.createBuffer(numChannels, outputSamples, sampleRate);
  const fade = Math.min(fadeSeconds, musicBuffer.duration / 2);
  const fadeSamples = Math.ceil(fade * sampleRate);

  for (let ch = 0; ch < numChannels; ch++) {
    const srcCh = musicBuffer.getChannelData(Math.min(ch, musicBuffer.numberOfChannels - 1));
    const dstCh = loopedBuf.getChannelData(ch);
    let written = 0;
    let loopIdx = 0;
    while (written < outputSamples) {
      const remaining = outputSamples - written;
      const copyLen = Math.min(musicSamples, remaining);
      for (let i = 0; i < copyLen; i++) {
        let sample = srcCh[i] * musicVolume;
        if (loopIdx > 0 && i < fadeSamples) sample *= i / fadeSamples;
        const distFromEnd = copyLen - i;
        if (distFromEnd < fadeSamples) sample *= distFromEnd / fadeSamples;
        dstCh[written + i] = sample;
      }
      written += copyLen;
      loopIdx++;
    }
  }

  const musSrc = offlineCtx.createBufferSource();
  musSrc.buffer = loopedBuf;
  musSrc.connect(offlineCtx.destination);
  musSrc.start(0);

  return offlineCtx.startRendering();
}

// ─── WAV encoder ─────────────────────────────────────────────────────────────
function encodeWAV(buffer: AudioBuffer): ArrayBuffer {
  const nc = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const ns = buffer.length;
  const ba = nc * 4;
  const dataSize = ns * ba;
  const ab = new ArrayBuffer(44 + dataSize);
  const v = new DataView(ab);
  const ws = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, "RIFF"); v.setUint32(4, 36 + dataSize, true); ws(8, "WAVE");
  ws(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 3, true);
  v.setUint16(22, nc, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * ba, true); v.setUint16(32, ba, true); v.setUint16(34, 32, true);
  ws(36, "data"); v.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < ns; i++) {
    for (let ch = 0; ch < nc; ch++) { v.setFloat32(offset, buffer.getChannelData(ch)[i], true); offset += 4; }
  }
  return ab;
}

// ─── File drop zone ───────────────────────────────────────────────────────────
function FileDropZone({
  label, icon, file, onFile, onClear, accent,
}: {
  label: string;
  icon: React.ReactNode;
  file: AudioFile | null;
  onFile: (f: AudioFile) => void;
  onClear: () => void;
  accent: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const processFile = useCallback(async (raw: File) => {
    const arrayBuffer = await raw.arrayBuffer();
    const ctx = new AudioContext();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    await ctx.close();
    onFile({ file: raw, name: raw.name, duration: buffer.duration, buffer });
  }, [onFile]);

  return (
    <div
      className={cn(
        "relative rounded-2xl border-2 transition-all duration-200 cursor-pointer select-none",
        dragging ? `border-solid ${accent}` : "border-dashed border-white/20 hover:border-white/40",
        file ? "bg-white/5" : "bg-white/[0.02]"
      )}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) processFile(f); }}
      onClick={() => !file && inputRef.current?.click()}
    >
      <input ref={inputRef} type="file" accept="audio/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) processFile(f); e.target.value = ""; }} />
      {file ? (
        <div className="flex items-center gap-4 px-5 py-4">
          <div className={cn("p-2.5 rounded-xl bg-opacity-20", accent.replace("border-", "bg-"))}>{icon}</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{file.name}</p>
            <p className="text-xs text-white/50 mt-0.5">{formatDuration(file.duration)}</p>
          </div>
          <button className="p-1.5 rounded-lg text-white/40 hover:text-white/80 hover:bg-white/10 transition-colors"
            onClick={(e) => { e.stopPropagation(); onClear(); }}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 py-8 px-4 text-center">
          <div className="p-3 rounded-xl bg-white/5 text-white/40">{icon}</div>
          <p className="text-sm font-medium text-white/60">{label}</p>
          <p className="text-xs text-white/30">Drop or click to upload</p>
        </div>
      )}
    </div>
  );
}

// ─── Image drop zone ──────────────────────────────────────────────────────────
function ImageDropZone({
  imageEl, onImage, onClear,
}: {
  imageEl: HTMLImageElement | null;
  onImage: (el: HTMLImageElement, src: string) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const processFile = useCallback((raw: File) => {
    const url = URL.createObjectURL(raw);
    const img = new window.Image();
    img.onload = () => { setPreviewSrc(url); onImage(img, url); };
    img.src = url;
  }, [onImage]);

  useEffect(() => {
    if (!imageEl) setPreviewSrc(null);
  }, [imageEl]);

  return (
    <div
      className={cn(
        "relative rounded-2xl border-2 transition-all duration-200 cursor-pointer select-none",
        dragging ? "border-solid border-violet-400" : "border-dashed border-white/20 hover:border-white/40",
        imageEl ? "bg-white/5" : "bg-white/[0.02]"
      )}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) processFile(f); }}
      onClick={() => !imageEl && inputRef.current?.click()}
    >
      <input ref={inputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) processFile(f); e.target.value = ""; }} />
      {imageEl && previewSrc ? (
        <div className="flex items-center gap-4 px-5 py-4">
          <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-black">
            <img src={previewSrc} alt="" className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white">Cover image loaded</p>
            <p className="text-xs text-white/50 mt-0.5">{imageEl.naturalWidth}×{imageEl.naturalHeight}px</p>
          </div>
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-300 text-xs font-medium">
            <VideoIcon size={11} />
            <span>Video mode</span>
          </div>
          <button className="p-1.5 rounded-lg text-white/40 hover:text-white/80 hover:bg-white/10 transition-colors"
            onClick={(e) => { e.stopPropagation(); onClear(); }}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 py-6 px-4 text-center">
          <div className="p-3 rounded-xl bg-white/5 text-white/40"><Image size={20} /></div>
          <p className="text-sm font-medium text-white/60">Drop a cover photo (optional)</p>
          <p className="text-xs text-white/30">Enables video export for YouTube, TikTok, Instagram & more</p>
        </div>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function AudioMixer() {
  // Audio
  const [narrator, setNarrator] = useState<AudioFile | null>(null);
  const [music, setMusic] = useState<AudioFile | null>(null);
  const [fadeSeconds, setFadeSeconds] = useState(3);
  const [musicVolume, setMusicVolume] = useState(0.4);

  // Image / video
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [platform, setPlatform] = useState<Platform>(getPlatform("tiktok"));
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [textOverlay, setTextOverlay] = useState<TextOverlay>(DEFAULT_TEXT_OVERLAY);

  // Preview playback
  const [previewBuffer, setPreviewBuffer] = useState<AudioBuffer | null>(null);
  const [previewBuilding, setPreviewBuilding] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number>(0);
  const playStartCtxTimeRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  // Export
  const [exportStatus, setExportStatus] = useState<ExportStatus>("idle");
  const [exportProgress, setExportProgress] = useState(0);
  const [exportMsg, setExportMsg] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState("output");
  const [errorMsg, setErrorMsg] = useState("");

  const canExport = narrator !== null && music !== null;
  const outputDuration = narrator?.duration ?? 0;
  const videoMode = imageEl !== null;

  // ── Preview / playback ────────────────────────────────────────────────────
  const stopPlayback = useCallback((resetTime = false) => {
    cancelAnimationFrame(rafRef.current);
    if (sourceRef.current) {
      try { sourceRef.current.stop(); } catch (_) {}
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    setIsPlaying(false);
    if (resetTime) setCurrentTime(0);
  }, []);

  const invalidatePreview = useCallback(() => {
    stopPlayback(true);
    setPreviewBuffer(null);
    setDownloadUrl(null);
    setExportStatus("idle");
  }, [stopPlayback]);

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    const ctx = audioCtxRef.current;
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
  }, []);

  const buildPreview = useCallback(async (
    narBuf: AudioBuffer, musBuf: AudioBuffer, fade: number, vol: number
  ): Promise<AudioBuffer> => {
    setPreviewBuilding(true);
    try {
      const buf = await buildMixBuffer(narBuf, musBuf, fade, vol);
      setPreviewBuffer(buf);
      return buf;
    } finally {
      setPreviewBuilding(false);
    }
  }, []);

  const startRAF = useCallback((ctx: AudioContext, startOffset: number) => {
    playStartCtxTimeRef.current = ctx.currentTime;
    playStartOffsetRef.current = startOffset;
    const tick = () => {
      if (!audioCtxRef.current) return;
      const pos = playStartOffsetRef.current + (audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
      if (pos >= outputDuration) { setCurrentTime(outputDuration); setIsPlaying(false); return; }
      setCurrentTime(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [outputDuration]);

  const playFrom = useCallback(async (offset: number, buf: AudioBuffer) => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") await ctx.resume();
    if (sourceRef.current) {
      try { sourceRef.current.stop(); } catch (_) {}
      sourceRef.current.disconnect();
    }
    cancelAnimationFrame(rafRef.current);
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.connect(ctx.destination);
    source.start(0, offset);
    sourceRef.current = source;
    source.onended = () => {
      cancelAnimationFrame(rafRef.current);
      if (sourceRef.current === source) { setIsPlaying(false); setCurrentTime(0); sourceRef.current = null; }
    };
    setIsPlaying(true);
    startRAF(ctx, offset);
  }, [startRAF]);

  const handlePlayPause = useCallback(async () => {
    if (!narrator || !music) return;
    if (isPlaying) { stopPlayback(false); return; }
    let buf = previewBuffer;
    if (!buf) buf = await buildPreview(narrator.buffer, music.buffer, fadeSeconds, musicVolume);
    const offset = currentTime >= outputDuration ? 0 : currentTime;
    await playFrom(offset, buf);
  }, [narrator, music, isPlaying, previewBuffer, currentTime, outputDuration,
      fadeSeconds, musicVolume, stopPlayback, buildPreview, playFrom]);

  const handleSeek = useCallback((time: number) => {
    const clamped = Math.max(0, Math.min(time, outputDuration));
    setCurrentTime(clamped);
    if (isPlaying && previewBuffer) playFrom(clamped, previewBuffer);
  }, [isPlaying, previewBuffer, outputDuration, playFrom]);

  // ── Export ────────────────────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    if (!narrator || !music) return;
    setExportStatus("building");
    setExportProgress(5);
    setErrorMsg("");
    setDownloadUrl(null);

    try {
      let mixedBuffer = previewBuffer;
      if (!mixedBuffer) {
        setExportMsg("Building audio mix…");
        mixedBuffer = await buildMixBuffer(narrator.buffer, music.buffer, fadeSeconds, musicVolume);
        setPreviewBuffer(mixedBuffer);
      }
      setExportProgress(20);

      if (videoMode && imageEl) {
        setExportStatus("encoding");
        setExportMsg("Composing image frame…");

        const { blob, mimeType } = await exportVideo({
          mixedBuffer,
          imageElement: imageEl,
          frameWidth: platform.width,
          frameHeight: platform.height,
          offsetX,
          offsetY,
          textOverlay,
          onStatus: setExportMsg,
          onProgress: setExportProgress,
        });

        const ext = videoExtension(mimeType);
        const url = URL.createObjectURL(blob);
        setDownloadUrl(url);
        setDownloadFilename(`mixed_${platform.id}.${ext}`);
        setExportStatus("done");
        setExportMsg(`${platform.label} video ready`);
      } else {
        // Audio-only WAV export
        setExportMsg("Encoding WAV…");
        const wavData = encodeWAV(mixedBuffer);
        const blob = new Blob([wavData], { type: "audio/wav" });
        const url = URL.createObjectURL(blob);
        setDownloadUrl(url);
        setDownloadFilename("mixed_audio.wav");
        setExportProgress(100);
        setExportStatus("done");
        setExportMsg("Audio ready");
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Export failed");
      setExportStatus("error");
    }
  }, [narrator, music, fadeSeconds, musicVolume, previewBuffer,
      videoMode, imageEl, platform, offsetX, offsetY]);

  const playheadFrac = outputDuration > 0 ? currentTime / outputDuration : 0;

  return (
    <div className="min-h-screen bg-[#0d0f14] text-white flex flex-col">
      {/* Header */}
      <header className="border-b border-white/8 px-6 py-4 flex items-center gap-3">
        <div className="p-2 rounded-xl bg-indigo-500/20">
          <Music size={20} className="text-indigo-400" />
        </div>
        <div className="flex-1">
          <h1 className="text-base font-semibold tracking-tight">MixNarrative</h1>
          <p className="text-xs text-white/40">Dual-Track Mixing. Image-to-Video Output.</p>
        </div>
        {videoMode && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300 text-xs font-medium">
            <VideoIcon size={12} />
            <span>Video mode</span>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-2xl mx-auto w-full px-6 py-10 flex flex-col gap-8">
        {/* Audio Tracks */}
        <section className="flex flex-col gap-3">
          <span className="text-xs font-semibold uppercase tracking-widest text-white/40">Audio Tracks</span>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs text-white/50 pl-1">
              <Mic size={12} /><span>Track 1 — Narrator</span>
            </div>
            <FileDropZone label="Drop narrator audio here" icon={<Mic size={20} />}
              file={narrator} onFile={(f) => { setNarrator(f); invalidatePreview(); }}
              onClear={() => { setNarrator(null); invalidatePreview(); }} accent="border-indigo-400" />
          </div>
          <div className="flex flex-col gap-2 mt-2">
            <div className="flex items-center gap-2 text-xs text-white/50 pl-1">
              <Music size={12} /><span>Track 2 — Background Music</span>
            </div>
            <FileDropZone label="Drop background music here" icon={<Music size={20} />}
              file={music} onFile={(f) => { setMusic(f); invalidatePreview(); }}
              onClear={() => { setMusic(null); invalidatePreview(); }} accent="border-emerald-400" />
          </div>
        </section>

        {/* Cover Photo (optional) */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-widest text-white/40">Cover Photo</span>
            <span className="text-xs text-white/25">Optional — enables video export</span>
          </div>
          <ImageDropZone
            imageEl={imageEl}
            onImage={(el) => setImageEl(el)}
            onClear={() => { setImageEl(null); invalidatePreview(); }}
          />
        </section>

        {/* Video Frame Editor */}
        {imageEl && (
          <section className="flex flex-col gap-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-white/40">Video Export Settings</span>
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5">
              <VideoFrameEditor
                image={imageEl}
                platform={platform}
                onPlatformChange={(p) => { setPlatform(p); invalidatePreview(); }}
                offsetX={offsetX}
                offsetY={offsetY}
                onOffsetChange={(x, y) => { setOffsetX(x); setOffsetY(y); }}
                textOverlay={textOverlay}
                onTextOverlayChange={setTextOverlay}
              />
            </div>
          </section>
        )}

        {/* Timeline + Preview Player */}
        {narrator && music && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-widest text-white/40">Timeline</span>
              <div className="flex items-center gap-4 text-xs text-white/40">
                <span>Narrator: <span className="text-indigo-300 font-medium">{formatDuration(narrator.duration)}</span></span>
                <span>Music: <span className="text-emerald-300 font-medium">{formatDuration(music.duration)}</span></span>
                <span>Output: <span className="text-white/70 font-medium">{formatDuration(narrator.duration)}</span></span>
              </div>
            </div>

            <div className="rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <WaveformVisualizer
                narratorBuffer={narrator.buffer}
                musicBuffer={music.buffer}
                fadeSeconds={fadeSeconds}
                playheadFrac={playheadFrac}
                onSeek={(frac) => handleSeek(frac * outputDuration)}
              />

              <div className="px-4 pb-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-white/40 tabular-nums w-10 text-right shrink-0">{formatTime(currentTime)}</span>
                  <div className="flex-1">
                    <Slider min={0} max={outputDuration} step={0.1} value={[currentTime]}
                      onValueChange={([v]) => handleSeek(v)} className="w-full" />
                  </div>
                  <span className="text-xs text-white/40 tabular-nums w-10 shrink-0">{formatTime(outputDuration)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button disabled={previewBuilding} onClick={handlePlayPause}
                    className="flex items-center justify-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0">
                    {previewBuilding ? <Loader2 size={16} className="animate-spin" />
                      : isPlaying ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
                  </button>
                  <span className="text-xs text-white/40">
                    {previewBuilding ? "Preparing preview…" : isPlaying ? "Playing preview"
                      : previewBuffer ? "Preview ready — click to play" : "Click play to preview the mix"}
                  </span>
                  {previewBuffer && !previewBuilding && (
                    <button onClick={invalidatePreview}
                      className="ml-auto flex items-center gap-1.5 text-xs text-white/30 hover:text-white/60 transition-colors">
                      <RefreshCw size={11} />Rebuild
                    </button>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-white/30 pl-1">
              {narrator.duration > music.duration
                ? `Music loops ${Math.ceil(narrator.duration / music.duration)}x — click waveform to seek`
                : "Music will be trimmed — click waveform to seek"}
            </p>
          </section>
        )}

        {/* Settings */}
        <section className="flex flex-col gap-6">
          <span className="text-xs font-semibold uppercase tracking-widest text-white/40">Settings</span>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-white/70">Fade duration</Label>
              <div className="flex items-center gap-2">
                <Input type="number" min={0} max={30} step={0.5} value={fadeSeconds}
                  onChange={(e) => { setFadeSeconds(Math.max(0, Number(e.target.value))); invalidatePreview(); }}
                  className="w-20 h-8 text-sm text-center bg-white/10 border-white/20 text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                <span className="text-xs text-white/40">sec</span>
              </div>
            </div>
            <Slider min={0} max={30} step={0.5} value={[fadeSeconds]}
              onValueChange={([v]) => { setFadeSeconds(v); invalidatePreview(); }} className="w-full" />
            <p className="text-xs text-white/30">Applied as fade-in and fade-out at each loop boundary</p>
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-white/70 flex items-center gap-2">
                <Volume2 size={14} />Background music volume
              </Label>
              <span className="text-sm font-medium text-white/80">{Math.round(musicVolume * 100)}%</span>
            </div>
            <Slider min={0} max={1} step={0.01} value={[musicVolume]}
              onValueChange={([v]) => { setMusicVolume(v); invalidatePreview(); }} className="w-full" />
          </div>
        </section>

        {/* Export */}
        <section className="flex flex-col gap-4">
          <Button size="lg" disabled={!canExport || exportStatus === "building" || exportStatus === "encoding"}
            onClick={handleExport}
            className={cn("w-full h-12 font-semibold text-sm transition-all gap-2",
              canExport
                ? videoMode ? "bg-violet-600 hover:bg-violet-500 text-white" : "bg-indigo-600 hover:bg-indigo-500 text-white"
                : "bg-white/10 text-white/30 cursor-not-allowed")}>
            {(exportStatus === "building" || exportStatus === "encoding") ? (
              <><Loader2 size={16} className="animate-spin" />{exportMsg || "Processing…"} {exportProgress > 0 ? `${exportProgress}%` : ""}</>
            ) : videoMode ? (
              <><VideoIcon size={16} />Create Video & Export</>
            ) : (
              <><FileAudio size={16} />Mix Now & Export WAV</>
            )}
          </Button>

          {/* Browser encoding capability note — shown only in video mode when idle */}
          {videoMode && exportStatus === "idle" && (
            <p className="text-xs text-white/30 text-center">
              {hasWebCodecsSupport()
                ? "⚡ Fast encoding via WebCodecs — export takes a few seconds"
                : "ℹ️ Firefox detected — encoding runs in real time (takes as long as your audio). Chrome/Edge are faster."}
            </p>
          )}

          {/* Progress bar during encoding */}
          {(exportStatus === "building" || exportStatus === "encoding") && exportProgress > 0 && (
            <div className="rounded-full bg-white/10 h-1.5 overflow-hidden">
              <div className="h-full bg-violet-500 transition-all duration-300 rounded-full"
                style={{ width: `${exportProgress}%` }} />
            </div>
          )}

          {exportStatus === "error" && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">
              {errorMsg || "Something went wrong. Please try again."}
            </div>
          )}

          {exportStatus === "done" && downloadUrl && (
            <div className={cn("rounded-xl border px-5 py-4 flex items-center gap-4",
              videoMode ? "bg-violet-500/10 border-violet-500/20" : "bg-emerald-500/10 border-emerald-500/20")}>
              <div className={cn("p-2.5 rounded-xl",
                videoMode ? "bg-violet-500/20" : "bg-emerald-500/20")}>
                {videoMode ? <VideoIcon size={18} className="text-violet-400" /> : <Music size={18} className="text-emerald-400" />}
              </div>
              <div className="flex-1">
                <p className={cn("text-sm font-medium", videoMode ? "text-violet-300" : "text-emerald-300")}>
                  {videoMode ? `${platform.label} video ready!` : "Mix complete!"}
                </p>
                <p className="text-xs text-white/40 mt-0.5">
                  {videoMode
                    ? `${platform.width}×${platform.height} · ${downloadFilename.endsWith(".mp4") ? "MP4" : "WebM"} · ready to upload`
                    : `Duration: ${narrator ? formatDuration(narrator.duration) : "—"}`}
                </p>
              </div>
              <a href={downloadUrl} download={downloadFilename}>
                <Button size="sm"
                  className={cn("text-white font-medium gap-2",
                    videoMode ? "bg-violet-600 hover:bg-violet-500" : "bg-emerald-600 hover:bg-emerald-500")}>
                  <Download size={14} />Download
                </Button>
              </a>
            </div>
          )}
        </section>

        {/* Chrome Extension download */}
        <section className="rounded-xl bg-white/[0.03] border border-white/8 px-4 py-3 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-white/5 text-white/30">
            <Puzzle size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-white/60">Install as MixNarrative Extension</p>
            <p className="text-[11px] text-white/30 mt-0.5">Use offline — no internet needed after install</p>
          </div>
          <a href="/audio-mixer-extension.zip" download="mixnarrative-extension.zip">
            <Button size="sm" variant="outline" className="text-xs border-white/15 text-white/50 hover:text-white hover:border-white/30 gap-1.5">
              <Download size={12} />Download .zip
            </Button>
          </a>
        </section>

        {/* How it works */}
        <section className="rounded-xl bg-white/[0.03] border border-white/8 px-5 py-4 text-xs text-white/40 space-y-1.5">
          <p className="font-medium text-white/50 mb-2">How it works</p>
          <p>Track 1 (Narrator) sets the output length. Track 2 (Music) loops or trims to match.</p>
          <p>Use the preview player to audition the mix before exporting.</p>
          <p>Add a cover photo to export as a video for social media.</p>
          <p>Your full image is shown — drag the white crop box to choose which region goes into the video.</p>
          <p>On Chrome/Edge, video encoding uses WebCodecs and finishes in seconds. On Firefox it records in real time.</p>
        </section>
      </main>
    </div>
  );
}
