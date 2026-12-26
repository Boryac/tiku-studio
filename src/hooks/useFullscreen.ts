import { useCallback, useEffect, useRef, useState } from 'react';

interface DocWithWebkit extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface ElWithWebkit extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface ScreenOrientationWithLock extends ScreenOrientation {
  lock?: (orientation: string) => Promise<void>;
}

function isPhoneDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const shortSide = Math.min(window.screen.width, window.screen.height);
  if (shortSide >= 600) return false;
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isMobileUA = /Android.*Mobile|iPhone|iPod|HarmonyOS/i.test(navigator.userAgent);
  return isCoarse || isMobileUA;
}

function lockPhonePortrait(): void {
  if (!isPhoneDevice()) return;
  const orient = window.screen?.orientation as ScreenOrientationWithLock | undefined;
  if (!orient?.lock) return;
  orient.lock('portrait-primary').catch(() => {
    orient.lock?.('portrait').catch(() => {});
  });
}

function unlockOrientation(): void {
  try {
    window.screen?.orientation?.unlock?.();
  } catch {
    // Ignore unsupported browsers
  }
}

export function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const usingNativeRef = useRef(false);

  const getNativeFullscreen = () => {
    const doc = document as DocWithWebkit;
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  };

  useEffect(() => {
    const onChange = () => {
      const nativeActive = getNativeFullscreen();
      if (nativeActive) {
        usingNativeRef.current = true;
        setIsFullscreen(true);
      } else if (usingNativeRef.current) {
        usingNativeRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  // Apply immersive fullscreen attribute, lock portrait on phones only, and block edge-swipe gestures
  useEffect(() => {
    const root = document.documentElement;
    if (!isFullscreen) {
      root.removeAttribute('data-borv-fullscreen');
      unlockOrientation();
      return;
    }
    root.setAttribute('data-borv-fullscreen', 'true');
    lockPhonePortrait();

    const edgeTouchRef = { isEdge: false };
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      const edgeZone = 28;
      edgeTouchRef.isEdge = t.clientX < edgeZone || t.clientX > window.innerWidth - edgeZone;
      if (edgeTouchRef.isEdge && e.cancelable) {
        e.preventDefault();
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (edgeTouchRef.isEdge && e.cancelable) {
        e.preventDefault();
      }
    };
    const onTouchEnd = () => {
      edgeTouchRef.isEdge = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      root.removeAttribute('data-borv-fullscreen');
      unlockOrientation();
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(() => {
    const doc = document as DocWithWebkit;
    const el = document.documentElement as ElWithWebkit;

    if (isFullscreen) {
      unlockOrientation();
      const wasNative = getNativeFullscreen();
      if (wasNative) {
        try {
          if (doc.exitFullscreen) {
            const p = doc.exitFullscreen();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } else if (doc.webkitExitFullscreen) {
            const p = doc.webkitExitFullscreen();
            if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {});
          }
        } catch {
          // Fall through
        }
      }
      usingNativeRef.current = false;
      setIsFullscreen(false);
      return;
    }

    // Call requestFullscreen synchronously with NO options so iPadOS Safari/WebKit accepts user gesture
    let calledNative = false;
    try {
      if (el.requestFullscreen) {
        calledNative = true;
        const p = el.requestFullscreen();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            usingNativeRef.current = true;
            lockPhonePortrait();
          }).catch(() => {
            // Native fullscreen rejected (e.g. iPadOS Safari / standalone PWA) -> stay in immersive pseudo-fullscreen
            usingNativeRef.current = false;
          });
        }
      } else if (el.webkitRequestFullscreen) {
        calledNative = true;
        el.webkitRequestFullscreen();
      }
    } catch {
      calledNative = false;
    }
    if (!calledNative) {
      usingNativeRef.current = false;
    }
    setIsFullscreen(true);
  }, [isFullscreen]);

  return { isFullscreen, toggleFullscreen };
}
