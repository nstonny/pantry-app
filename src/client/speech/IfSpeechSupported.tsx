'use client';

import { useBriefSpeech } from './BriefSpeech';

/** Renders its children only in a browser that can speak (Web Speech API). */
export function IfSpeechSupported({ children }: { children: React.ReactNode }) {
  return useBriefSpeech().supported ? children : null;
}
