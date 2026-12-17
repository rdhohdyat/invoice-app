"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Modal } from "@/app/components/ui";

interface CropRect {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  width: number; // percentage 5..100
  height: number; // percentage 5..100
}

export interface QrisCropModalProps {
  imageUrl: string | null;
  isUploading: boolean;
  onClose: () => void;
  onConfirm: (croppedPngBlob: Blob) => Promise<void> | void;
}

type DragMode = "move" | "nw" | "ne" | "sw" | "se" | null;

const MIN_PCT = 12;

export const QrisCropModal: React.FC<QrisCropModalProps> = ({
  imageUrl,
  isUploading,
  onClose,
  onConfirm,
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
  } | null>(null);

  const [aspectMode, setAspectMode] = useState<"square" | "free">("square");
  const [crop, setCrop] = useState<CropRect>({ x: 15, y: 15, width: 70, height: 70 });

  const applySquareAspect = useCallback(() => {
    setAspectMode("square");
    const img = imgRef.current;
    if (!img || !img.clientWidth || !img.clientHeight) {
      setCrop({ x: 15, y: 15, width: 70, height: 70 });
      return;
    }
    const ratio = img.clientWidth / img.clientHeight;
    if (ratio >= 1) {
      const h = 70;
      const w = Math.min(90, h / ratio);
      setCrop({ x: (100 - w) / 2, y: (100 - h) / 2, width: w, height: h });
    } else {
      const w = 70;
      const h = Math.min(90, w * ratio);
      setCrop({ x: (100 - w) / 2, y: (100 - h) / 2, width: w, height: h });
    }
  }, []);

  useEffect(() => {
    if (imageUrl) {
      setAspectMode("square");
    }
  }, [imageUrl]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const container = containerRef.current;
      if (!drag || !container) return;

      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dx = ((e.clientX - drag.startX) / rect.width) * 100;
      const dy = ((e.clientY - drag.startY) / rect.height) * 100;
      const s = drag.startRect;

      if (drag.mode === "move") {
        const nx = Math.max(0, Math.min(100 - s.width, s.x + dx));
        const ny = Math.max(0, Math.min(100 - s.height, s.y + dy));
        setCrop({ ...s, x: nx, y: ny });
        return;
      }

      if (aspectMode === "square") {
        const ratio = rect.width / rect.height; // width_px / height_px
        // In percentage space: height_pct = width_pct * ratio
        const minW = Math.max(MIN_PCT, MIN_PCT / ratio);

        if (drag.mode === "se") {
          const maxW = Math.min(100 - s.x, (100 - s.y) / ratio);
          const nw = Math.max(minW, Math.min(maxW, s.width + dx));
          setCrop({ x: s.x, y: s.y, width: nw, height: nw * ratio });
        } else if (drag.mode === "sw") {
          const right = s.x + s.width;
          const maxW = Math.min(right, (100 - s.y) / ratio);
          const nw = Math.max(minW, Math.min(maxW, s.width - dx));
          setCrop({ x: right - nw, y: s.y, width: nw, height: nw * ratio });
        } else if (drag.mode === "ne") {
          const bottom = s.y + s.height;
          const maxW = Math.min(100 - s.x, bottom / ratio);
          const nw = Math.max(minW, Math.min(maxW, s.width + dx));
          const nh = nw * ratio;
          setCrop({ x: s.x, y: bottom - nh, width: nw, height: nh });
        } else if (drag.mode === "nw") {
          const right = s.x + s.width;
          const bottom = s.y + s.height;
          const maxW = Math.min(right, bottom / ratio);
          const nw = Math.max(minW, Math.min(maxW, s.width - dx));
          const nh = nw * ratio;
          setCrop({ x: right - nw, y: bottom - nh, width: nw, height: nh });
        }
        return;
      }

      let nx = s.x;
      let ny = s.y;
      let nw = s.width;
      let nh = s.height;

      if (drag.mode === "se") {
        nw = Math.max(MIN_PCT, Math.min(100 - s.x, s.width + dx));
        nh = Math.max(MIN_PCT, Math.min(100 - s.y, s.height + dy));
      } else if (drag.mode === "sw") {
        const maxLeft = s.x + s.width - MIN_PCT;
        nx = Math.max(0, Math.min(maxLeft, s.x + dx));
        nw = s.x + s.width - nx;
        nh = Math.max(MIN_PCT, Math.min(100 - s.y, s.height + dy));
      } else if (drag.mode === "ne") {
        const maxTop = s.y + s.height - MIN_PCT;
        ny = Math.max(0, Math.min(maxTop, s.y + dy));
        nh = s.y + s.height - ny;
        nw = Math.max(MIN_PCT, Math.min(100 - s.x, s.width + dx));
      } else if (drag.mode === "nw") {
        const maxLeft = s.x + s.width - MIN_PCT;
        const maxTop = s.y + s.height - MIN_PCT;
        nx = Math.max(0, Math.min(maxLeft, s.x + dx));
        ny = Math.max(0, Math.min(maxTop, s.y + dy));
        nw = s.x + s.width - nx;
        nh = s.y + s.height - ny;
      }

      setCrop({ x: nx, y: ny, width: nw, height: nh });
    };

    const onPointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [aspectMode]);

  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startRect: crop,
    };
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const sx = Math.round((crop.x / 100) * img.naturalWidth);
    const sy = Math.round((crop.y / 100) * img.naturalHeight);
    const sw = Math.max(1, Math.round((crop.width / 100) * img.naturalWidth));
    const sh = Math.max(1, Math.round((crop.height / 100) * img.naturalHeight));

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (blob) {
      await onConfirm(blob);
    }
  };

  return (
    <Modal isOpen={Boolean(imageUrl)} onClose={onClose} title="Crop Static QRIS" maxWidth="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-gray-400">
            Geser kotak atau tarik sudutnya untuk memotong area kode QRIS.
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={applySquareAspect}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition ${
                aspectMode === "square"
                  ? "bg-gray-100 text-gray-900"
                  : "text-gray-400 hover:text-gray-700"
              }`}
            >
              1:1 Square
            </button>
            <button
              type="button"
              onClick={() => setAspectMode("free")}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition ${
                aspectMode === "free"
                  ? "bg-gray-100 text-gray-900"
                  : "text-gray-400 hover:text-gray-700"
              }`}
            >
              Free
            </button>
          </div>
        </div>

        <div className="flex justify-center bg-gray-50 rounded-lg border border-gray-100 p-3 select-none">
          {imageUrl && (
            <div ref={containerRef} className="relative inline-block max-w-full overflow-hidden rounded">
              <img
                ref={imgRef}
                src={imageUrl}
                alt="QRIS crop preview"
                draggable={false}
                onLoad={applySquareAspect}
                className="max-h-[55vh] w-auto block rounded"
              />

              {/* Darkened mask via box-shadow around active crop box */}
              <div
                onPointerDown={startDrag("move")}
                style={{
                  left: `${crop.x}%`,
                  top: `${crop.y}%`,
                  width: `${crop.width}%`,
                  height: `${crop.height}%`,
                  boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
                }}
                className="absolute border-2 border-brand-500 cursor-move touch-none"
              >
                <span
                  onPointerDown={startDrag("nw")}
                  className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-brand-500 border border-neutral-950 cursor-nwse-resize"
                />
                <span
                  onPointerDown={startDrag("ne")}
                  className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-brand-500 border border-neutral-950 cursor-nesw-resize"
                />
                <span
                  onPointerDown={startDrag("sw")}
                  className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-brand-500 border border-neutral-950 cursor-nesw-resize"
                />
                <span
                  onPointerDown={startDrag("se")}
                  className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-brand-500 border border-neutral-950 cursor-nwse-resize"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2.5 pt-1">
          <Button type="button" variant="secondary" size="sm" disabled={isUploading} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="primary" size="sm" isLoading={isUploading} onClick={handleConfirm}>
            Crop & Upload
          </Button>
        </div>
      </div>
    </Modal>
  );
};
