import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogoCF } from './LogoCF';
import { useLocation } from 'react-router-dom';
import { registerDialogBack } from '../../utils/dialogNavigation';

const STARTUP_LIMIT_MS = 1800;
const HARD_LIMIT_MS = 12000;

function shouldPlayIntro() {
  if (typeof window === 'undefined') return false;
  const { pathname, search, hash } = window.location;
  // Never delay a deep link, recovery link or native quick action.
  return pathname === '/' && !search && !hash
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A dismissible intro only. The application and its auth gate mount independently. */
export function LaunchSplash() {
  const location = useLocation();
  const [visible, setVisible] = useState(shouldPlayIntro);
  const [playing, setPlaying] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const startupTimer = useRef<number | undefined>(undefined);
  const dismiss = useCallback(() => setVisible(false), []);

  useEffect(() => {
    if (location.pathname !== '/' || location.search || location.hash) dismiss();
  }, [location.pathname, location.search, location.hash, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const element = dialog.current;
    if (!element || typeof element.showModal !== 'function') { dismiss(); return; }
    try { if (!element.open) element.showModal(); }
    catch { dismiss(); return; }
    const back = registerDialogBack(dismiss);
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (event: MediaQueryListEvent) => { if (event.matches) dismiss(); };
    motionPreference.addEventListener('change', onMotionChange);
    startupTimer.current = window.setTimeout(dismiss, STARTUP_LIMIT_MS);
    const hardTimer = window.setTimeout(dismiss, HARD_LIMIT_MS);
    return () => {
      back.dispose();
      window.clearTimeout(startupTimer.current);
      window.clearTimeout(hardTimer);
      motionPreference.removeEventListener('change', onMotionChange);
      if (element.open) element.close();
    };
  }, [visible, dismiss]);

  if (!visible) return null;
  return (
    <dialog ref={dialog} aria-label="Abertura CapitalFlow"
      onCancel={event => { event.preventDefault(); dismiss(); }}
      className="cf-video-splash">
      <div className="cf-video-splash-stage">
        <div className="cf-video-splash-fallback" aria-hidden="true">
          <LogoCF className="h-48 w-48 max-w-full" />
        </div>
        <video src="/assets/splash-cf.mp4" muted autoPlay playsInline preload="auto"
          aria-hidden="true" tabIndex={-1}
          className={playing ? 'cf-video-splash-media is-playing' : 'cf-video-splash-media'}
          onPlaying={() => { window.clearTimeout(startupTimer.current); setPlaying(true); }}
          onEnded={dismiss} onError={dismiss} onAbort={dismiss} />
        <button type="button" className="cf-video-splash-skip" onClick={dismiss}>Pular abertura</button>
      </div>
    </dialog>
  );
}
