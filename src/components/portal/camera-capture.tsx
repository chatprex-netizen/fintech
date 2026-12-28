"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, RefreshCw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { captureVideoFrame, compressImageToJpeg } from "./image-utils";

type CameraCaptureProps = {
  mode: "dni" | "selfie";
  label: string;
  hint?: string;
  previewUrl: string | null;
  onCapture: (file: File, previewUrl: string) => void;
  disabled?: boolean;
};

const ID1_ASPECT = 85.6 / 54;

export function CameraCapture({
  mode,
  label,
  hint,
  previewUrl,
  onCapture,
  disabled,
}: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, [stopStream]);

  const openCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Tu navegador no soporta acceso a cámara. Sube una imagen desde tu galería.");
      return;
    }

    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode === "dni" ? { ideal: "environment" } : { ideal: "user" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraReady(true);
      }
    } catch {
      stopStream();
      setCameraOpen(false);
      setError("No se pudo acceder a la cámara (permiso denegado o no disponible). Puedes subir una foto.");
    }
  };

  const closeCamera = () => {
    stopStream();
    setCameraOpen(false);
  };

  const handleSnap = async () => {
    if (!videoRef.current || !cameraReady) return;
    setBusy(true);
    setError(null);
    try {
      const canvas = captureVideoFrame(
        videoRef.current,
        mode === "dni" ? ID1_ASPECT : null,
        0.86,
      );
      const { file, previewUrl: url } = await compressImageToJpeg(canvas, 1600, 0.85);
      closeCamera();
      onCapture(file, url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo capturar la foto.");
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { file: compressed, previewUrl: url } = await compressImageToJpeg(file, 1600, 0.85);
      onCapture(compressed, url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo procesar la imagen.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[14px] font-medium text-zinc-900">{label}</p>
          {hint && <p className="text-[12.5px] text-zinc-500">{hint}</p>}
        </div>
        {previewUrl && !cameraOpen && (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[12px] font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            Lista
          </span>
        )}
      </div>

      {/* Vista de cámara en vivo */}
      {cameraOpen ? (
        <div className="overflow-hidden rounded-xl bg-zinc-900">
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-900 sm:aspect-[16/10]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />

            {/* Overlay guía */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/35 p-4">
              {mode === "dni" ? (
                <div
                  className="w-[86%] max-w-[360px] rounded-xl ring-2 ring-white/90"
                  style={{ aspectRatio: "85.6 / 54" }}
                />
              ) : (
                <div className="aspect-[3/4] w-[54%] max-w-[210px] rounded-full ring-2 ring-white/90" />
              )}
              <p className="mt-3 rounded-md bg-zinc-900/70 px-2.5 py-1 text-[12px] text-white">
                {mode === "dni"
                  ? "Encuadra el DNI dentro del recuadro"
                  : "Centra tu rostro dentro del óvalo"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 bg-zinc-900 px-4 py-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={closeCamera}
              className="text-zinc-200 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
              Cancelar
            </Button>
            <Button
              onClick={handleSnap}
              loading={busy}
              disabled={!cameraReady}
              className="bg-accent-600 text-white hover:bg-accent-700"
            >
              <Camera className="h-4 w-4" strokeWidth={1.75} />
              Capturar foto
            </Button>
          </div>
        </div>
      ) : previewUrl ? (
        <div className="rounded-xl bg-zinc-50 p-3">
          <div className="overflow-hidden rounded-lg bg-zinc-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={label}
              className="mx-auto max-h-56 w-auto object-contain"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={openCamera}
              disabled={disabled || busy}
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Volver a tomar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || busy}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
              Subir otra
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5 rounded-xl bg-zinc-50 p-4">
          <Button
            variant="primary"
            size="md"
            onClick={openCamera}
            disabled={disabled || busy}
            loading={busy}
          >
            <Camera className="h-4 w-4" strokeWidth={1.75} />
            Usar cámara
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || busy}
          >
            <Upload className="h-4 w-4" strokeWidth={1.75} />
            Subir imagen
          </Button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture={mode === "dni" ? "environment" : "user"}
        onChange={handleFileChange}
        className="hidden"
        aria-label={`Subir imagen para ${label}`}
      />

      {error && <p className="text-[12.5px] text-red-600">{error}</p>}
    </div>
  );
}
