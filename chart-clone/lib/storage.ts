"use client";

// Client-side persistence until the database layer (architecture.md) is wired in.
// Every value lives under one versioned key. The name must be constant for a given hook.
import { useEffect, useState } from "react";

const PREFIX = "cc:v1:";

export function useStored<T>(name: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(fallback);
  const [ready, setReady] = useState(false);

  // Load once on mount. Server and first client render both use the fallback.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFIX + name);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      // Corrupt value: keep the fallback rather than crash the page.
    }
    setReady(true);
  }, [name]);

  // Save only after the loaded value is in state, so the fallback never overwrites stored data.
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(PREFIX + name, JSON.stringify(value));
    } catch {
      // Storage full or disabled: the session still works, nothing is saved.
    }
  }, [name, value, ready]);

  return [value, setValue];
}
