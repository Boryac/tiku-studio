import { useEffect } from 'react';
import { sendPresenceHeartbeat } from '../utils/api';

const HEARTBEAT_INTERVAL = 30_000;
const IDLE_INTERVAL = 300_000;

export function usePresence(userId: number | null) {
  useEffect(() => {
    if (userId === null) return;
    const controller = new AbortController();
    let lastActivity = performance.now();
    let activityPending = document.visibilityState === 'visible';
    let inFlight = false;
    let stopped = false;

    function heartbeat() {
      if (stopped || inFlight || !navigator.onLine || document.visibilityState !== 'visible') return;
      inFlight = true;
      const active = activityPending;
      activityPending = false;
      void sendPresenceHeartbeat(userId!, active, controller.signal)
        .catch((error: { status?: number }) => {
          if (error.status === 401 || error.status === 403 || error.status === 400) stopped = true;
          if (active) activityPending = true;
        })
        .finally(() => { inFlight = false; });
    }

    function markActivity(event: Event) {
      if (!event.isTrusted || document.visibilityState !== 'visible') return;
      const now = performance.now();
      const wasIdle = now - lastActivity >= IDLE_INTERVAL;
      lastActivity = now;
      activityPending = true;
      if (wasIdle) heartbeat();
    }

    function onVisible() {
      if (document.visibilityState !== 'visible') return;
      lastActivity = performance.now();
      activityPending = true;
      heartbeat();
    }

    const activityEvents = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    activityEvents.forEach(event => document.addEventListener(event, markActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', heartbeat);
    const timer = window.setInterval(heartbeat, HEARTBEAT_INTERVAL);
    heartbeat();
    return () => {
      stopped = true;
      controller.abort();
      window.clearInterval(timer);
      activityEvents.forEach(event => document.removeEventListener(event, markActivity, true));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', heartbeat);
    };
  }, [userId]);
}
