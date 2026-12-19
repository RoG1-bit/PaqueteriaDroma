import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';

export default function SignaturePad({ onChange, onClear, resetSignal = 0 }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(rect.width, 280);
    const height = Math.max(rect.height, 170);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    hasInkRef.current = false;
    setHasInk(false);
  }, []);

  useEffect(() => {
    setupCanvas();
  }, [setupCanvas, resetSignal]);

  function getPoint(e) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handlePointerDown(e) {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
  }

  function handlePointerMove(e) {
    if (!drawingRef.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasInkRef.current) {
      hasInkRef.current = true;
      setHasInk(true);
    }
  }

  function handlePointerEnd() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (!hasInkRef.current || !canvasRef.current) return;

    canvasRef.current.toBlob((blob) => {
      if (blob) {
        onChange?.(blob);
      }
    }, 'image/png');
  }

  function handleClear() {
    setupCanvas();
    onChange?.(null);
    onClear?.();
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <PenTool className="h-3.5 w-3.5 text-blue-600" />
          Firma del receptor *
        </span>
        <button
          type="button"
          onClick={handleClear}
          className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eraser className="h-3.5 w-3.5" />
          Limpiar firma
        </button>
      </div>

      <div className="relative overflow-hidden rounded-xl border-2 border-slate-300 bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={handlePointerEnd}
          className="block h-44 w-full cursor-crosshair touch-none select-none"
        />
        {!hasInk && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            Firma aquí con el dedo o puntero
          </p>
        )}
      </div>
    </div>
  );
}
