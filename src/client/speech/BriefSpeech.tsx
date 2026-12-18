'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { pickVoice } from './voice';

interface SpeechSource {
  text: string;
  /** BCP 47 tag, e.g. de-DE or en-GB. */
  lang: string;
}

interface BriefSpeechApi {
  /** The browser can speak (Web Speech API). */
  supported: boolean;
  speaking: boolean;
  /** Whether tapping the Brief tab reads the brief (a per-device setting, on by default). */
  autoRead: boolean;
  setAutoRead: (on: boolean) => void;
  /** The Brief screen hands over what to say; returns a function that withdraws it. */
  register: (source: SpeechSource) => () => void;
  /** Read the brief now. Call it from inside a tap. */
  play: () => void;
  /** The Brief tab was tapped: read now if the screen is already open, else as soon as it is. */
  playOnOpen: () => void;
  stop: () => void;
}

const STORAGE_KEY = 'pantry.readBrief';
/** How long a tap on the Brief tab may wait for the screen to arrive. */
const PENDING_MS = 10_000;
/** Set when the PIN is accepted: the next Brief this tab opens is the one right after unlocking. */
const UNLOCK_KEY = 'pantry.readAfterUnlock';
const UNLOCK_MS = 30_000;
/** A reading that has not started by then (and is not queued) was silently refused. */
const START_MS = 1_500;

const listeners = new Set<() => void>();
function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener('storage', callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', callback);
  };
}
const readSetting = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
};
const noSubscribe = () => () => {};

/**
 * Called by the PIN screen when the PIN was accepted: the Brief that opens next should read
 * itself. Respects the per-device setting.
 */
export function readBriefAfterUnlock() {
  try {
    if (readSetting()) sessionStorage.setItem(UNLOCK_KEY, String(Date.now()));
  } catch {
    /* storage blocked: the brief just is not read after unlocking */
  }
}

/**
 * WebKit browsers (Safari, and every browser on iOS) need the unlock below. Chrome and Edge keep
 * a page allowed to speak after any tap, and the silent utterance only slows them down: the
 * reading queued behind it starts about 8 seconds late.
 */
function needsSpeechUnlock() {
  const ua = navigator.userAgent;
  return /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
}

/**
 * Safari only lets a page speak after speech was started from inside a tap or key press, and
 * then lets it speak freely for the rest of that page's life. A silent utterance spoken right in
 * the handler is enough to open that door, so a reading started later (once the screen has
 * loaded) is allowed. Call it synchronously from the event handler, before any await.
 */
export function unlockSpeech() {
  if (!('speechSynthesis' in window) || !readSetting() || !needsSpeechUnlock()) return;
  const silent = new SpeechSynthesisUtterance(' ');
  silent.volume = 0;
  window.speechSynthesis.speak(silent);
}
function takeUnlockFlag(): boolean {
  try {
    const at = Number(sessionStorage.getItem(UNLOCK_KEY));
    sessionStorage.removeItem(UNLOCK_KEY);
    return at > 0 && Date.now() - at < UNLOCK_MS;
  } catch {
    return false;
  }
}

const BriefSpeechContext = createContext<BriefSpeechApi | null>(null);

export function useBriefSpeech(): BriefSpeechApi {
  const ctx = useContext(BriefSpeechContext);
  if (!ctx) throw new Error('useBriefSpeech needs <BriefSpeechProvider>');
  return ctx;
}

/**
 * Reads the brief with the browser's own voices (speechSynthesis), so it works offline and costs
 * nothing. Browsers only allow speech that follows a tap, so the Brief tab starts it from its
 * click handler; when the screen is not open yet the tap is remembered and the screen finishes
 * the job as soon as it mounts.
 */
export function BriefSpeechProvider({ children }: { children: React.ReactNode }) {
  const supported = useSyncExternalStore(
    noSubscribe,
    () => 'speechSynthesis' in window,
    () => false,
  );
  const autoRead = useSyncExternalStore(subscribe, readSetting, () => true);
  const [speaking, setSpeaking] = useState(false);
  const source = useRef<SpeechSource | null>(null);
  const pendingAt = useRef<number | null>(null);
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disarm = useRef<(() => void) | null>(null);
  const speakRef = useRef<(s: SpeechSource) => void>(() => {});

  const clearGuards = useCallback(() => {
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
    disarm.current?.();
    disarm.current = null;
  }, []);

  const stop = useCallback(() => {
    clearGuards();
    pendingAt.current = null;
    current.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [clearGuards]);

  const speak = useCallback(
    (s: SpeechSource, retryOnTouch = false) => {
      if (!('speechSynthesis' in window)) return;
      const synth = window.speechSynthesis;
      clearGuards();
      // Only a real reading is cancelled. The silent utterance that unlocked speech may still be in
      // flight (a slow voice), and cancelling it takes the reading queued behind it down too, so
      // the reading just waits its turn behind it.
      if (current.current && (synth.speaking || synth.pending)) synth.cancel();
      const utterance = new SpeechSynthesisUtterance(s.text);
      utterance.lang = s.lang;
      const voice = pickVoice(synth.getVoices(), s.lang);
      if (voice) utterance.voice = voice;
      // Events of an utterance that was cancelled or replaced must not touch the new state.
      const done = () => {
        if (current.current !== utterance) return;
        current.current = null;
        setSpeaking(false);
      };
      // A page that was just loaded (after unlocking) has had no tap yet, so the browser may refuse.
      // Then the first touch or key press on the screen starts the reading instead.
      const blocked = () => {
        if (current.current !== utterance) return;
        // A voice that is still loading (Chrome's network voices can take a few seconds) has
        // been accepted: the browser reports it as pending or speaking. Only silence is a refusal.
        if (synth.speaking || synth.pending) return;
        done();
        synth.cancel();
        const go = () => {
          clearGuards();
          // After the tap's own handler: a tap on the Read aloud button must not be undone by it.
          setTimeout(() => {
            if (!current.current) speakRef.current(s);
          }, 0);
        };
        const events = ['pointerdown', 'keydown'] as const;
        events.forEach((e) => window.addEventListener(e, go, { capture: true, once: true }));
        disarm.current = () =>
          events.forEach((e) => window.removeEventListener(e, go, { capture: true }));
      };
      utterance.onstart = () => {
        if (watchdog.current) clearTimeout(watchdog.current);
        watchdog.current = null;
        if (current.current === utterance) setSpeaking(true);
      };
      utterance.onend = done;
      utterance.onerror = (e) => {
        if (retryOnTouch && e.error === 'not-allowed') blocked();
        else done();
      };
      current.current = utterance;
      setSpeaking(true);
      synth.speak(utterance);
      if (retryOnTouch) watchdog.current = setTimeout(blocked, START_MS);
    },
    [clearGuards],
  );

  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  const play = useCallback(() => {
    if (source.current) speak(source.current);
  }, [speak]);

  const playOnOpen = useCallback(() => {
    if (!('speechSynthesis' in window)) return;
    if (source.current) return speak(source.current);
    // The screen is still loading. Speaking a silent utterance now, inside the tap, unlocks
    // speech on Safari for the real one that follows.
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
    unlockSpeech();
    pendingAt.current = Date.now();
  }, [speak]);

  const register = useCallback(
    (next: SpeechSource) => {
      source.current = next;
      const at = pendingAt.current;
      pendingAt.current = null;
      if (takeUnlockFlag()) speak(next, true);
      else if (at !== null && Date.now() - at < PENDING_MS) speak(next);
      return () => {
        if (source.current === next) source.current = null;
      };
    },
    [speak],
  );

  const setAutoRead = useCallback(
    (on: boolean) => {
      try {
        localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
      } catch {
        /* storage blocked: the setting just does not persist */
      }
      listeners.forEach((l) => l());
      if (!on) stop();
    },
    [stop],
  );

  const value = useMemo(
    () => ({ supported, speaking, autoRead, setAutoRead, register, play, playOnOpen, stop }),
    [supported, speaking, autoRead, setAutoRead, register, play, playOnOpen, stop],
  );
  return <BriefSpeechContext.Provider value={value}>{children}</BriefSpeechContext.Provider>;
}
