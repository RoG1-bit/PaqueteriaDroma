import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, Flashlight, Keyboard, ScanBarcode } from 'lucide-react';
import { normalizarGuia } from '../services/paquetesService';

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

function playBeep(type = 'ok') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === 'error' ? 'sawtooth' : 'sine';
    osc.frequency.value = type === 'error' ? 240 : 1080;
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + (type === 'error' ? 0.22 : 0.09));
    if (navigator.vibrate) {
      navigator.vibrate(type === 'error' ? [100, 60, 100] : 50);
    }
  } catch {
    // Audio feedback opcional
  }
}

export default function BarcodeScanner({
  onScan,
  burstMode = true,
  label = 'Escanear código de barras',
  autoStart = false,
}) {
  const reactId = useId();
  const containerId = `scanner-${reactId.replace(/[:]/g, '')}`;

  const scannerRef = useRef(null);
  const runningRef = useRef(false);
  const cooldownMapRef = useRef(new Map());
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [isScanning, setIsScanning] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    if (!scanner || !runningRef.current) return;
    runningRef.current = false;
    try {
      await scanner.stop();
    } catch {
      // Ya detenido
    }
    try {
      scanner.clear();
    } catch {
      // Ignorar limpieza
    }
    setIsScanning(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDecoded = useCallback(
    async (rawText) => {
      const code = normalizarGuia(rawText);
      if (!code) return;

      const now = Date.now();
      const lastTime = cooldownMapRef.current.get(code) || 0;
      if (now - lastTime < 2500) {
        return;
      }
      cooldownMapRef.current.set(code, now);

      playBeep('ok');
      const result = await onScanRef.current?.(code);
      if (result === false) {
        playBeep('error');
      }

      if (!burstMode) {
        await stopScanner();
      }
    },
    [burstMode, stopScanner],
  );

  const startScanner = useCallback(async () => {
    setCameraError('');
    if (runningRef.current) return;

    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
      }

      await scannerRef.current.start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: { width: 260, height: 140 },
          aspectRatio: 1.5,
        },
        handleDecoded,
        () => {},
      );

      runningRef.current = true;
      setIsScanning(true);

      try {
        const capabilities = scannerRef.current.getRunningTrackCameraCapabilities?.();
        setTorchSupported(Boolean(capabilities?.torchFeature?.()?.isSupported?.()));
      } catch {
        setTorchSupported(false);
      }
    } catch (err) {
      runningRef.current = false;
      setIsScanning(false);
      setCameraError(
        err?.message?.includes('Permission') || err?.name === 'NotAllowedError'
          ? 'Permiso de cámara denegado. Habilítalo en la configuración del navegador o ingresa la guía manualmente.'
          : 'No se pudo iniciar la cámara. Verifica permisos o usa el ingreso manual.',
      );
    }
  }, [containerId, handleDecoded]);

  const toggleTorch = async () => {
    try {
      const torch = scannerRef.current?.getRunningTrackCameraCapabilities?.()?.torchFeature?.();
      if (!torch) return;
      const next = !torchOn;
      await torch.apply(next);
      setTorchOn(next);
    } catch {
      // No todos los dispositivos soportan linterna por WebRTC
    }
  };

  useEffect(() => {
    if (autoStart) {
      startScanner();
    }
    return () => {
      stopScanner();
    };
  }, [autoStart, startScanner, stopScanner]);

  async function handleManualSubmit(e) {
    e.preventDefault();
    const code = normalizarGuia(manualCode);
    if (!code) return;
    setManualCode('');
    const result = await onScanRef.current?.(code);
    playBeep(result === false ? 'error' : 'ok');
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ScanBarcode className="h-5 w-5 text-blue-600" />
          <span className="text-sm font-semibold text-slate-900">{label}</span>
          {burstMode && (
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              Ráfaga
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isScanning && torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                torchOn
                  ? 'border-amber-400 bg-amber-100 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <Flashlight className="h-3.5 w-3.5" />
              Luz
            </button>
          )}
          <button
            type="button"
            onClick={isScanning ? stopScanner : startScanner}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition ${
              isScanning
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {isScanning ? (
              <>
                <CameraOff className="h-4 w-4" />
                Detener cámara
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" />
                Activar cámara
              </>
            )}
          </button>
        </div>
      </div>

      <div
        id={containerId}
        className={`overflow-hidden rounded-xl bg-slate-950 ${
          isScanning ? 'min-h-[220px]' : 'hidden'
        }`}
      />

      {!isScanning && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
          <Camera className="mb-2 h-7 w-7 text-slate-400" />
          <p className="text-xs text-slate-600">
            Presiona <strong>Activar cámara</strong> para escanear códigos de barras
            {burstMode ? ' continuamente en modo ráfaga.' : '.'}
          </p>
        </div>
      )}

      {cameraError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {cameraError}
        </p>
      )}

      <form onSubmit={handleManualSubmit} className="flex gap-2 pt-1">
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Ingresar guía manualmente..."
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm uppercase text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
        >
          Agregar
        </button>
      </form>
    </div>
  );
}
