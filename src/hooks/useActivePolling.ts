import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_POLL_KEY = 'fledx_polling_interval_seconds';
const DEFAULT_POLL_SECONDS = 30;

export function getSavedPollingSeconds(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_POLL_KEY) || DEFAULT_POLL_SECONDS);
    if (Number.isFinite(raw) && raw >= 10 && raw <= 300) return raw;
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_POLL_SECONDS;
}

export function setSavedPollingSeconds(seconds: number) {
  const clamped = Math.max(10, Math.min(300, Math.round(Number(seconds) || DEFAULT_POLL_SECONDS)));
  try {
    localStorage.setItem(STORAGE_POLL_KEY, String(clamped));
    window.dispatchEvent(new CustomEvent('fledx-polling-config-updated', { detail: clamped }));
  } catch {
    // Ignore storage access errors
  }
}

export interface ActivePollingState {
  isRefreshing: boolean;
  isActiveWindow: boolean;
  intervalSeconds: number;
  lastRefreshAt: string | null;
  lastError: string | null;
  refreshNow: () => Promise<void>;
}

/**
 * Shared configurable active-screen polling hook (default 30s).
 * Automatically pauses when the browser tab is hidden/inactive,
 * and triggers an immediate refresh on app resume / focus / network reconnect.
 */
export function useActivePolling(
  onPoll: () => Promise<unknown> | void,
  enabled = true,
  overrideSeconds?: number
): ActivePollingState {
  const [intervalSeconds, setIntervalSeconds] = useState<number>(() => overrideSeconds || getSavedPollingSeconds());
  const [isActiveWindow, setIsActiveWindow] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.hidden : true
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const pollFnRef = useRef(onPoll);
  pollFnRef.current = onPoll;
  const inFlightRef = useRef(false);

  const executePoll = useCallback(async () => {
    if (!enabled || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsRefreshing(true);
    try {
      await pollFnRef.current();
      setLastRefreshAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setLastError(null);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Sync refresh error');
    } finally {
      inFlightRef.current = false;
      setIsRefreshing(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (overrideSeconds && overrideSeconds >= 10) {
      setIntervalSeconds(overrideSeconds);
    }
  }, [overrideSeconds]);

  useEffect(() => {
    const onConfigUpdate = (e: Event) => {
      const val = Number((e as CustomEvent<number>).detail);
      if (Number.isFinite(val) && val >= 10) {
        setIntervalSeconds(val);
      }
    };
    window.addEventListener('fledx-polling-config-updated', onConfigUpdate);
    return () => window.removeEventListener('fledx-polling-config-updated', onConfigUpdate);
  }, []);

  // Fetch system-configured POLLING_INTERVAL_SECONDS periodically/on mount
  useEffect(() => {
    if (!enabled) return;
    fetch('/api/google/public-sync-info')
      .then((r) => r.json())
      .then((json) => {
        const secs = Number(json?.data?.pollingIntervalSeconds);
        if (Number.isFinite(secs) && secs >= 10 && secs <= 300) {
          setSavedPollingSeconds(secs);
          setIntervalSeconds(secs);
        }
      })
      .catch(() => {});
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    const handleResume = () => {
      const visible = !document.hidden;
      setIsActiveWindow(visible);
      if (visible) {
        executePoll();
      }
    };

    const handleVisibility = () => {
      const visible = !document.hidden;
      setIsActiveWindow(visible);
      if (visible) {
        executePoll();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleResume);
    window.addEventListener('online', handleResume);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('online', handleResume);
    };
  }, [enabled, executePoll]);

  useEffect(() => {
    if (!enabled || !isActiveWindow) return;
    const ms = Math.max(10, intervalSeconds) * 1000;
    const timer = setInterval(() => {
      if (!document.hidden) {
        executePoll();
      }
    }, ms);
    return () => clearInterval(timer);
  }, [enabled, isActiveWindow, intervalSeconds, executePoll]);

  return {
    isRefreshing,
    isActiveWindow,
    intervalSeconds,
    lastRefreshAt,
    lastError,
    refreshNow: executePoll,
  };
}
