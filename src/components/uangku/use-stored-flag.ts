"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGE_EVENT = "uangku:flag";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Pilihan ya/tidak yang diingat di perangkat ini. `null` berarti belum pernah dipilih. */
export function useStoredFlag(
  key: string
): [boolean | null, (value: boolean) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null
  );
  const setFlag = useCallback(
    (value: boolean) => {
      localStorage.setItem(key, value ? "1" : "0");
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key]
  );
  return [stored === null ? null : stored === "1", setFlag];
}
