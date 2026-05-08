import { useEffect, useRef, useMemo, useCallback } from "react";

interface WaveformVisualizerProps {
  narratorBuffer: AudioBuffer;
  musicBuffer: AudioBuffer;
  fadeSeconds: number;
  playheadFrac?: number;
  onSeek?: (frac: number) => void;
}

const TRACK_HEIGHT = 72;
const RULER_HEIGHT = 24;
const PADDING_V = 10;

function downsample(buffer: AudioBuffer, buckets: number): Float32Array {
  const ch = buffer.getChannelData(0);
  const total = ch.length;
  const step = Math.floor(total / buckets);
  const peaks = new Float32Array(buckets);
  for (let i = 0; i < buckets; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(start + step, total);
    for (let j = start; j < end; j++) {
      const abs = Math.abs(ch[j]);
      if (abs > max) max = abs;
    }
    peaks[i] = max;
  }
  return peaks;
}

function drawWaveform(
  ctx: CanvasRenderingContext2D,
  peaks: Float32Array,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  startFrac = 0,
  endFrac = 1
) {
  const mid = y + h / 2;
  const startIdx = Math.floor(startFrac * peaks.length);
  const endIdx = Math.ceil(endFrac * peaks.length);
  const count = endIdx - startIdx;
  if (count <= 0) return;

  // Fill polygon
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const px = x + (i / count) * w;
    const amp = peaks[startIdx + i] * (h / 2 - 3);
    if (i === 0) ctx.moveTo(px, mid - amp);
    else ctx.lineTo(px, mid - amp);
  }
  for (let i = count - 1; i >= 0; i--) {
    const px = x + (i / count) * w;
    const amp = peaks[startIdx + i] * (h / 2 - 3);
    ctx.lineTo(px, mid + amp);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.75;
  ctx.stroke();
}

function pickTickInterval(duration: number): number {
  if (duration <= 30) return 5;
  if (duration <= 60) return 10;
  if (duration <= 120) return 15;
  if (duration <= 300) return 30;
  if (duration <= 600) return 60;
  return 120;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return m === 0 ? `${s}s` : `${m}:${s.toString().padStart(2, "0")}`;
}

export default function WaveformVisualizer({
  narratorBuffer,
  musicBuffer,
  fadeSeconds,
  playheadFrac = 0,
  onSeek,
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);

  const outputDuration = narratorBuffer.duration;
  const musicDuration = musicBuffer.duration;

  const loopStarts = useMemo(() => {
    const starts: number[] = [];
    let t = musicDuration;
    while (t < outputDuration) {
      starts.push(t);
      t += musicDuration;
    }
    return starts;
  }, [outputDuration, musicDuration]);

  // Draw static waveform (excluding playhead — that's an overlay div)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const W = container.clientWidth;
    const totalH = PADDING_V + TRACK_HEIGHT + 8 + TRACK_HEIGHT + PADDING_V + RULER_HEIGHT;
    canvas.width = W * dpr;
    canvas.height = totalH * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${totalH}px`;

    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, totalH);

    const BUCKETS = Math.min(W * 2, 2000);
    const narratorPeaks = downsample(narratorBuffer, BUCKETS);
    const musicPeaks = downsample(musicBuffer, BUCKETS);

    const narratorY = PADDING_V;
    const musicY = PADDING_V + TRACK_HEIGHT + 8;

    // Track backgrounds
    const drawBg = (y: number, color: string) => {
      ctx.beginPath();
      ctx.roundRect(0, y, W, TRACK_HEIGHT, 8);
      ctx.fillStyle = color;
      ctx.fill();
    };
    drawBg(narratorY, "rgba(99,102,241,0.06)");
    drawBg(musicY, "rgba(52,211,153,0.05)");

    // Narrator waveform
    drawWaveform(ctx, narratorPeaks, 0, narratorY, W, TRACK_HEIGHT,
      "rgba(99,102,241,0.5)", "rgba(129,140,248,0.8)");

    // Music: loops
    const fadeSec = Math.min(fadeSeconds, musicDuration / 2);
    let timeOffset = 0;
    let loopIdx = 0;
    while (timeOffset < outputDuration) {
      const loopEnd = Math.min(timeOffset + musicDuration, outputDuration);
      const xStart = (timeOffset / outputDuration) * W;
      const xEnd = (loopEnd / outputDuration) * W;
      const loopW = xEnd - xStart;
      const endFrac = (loopEnd - timeOffset) / musicDuration;

      drawWaveform(ctx, musicPeaks, xStart, musicY, loopW, TRACK_HEIGHT,
        "rgba(52,211,153,0.45)", "rgba(52,211,153,0.8)", 0, endFrac);

      // Fade zones
      const fadeW = (fadeSec / outputDuration) * W;
      if (loopIdx > 0 && fadeSec > 0) {
        const g = ctx.createLinearGradient(xStart, 0, xStart + fadeW, 0);
        g.addColorStop(0, "rgba(13,15,20,0.6)");
        g.addColorStop(1, "rgba(13,15,20,0.0)");
        ctx.fillStyle = g;
        ctx.fillRect(xStart, musicY, fadeW, TRACK_HEIGHT);
      }
      if (fadeSec > 0) {
        const g = ctx.createLinearGradient(xEnd - fadeW, 0, xEnd, 0);
        g.addColorStop(0, "rgba(13,15,20,0.0)");
        g.addColorStop(1, "rgba(13,15,20,0.6)");
        ctx.fillStyle = g;
        ctx.fillRect(xEnd - fadeW, musicY, fadeW, TRACK_HEIGHT);
      }

      timeOffset += musicDuration;
      loopIdx++;
    }

    // Loop markers
    for (const loopStart of loopStarts) {
      const lx = (loopStart / outputDuration) * W;
      ctx.beginPath();
      ctx.moveTo(lx, narratorY);
      ctx.lineTo(lx, musicY + TRACK_HEIGHT);
      ctx.strokeStyle = "rgba(52,211,153,0.7)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Loop label chip
      ctx.font = "bold 9px system-ui, sans-serif";
      const label = "↺ loop";
      const lw = ctx.measureText(label).width + 10;
      const chipX = Math.min(Math.max(lx - lw / 2, 2), W - lw - 2);
      ctx.fillStyle = "rgba(52,211,153,0.15)";
      ctx.beginPath();
      ctx.roundRect(chipX, narratorY + 3, lw, 15, 4);
      ctx.fill();
      ctx.fillStyle = "rgba(52,211,153,0.85)";
      ctx.textAlign = "left";
      ctx.fillText(label, chipX + 5, narratorY + 13.5);
    }

    // Track labels
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(129,140,248,0.7)";
    ctx.fillText("NARRATOR", 8, narratorY + 14);
    ctx.fillStyle = "rgba(52,211,153,0.7)";
    ctx.fillText("MUSIC", 8, musicY + 14);

    // Badge: loop count or trimmed
    if (loopStarts.length > 0) {
      const badge = `${loopStarts.length + 1} loops`;
      const bw = ctx.measureText(badge).width + 12;
      ctx.fillStyle = "rgba(52,211,153,0.15)";
      ctx.beginPath();
      ctx.roundRect(W - bw - 6, musicY + 4, bw, 16, 4);
      ctx.fill();
      ctx.fillStyle = "rgba(52,211,153,0.75)";
      ctx.textAlign = "right";
      ctx.fillText(badge, W - 12, musicY + 15);
    } else if (musicDuration > outputDuration) {
      const badge = "trimmed";
      const bw = ctx.measureText(badge).width + 12;
      ctx.fillStyle = "rgba(239,68,68,0.15)";
      ctx.beginPath();
      ctx.roundRect(W - bw - 6, musicY + 4, bw, 16, 4);
      ctx.fill();
      ctx.fillStyle = "rgba(239,68,68,0.7)";
      ctx.textAlign = "right";
      ctx.fillText(badge, W - 12, musicY + 15);
    }

    // Time ruler
    const rulerY = musicY + TRACK_HEIGHT + 4;
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerY);
    ctx.lineTo(W, rulerY);
    ctx.stroke();

    const tickInterval = pickTickInterval(outputDuration);
    ctx.font = "10px system-ui, sans-serif";
    let t = 0;
    while (t <= outputDuration + 0.01) {
      const tx = (t / outputDuration) * W;
      ctx.strokeStyle = "rgba(255,255,255,0.15)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, rulerY);
      ctx.lineTo(tx, rulerY + 5);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.textAlign = t === 0 ? "left" : t >= outputDuration - tickInterval * 0.5 ? "right" : "center";
      ctx.fillText(formatTime(t), Math.max(2, Math.min(W - 2, tx)), rulerY + 16);
      t += tickInterval;
    }
  }, [narratorBuffer, musicBuffer, fadeSeconds, loopStarts, outputDuration, musicDuration]);

  // Update playhead overlay position
  useEffect(() => {
    if (playheadRef.current) {
      playheadRef.current.style.left = `${playheadFrac * 100}%`;
    }
  }, [playheadFrac]);

  // Click to seek
  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(frac);
  }, [onSeek]);

  const totalH = PADDING_V + TRACK_HEIGHT + 8 + TRACK_HEIGHT + PADDING_V + RULER_HEIGHT;

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ height: totalH, cursor: onSeek ? "crosshair" : "default" }}
      onClick={handleClick}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Playhead overlay */}
      {playheadFrac > 0 && playheadFrac < 1 && (
        <div
          ref={playheadRef}
          className="absolute top-0 pointer-events-none"
          style={{
            left: `${playheadFrac * 100}%`,
            height: `${PADDING_V + TRACK_HEIGHT + 8 + TRACK_HEIGHT + PADDING_V}px`,
            width: "2px",
            transform: "translateX(-50%)",
          }}
        >
          {/* Line */}
          <div className="absolute inset-0 bg-white/80 rounded-full" />
          {/* Top handle */}
          <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-lg" />
        </div>
      )}
    </div>
  );
}
