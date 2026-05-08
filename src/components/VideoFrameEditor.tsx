import { useRef, useState, useEffect, useCallback } from "react";
import { Move } from "lucide-react";
import { PLATFORMS, PLATFORM_GROUPS, type Platform } from "@/lib/platforms";
import { computeCropBox, type TextOverlay } from "@/lib/videoExport";
import TextOverlayPanel from "@/components/TextOverlayPanel";
import { cn } from "@/lib/utils";

interface VideoFrameEditorProps {
  image: HTMLImageElement;
  platform: Platform;
  onPlatformChange: (p: Platform) => void;
  offsetX: number;
  offsetY: number;
  onOffsetChange: (x: number, y: number) => void;
  textOverlay: TextOverlay;
  onTextOverlayChange: (ov: TextOverlay) => void;
}

const PREVIEW_MAX_W = 340;
const PREVIEW_MAX_H = 380;

function getPreviewImageSize(image: HTMLImageElement) {
  const imageAspect = image.naturalWidth / image.naturalHeight;
  let w = PREVIEW_MAX_W;
  let h = w / imageAspect;
  if (h > PREVIEW_MAX_H) { h = PREVIEW_MAX_H; w = h * imageAspect; }
  return { w: Math.round(w), h: Math.round(h) };
}

export default function VideoFrameEditor({
  image, platform, onPlatformChange,
  offsetX, offsetY, onOffsetChange,
  textOverlay, onTextOverlayChange,
}: VideoFrameEditorProps) {
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; offX: number; offY: number } | null>(null);

  const { cropW: cropNatW, cropH: cropNatH } = computeCropBox(
    image.naturalWidth, image.naturalHeight,
    platform.width, platform.height
  );
  const maxOffsetX = Math.max(0, image.naturalWidth - cropNatW);
  const maxOffsetY = Math.max(0, image.naturalHeight - cropNatH);

  const preview = getPreviewImageSize(image);
  const previewScale = preview.w / image.naturalWidth;

  const cropPreviewW = Math.round(cropNatW * previewScale);
  const cropPreviewH = Math.round(cropNatH * previewScale);
  const cropPreviewX = Math.round(Math.max(0, Math.min(offsetX, maxOffsetX)) * previewScale);
  const cropPreviewY = Math.round(Math.max(0, Math.min(offsetY, maxOffsetY)) * previewScale);

  const clampOffsets = useCallback((x: number, y: number) => ({
    x: Math.max(0, Math.min(x, maxOffsetX)),
    y: Math.max(0, Math.min(y, maxOffsetY)),
  }), [maxOffsetX, maxOffsetY]);

  useEffect(() => {
    onOffsetChange(maxOffsetX / 2, maxOffsetY / 2);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform.id, image.src]);

  // ── Mouse drag ───────────────────────────────────────────────────────────
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, offX: offsetX, offY: offsetY };
  };

  useEffect(() => {
    if (!dragging) return;
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current) return;
      const { mouseX, mouseY, offX, offY } = dragStartRef.current;
      const clamped = clampOffsets(offX + (e.clientX - mouseX) / previewScale, offY + (e.clientY - mouseY) / previewScale);
      onOffsetChange(clamped.x, clamped.y);
    };
    const handleMouseUp = () => { setDragging(false); dragStartRef.current = null; };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [dragging, previewScale, clampOffsets, onOffsetChange]);

  // ── Touch drag ───────────────────────────────────────────────────────────
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    setDragging(true);
    dragStartRef.current = { mouseX: t.clientX, mouseY: t.clientY, offX: offsetX, offY: offsetY };
  };

  useEffect(() => {
    if (!dragging) return;
    const handleTouchMove = (e: TouchEvent) => {
      if (!dragStartRef.current) return;
      const t = e.touches[0];
      const { mouseX, mouseY, offX, offY } = dragStartRef.current;
      const clamped = clampOffsets(offX + (t.clientX - mouseX) / previewScale, offY + (t.clientY - mouseY) / previewScale);
      onOffsetChange(clamped.x, clamped.y);
    };
    const handleTouchEnd = () => { setDragging(false); dragStartRef.current = null; };
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", handleTouchEnd);
    return () => {
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [dragging, previewScale, clampOffsets, onOffsetChange]);

  const noMovement = maxOffsetX <= 0 && maxOffsetY <= 0;
  const showText = textOverlay.enabled && textOverlay.text.trim() !== "";

  // Text preview styles (inside crop box space)
  const textContainerStyle: React.CSSProperties = {
    position: "absolute",
    left: cropPreviewX,
    top: cropPreviewY,
    width: cropPreviewW,
    height: cropPreviewH,
    display: "flex",
    flexDirection: "column",
    alignItems:
      textOverlay.alignH === "left" ? "flex-start"
      : textOverlay.alignH === "right" ? "flex-end"
      : "center",
    justifyContent:
      textOverlay.alignV === "top" ? "flex-start"
      : textOverlay.alignV === "bottom" ? "flex-end"
      : "center",
    padding: "5%",
    boxSizing: "border-box",
    pointerEvents: "none",
    overflow: "hidden",
  };

  const textSpanStyle: React.CSSProperties = {
    fontFamily: textOverlay.fontFamily,
    fontSize: (textOverlay.sizePct / 100) * cropPreviewH,
    fontWeight: "bold",
    color: textOverlay.color,
    textShadow: "0 0 6px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.8)",
    textAlign: textOverlay.alignH,
    lineHeight: 1.3,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Platform picker */}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-white/40">Platform</p>
        <div className="grid grid-cols-1 gap-1 max-h-52 overflow-y-auto pr-1">
          {PLATFORM_GROUPS.map((group) => (
            <div key={group} className="flex flex-col gap-1">
              <p className="text-[10px] uppercase tracking-widest text-white/25 pl-1 pt-1">{group}</p>
              {PLATFORMS.filter((p) => p.group === group).map((p) => (
                <button
                  key={p.id}
                  onClick={() => onPlatformChange(p)}
                  className={cn(
                    "flex items-center justify-between w-full px-3 py-2 rounded-lg text-sm transition-all text-left",
                    platform.id === p.id
                      ? "bg-indigo-600/30 border border-indigo-500/40 text-white"
                      : "text-white/60 hover:text-white hover:bg-white/5"
                  )}
                >
                  <span>{p.label}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-white/30">{p.aspectLabel}</span>
                    <span className="text-xs text-white/20">{p.width}×{p.height}</span>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Frame preview */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-widest text-white/40">Frame Preview</p>
          <p className="text-xs text-white/30">{platform.width}×{platform.height}</p>
        </div>

        <div className="flex justify-center">
          <div
            className="relative select-none rounded-xl overflow-hidden"
            onMouseDown={handleMouseDown}
            onTouchStart={handleTouchStart}
            style={{
              width: preview.w,
              height: preview.h,
              background: "#111",
              cursor: noMovement ? "default" : dragging ? "grabbing" : "grab",
            }}
          >
            {/* Full image */}
            <img
              src={image.src}
              alt=""
              draggable={false}
              style={{ position: "absolute", top: 0, left: 0, width: preview.w, height: preview.h, objectFit: "fill", pointerEvents: "none", userSelect: "none" }}
            />

            {/* Dark overlay outside crop box (4 rects) */}
            {cropPreviewY > 0 && (
              <div className="absolute bg-black/55 pointer-events-none" style={{ top: 0, left: 0, width: preview.w, height: cropPreviewY }} />
            )}
            {cropPreviewY + cropPreviewH < preview.h && (
              <div className="absolute bg-black/55 pointer-events-none" style={{ top: cropPreviewY + cropPreviewH, left: 0, width: preview.w, height: preview.h - cropPreviewY - cropPreviewH }} />
            )}
            {cropPreviewX > 0 && (
              <div className="absolute bg-black/55 pointer-events-none" style={{ top: cropPreviewY, left: 0, width: cropPreviewX, height: cropPreviewH }} />
            )}
            {cropPreviewX + cropPreviewW < preview.w && (
              <div className="absolute bg-black/55 pointer-events-none" style={{ top: cropPreviewY, left: cropPreviewX + cropPreviewW, width: preview.w - cropPreviewX - cropPreviewW, height: cropPreviewH }} />
            )}

            {/* Crop box border */}
            <div
              className="absolute pointer-events-none rounded-sm"
              style={{
                top: cropPreviewY, left: cropPreviewX,
                width: cropPreviewW, height: cropPreviewH,
                boxShadow: "0 0 0 1.5px rgba(255,255,255,0.6), 0 0 0 3px rgba(0,0,0,0.3)",
              }}
            >
              {[{ top: -3, left: -3 }, { top: -3, right: -3 }, { bottom: -3, left: -3 }, { bottom: -3, right: -3 }].map((pos, i) => (
                <div key={i} className="absolute w-2 h-2 bg-white rounded-sm pointer-events-none" style={pos} />
              ))}
            </div>

            {/* Text overlay preview */}
            {showText && (
              <div style={textContainerStyle}>
                <span style={textSpanStyle}>{textOverlay.text}</span>
              </div>
            )}

            {/* Drag hint */}
            {!noMovement && (
              <div className="absolute inset-0 flex items-end justify-center pb-2.5 pointer-events-none">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-sm text-xs text-white/80">
                  <Move size={10} />
                  <span>Drag to reposition crop</span>
                </div>
              </div>
            )}

            <div className="absolute inset-0 rounded-xl ring-1 ring-white/10 pointer-events-none" />
          </div>
        </div>

        <p className="text-center text-xs text-white/25">
          {noMovement
            ? "Image fits this format — no cropping needed"
            : `Drag to choose which part of the image appears in the ${platform.aspectLabel} frame`}
        </p>
      </div>

      {/* Divider */}
      <div className="border-t border-white/8" />

      {/* Text overlay controls */}
      <TextOverlayPanel overlay={textOverlay} onChange={onTextOverlayChange} />
    </div>
  );
}
