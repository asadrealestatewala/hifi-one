import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

// Loads a GET endpoint, with pull-to-refresh state and a readable error. `onLoaded` hears each fresh copy
// (the app uses it to keep the Inbox and Approvals counts current).
export function useLoad<T>(path: string, onLoaded?: (data: T) => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const heard = useRef(onLoaded);
  heard.current = onLoaded;
  const load = useCallback(async () => {
    setRefreshing(true);
    try { const d = await api<T>(path); setData(d); setError(""); heard.current?.(d); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    setRefreshing(false);
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, error, refreshing, reload: load };
}
