import { cn } from "@/lib/utils";
import { Slider } from "@/components/ui/slider";
import type { TextOverlay } from "@/lib/videoExport";

interface Props {
  overlay: TextOverlay;
  onChange: (ov: TextOverlay) => void;
}

const FONTS = [
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Impact", value: "Impact, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Courier", value: "'Courier New', monospace" },
  { label: "Trebuchet", value: "'Trebuchet MS', sans-serif" },
];

const COLORS = [
  { label: "White",  value: "#ffffff" },
  { label: "Black",  value: "#000000" },
  { label: "Yellow", value: "#ffff00" },
  { label: "Red",    value: "#ff3333" },
  { label: "Sky",    value: "#00d4ff" },
  { label: "Green",  value: "#22ff88" },
  { label: "Orange", value: "#ff8c00" },
  { label: "Pink",   value: "#ff69b4" },
];

const ALIGN_H = ["left", "center", "right"] as const;
const ALIGN_V = ["top", "middle", "bottom"] as const;
const ICONS_H = ["←", "—", "→"];
const ICONS_V = ["↑", "·", "↓"];

export default function TextOverlayPanel({ overlay, onChange }: Props) {
  const set = <K extends keyof TextOverlay>(k: K, v: TextOverlay[K]) =>
    onChange({ ...overlay, [k]: v });

  return (
    <div className="flex flex-col gap-4">
      {/* Header + toggle */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-widest text-white/40">Text Overlay</p>
        <button
          onClick={() => set("enabled", !overlay.enabled)}
          className={cn(
            "relative inline-flex h-5 w-9 items-center rounded-full transition-colors",
            overlay.enabled ? "bg-indigo-500" : "bg-white/20"
          )}
        >
          <span
            className={cn(
              "inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform",
              overlay.enabled ? "translate-x-4" : "translate-x-1"
            )}
          />
        </button>
      </div>

      {overlay.enabled && (
        <div className="flex flex-col gap-4">
          {/* Text input */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[11px] text-white/40 uppercase tracking-widest">Caption</p>
            <textarea
              value={overlay.text}
              onChange={(e) => set("text", e.target.value)}
              placeholder="Your title or caption…"
              rows={2}
              maxLength={200}
              className="w-full rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2 text-sm text-white placeholder-white/25 resize-none outline-none focus:border-indigo-500/50 focus:bg-white/[0.08] transition-colors"
            />
          </div>

          {/* Font */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[11px] text-white/40 uppercase tracking-widest">Font</p>
            <div className="flex flex-wrap gap-1.5">
              {FONTS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => set("fontFamily", f.value)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs transition-all border",
                    overlay.fontFamily === f.value
                      ? "bg-indigo-600/40 border-indigo-500/50 text-white"
                      : "bg-white/[0.04] border-white/10 text-white/50 hover:text-white hover:bg-white/10"
                  )}
                  style={{ fontFamily: f.value }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Size */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-white/40 uppercase tracking-widest">Size</p>
              <span className="text-xs text-white/50">{overlay.sizePct}%</span>
            </div>
            <Slider
              min={4} max={20} step={1}
              value={[overlay.sizePct]}
              onValueChange={([v]) => set("sizePct", v)}
              className="w-full"
            />
          </div>

          {/* Color */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[11px] text-white/40 uppercase tracking-widest">Color</p>
            <div className="flex flex-wrap items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  title={c.label}
                  onClick={() => set("color", c.value)}
                  className={cn(
                    "w-6 h-6 rounded-full border-2 transition-transform",
                    overlay.color === c.value
                      ? "border-white scale-110 ring-2 ring-white/30"
                      : "border-white/20 hover:scale-105"
                  )}
                  style={{ background: c.value }}
                />
              ))}
              {/* Custom color picker */}
              <label className="relative w-6 h-6 rounded-full overflow-hidden border-2 border-white/20 cursor-pointer hover:scale-105 transition-transform"
                title="Custom color"
                style={{ background: "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)" }}>
                <input
                  type="color"
                  value={overlay.color}
                  onChange={(e) => set("color", e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
              <span className="text-xs text-white/30 font-mono">{overlay.color}</span>
            </div>
          </div>

          {/* Position */}
          <div className="flex flex-col gap-1.5">
            <p className="text-[11px] text-white/40 uppercase tracking-widest">Position</p>
            <div className="flex items-start gap-3">
              {/* 3×3 grid */}
              <div className="grid grid-cols-3 gap-1">
                {ALIGN_V.map((v, vi) =>
                  ALIGN_H.map((h, hi) => {
                    const active = overlay.alignV === v && overlay.alignH === h;
                    return (
                      <button
                        key={`${v}-${h}`}
                        onClick={() => { set("alignV", v); onChange({ ...overlay, alignV: v, alignH: h }); }}
                        className={cn(
                          "w-7 h-7 rounded flex items-center justify-center text-sm transition-all",
                          active
                            ? "bg-indigo-600/50 border border-indigo-500/60 text-white"
                            : "bg-white/[0.04] border border-white/10 text-white/40 hover:text-white hover:bg-white/10"
                        )}
                        title={`${v} ${h}`}
                      >
                        {vi === 1 ? ICONS_H[hi] : ICONS_V[vi === 0 ? 0 : 2]}
                      </button>
                    );
                  })
                )}
              </div>
              <p className="text-xs text-white/30 pt-1 leading-relaxed">
                Click a cell to set where the text appears in the frame
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
