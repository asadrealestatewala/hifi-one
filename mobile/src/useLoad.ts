import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api";
import { cached, remember } from "./cache";

// Loads a GET endpoint, with pull-to-refresh state and a readable error. `onLoaded` hears each fresh copy
// (the app uses it to keep the Inbox and Approvals counts current).
// Offline: the screen shows the phone's last copy at once and keeps it when the server cannot be reached; `savedAt` then says
// when that copy was taken. Without a copy the usual error shows.
export function useLoad<T>(path: string, onLoaded?: (data: T) => void) {
  const [data, setData] = useState<T | null>(() => cached<T>(path)?.data ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const heard = useRef(onLoaded);
  heard.current = onLoaded;
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await api<T>(path);
      setData(d); setError(""); setSavedAt(null); remember(path, d); heard.current?.(d);
    } catch (e) {
      const copy = e instanceof ApiError && e.status === 0 ? cached<T>(path) : null;
      if (copy) { setData(copy.data); setSavedAt(copy.at); setError(""); }
      else {
        // Refused (no access, not found): never keep showing the old copy
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) setData(null);
        setError(e instanceof Error ? e.message : "Something went wrong.");
      }
    }
    setRefreshing(false);
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, error, refreshing, reload: load, savedAt };
}
