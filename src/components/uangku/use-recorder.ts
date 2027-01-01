"use client";

import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 120;
const MIME_TYPES = ["audio/webm", "audio/mp4"];
const NO_MIC =
  "Mikrofon belum bisa dipakai di peramban ini. Ketik saja catatannya.";
const NO_PERMISSION =
  "Izin mikrofon belum aktif. Nyalakan izinnya, atau ketik saja catatannya.";

/** Merekam suara, berhenti sendiri setelah dua menit. Rekaman dibuang bila lembarnya ditutup. */
export function useRecorder({
  onError,
  onRecorded,
}: {
  onError: (message: string) => void;
  onRecorded: (audio: Blob) => void;
}) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sheetRef = useRef<{ isAsking?: boolean; isClosed?: boolean }>({});
  const [seconds, setSeconds] = useState<number | null>(null);
  const isRecording = seconds !== null;

  function stop() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  }

  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const timer = setInterval(
      () => setSeconds((current) => (current === null ? null : current + 1)),
      1000
    );
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    if (seconds === MAX_SECONDS) {
      recorderRef.current?.stop();
    }
  }, [seconds]);

  useEffect(() => {
    sheetRef.current.isClosed = false;
    return () => {
      sheetRef.current.isClosed = true;
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
    };
  }, []);

  async function start() {
    if (!(navigator.mediaDevices && "MediaRecorder" in window)) {
      onError(NO_MIC);
      return;
    }
    // Ketukan kedua selama izin mikrofon masih ditanyakan.
    if (sheetRef.current.isAsking) {
      return;
    }
    let stream: MediaStream;
    sheetRef.current.isAsking = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (cause) {
      onError(
        cause instanceof DOMException && cause.name === "NotFoundError"
          ? NO_MIC
          : NO_PERMISSION
      );
      return;
    } finally {
      sheetRef.current.isAsking = false;
    }
    const turnOffMic = () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    };
    // Lembarnya bisa sudah ditutup sebelum izinnya dijawab.
    if (sheetRef.current.isClosed) {
      turnOffMic();
      return;
    }

    const recorder = new MediaRecorder(stream, {
      mimeType: MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)),
    });
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    recorder.addEventListener("stop", () => {
      turnOffMic();
      if (sheetRef.current.isClosed) {
        return;
      }
      setSeconds(null);
      const audio = new Blob(parts, { type: recorder.mimeType });
      if (audio.size > 0) {
        onRecorded(audio);
      }
    });
    recorderRef.current = recorder;
    recorder.start();
    setSeconds(0);
  }

  return { seconds, start, stop };
}
