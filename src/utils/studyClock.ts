import { useCallback, useEffect, useRef, useState } from 'react';

export const CAP_ANSWER_TIME_MS = 60_000;
const IDLE_PAUSE_MS = 300_000;

export function capDurationMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(CAP_ANSWER_TIME_MS, Math.round(ms));
}

export function getLogicalDayNumber(date = new Date(), rolloverHour = 4): number {
  const shifted = new Date(date.getTime() - rolloverHour * 3_600_000);
  return Math.floor(Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate()) / 86_400_000);
}

export function getLogicalDateKey(date = new Date(), rolloverHour = 4): string {
  const shifted = new Date(date.getTime() - rolloverHour * 3_600_000);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, '0');
  const d = String(shifted.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function useStudyClock(questionKey: string): {
  markInteraction: () => void;
  getElapsedMs: () => number;
  isPaused: boolean;
} {
  const [isPaused, setIsPaused] = useState(false);
  const startedRef = useRef(false);
  const activeStartRef = useRef<number | null>(null);
  const accumulatedRef = useRef(0);
  const idleTimerRef = useRef<number | null>(null);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const pause = useCallback(() => {
    clearIdleTimer();
    if (activeStartRef.current !== null) {
      accumulatedRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = null;
    }
    setIsPaused(true);
  }, [clearIdleTimer]);

  const scheduleIdlePause = useCallback(() => {
    clearIdleTimer();
    if (typeof window === 'undefined') return;
    idleTimerRef.current = window.setTimeout(() => {
      pause();
    }, IDLE_PAUSE_MS);
  }, [clearIdleTimer, pause]);

  const markInteraction = useCallback(() => {
    const now = Date.now();
    startedRef.current = true;
    if (activeStartRef.current === null) {
      activeStartRef.current = now;
      setIsPaused(false);
    }
    scheduleIdlePause();
  }, [scheduleIdlePause]);

  const getElapsedMs = useCallback(() => {
    if (!startedRef.current) return 0;
    const running = activeStartRef.current !== null ? Date.now() - activeStartRef.current : 0;
    return capDurationMs(accumulatedRef.current + running);
  }, []);

  useEffect(() => {
    clearIdleTimer();
    startedRef.current = false;
    activeStartRef.current = null;
    accumulatedRef.current = 0;
    setIsPaused(false);
  }, [questionKey, clearIdleTimer]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.hidden) {
        pause();
      } else if (startedRef.current) {
        activeStartRef.current = Date.now();
        setIsPaused(false);
        scheduleIdlePause();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearIdleTimer();
    };
  }, [pause, scheduleIdlePause, clearIdleTimer]);

  return { markInteraction, getElapsedMs, isPaused };
}
