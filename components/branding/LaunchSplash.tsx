import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { registerDialogBack } from '../../utils/dialogNavigation';
import { LogoCF } from './LogoCF';
import { LaunchFinancialMark } from './LaunchFinancialMark';

declare const __CF_SPLASH_VIDEO_PRESENT__: boolean;
const HAS_VIDEO = typeof __CF_SPLASH_VIDEO_PRESENT__ !== 'undefined' && __CF_SPLASH_VIDEO_PRESENT__;
const VECTOR_DURATION_MS = 4200;
const VIDEO_STARTUP_MS = 1600;
const HARD_LIMIT_MS = 12000;

function shouldPlayIntro() {
  if (typeof window === 'undefined') return false;
  const { pathname, search, hash } = window.location;
  return pathname === '/' && !search && !hash
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Auth mounts independently. Explicit routes bypass the intro, even if delivered later. */
export function LaunchSplash() {
  const location = useLocation();
  const [visible, setVisible] = useState(shouldPlayIntro);
  const [phase, setPhase] = useState<'waiting' | 'video' | 'vector'>(HAS_VIDEO ? 'waiting' : 'vector');
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useCallback(() => setVisible(false), []);

  useEffect(() => {
    if (location.pathname !== '/' || location.search || location.hash) dismiss();
  }, [location.pathname, location.search, location.hash, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const element = dialog.current;
    if (!element || typeof element.showModal !== 'function') { dismiss(); return; }
    try { if (!element.open) element.showModal(); } catch { dismiss(); return; }
    const back = registerDialogBack(dismiss);
    // MainActivity also emits this event while the MFA gate has unmounted App.
    // Capture it before the regular App listener so one gesture closes only the intro.
    const onNativeBack = (event: Event) => {
      if (!element.open) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    };
    window.addEventListener('capitalflow:android-back', onNativeBack, true);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = (event: MediaQueryListEvent) => { if (event.matches) dismiss(); };
    const onHidden = () => { if (document.visibilityState === 'hidden') dismiss(); };
    motion.addEventListener('change', onMotion);
    document.addEventListener('visibilitychange', onHidden);
    const hardTimer = window.setTimeout(dismiss, HARD_LIMIT_MS);
    return () => {
      window.removeEventListener('capitalflow:android-back', onNativeBack, true);
      back.dispose();
      window.clearTimeout(hardTimer);
      motion.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', onHidden);
      if (element.open) element.close();
    };
  }, [visible, dismiss]);

  useEffect(() => {
    if (!visible || phase === 'video') return;
    const timer = window.setTimeout(
      phase === 'waiting' ? () => setPhase('vector') : dismiss,
      phase === 'waiting' ? VIDEO_STARTUP_MS : VECTOR_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [visible, phase, dismiss]);

  if (!visible) return null;
  return (
    <dialog ref={dialog} aria-label="Abertura CapitalFlow" className="cf-video-splash"
      onCancel={event => { event.preventDefault(); dismiss(); }}>
      <div className="cf-video-splash-stage">
        {phase === 'vector' ? <LaunchFinancialMark /> : <LogoCF className="cf-intro-logo" />}
        {HAS_VIDEO && phase !== 'vector' && <video src="/assets/splash-cf.mp4" muted autoPlay playsInline preload="auto"
          aria-hidden="true" tabIndex={-1} className={phase === 'video' ? 'cf-video-splash-media is-playing' : 'cf-video-splash-media'}
          onPlaying={() => setPhase(current => current === 'waiting' ? 'video' : current)}
          onEnded={dismiss} onError={() => setPhase('vector')} onAbort={() => setPhase('vector')} />}
        <button autoFocus type="button" className="cf-video-splash-skip" onClick={dismiss}>Pular abertura</button>
      </div>
    </dialog>
  );
}
