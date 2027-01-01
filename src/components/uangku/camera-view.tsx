"use client";

import { Camera } from "lucide-react";
import { useEffect, useRef } from "react";

/** Kamera langsung di dalam lembar. Kamera dimatikan begitu komponen ini hilang. */
export function CameraView({
  onCapture,
  onError,
}: {
  onCapture: (photo: File) => void;
  onError: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    let isGone = false;
    let stream: MediaStream | null = null;
    const stop = () => {
      for (const track of stream?.getTracks() ?? []) {
        track.stop();
      }
    };

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "environment" },
        });
        if (isGone) {
          stop();
        } else if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!isGone) {
          onErrorRef.current(
            "Kamera belum bisa dibuka. Izinkan kamera di peramban, atau pilih foto saja."
          );
        }
      }
    }
    void start();
    return () => {
      isGone = true;
      stop();
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth) {
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          onCapture(new File([blob], "struk.jpg", { type: "image/jpeg" }));
        }
      },
      "image/jpeg",
      0.9
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <video
        autoPlay
        className="max-h-[55dvh] w-full rounded-2xl bg-black object-contain"
        muted
        playsInline
        ref={videoRef}
      />
      <button
        className="btn btn-primary"
        data-testid="receipt-shutter-btn"
        onClick={capture}
        type="button"
      >
        <Camera aria-hidden="true" className="h-5 w-5" />
        Potret
      </button>
    </div>
  );
}
