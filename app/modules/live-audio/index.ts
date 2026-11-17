// Native player for live call audio (ios/LiveAudioModule.swift). Null until the app is rebuilt with it,
// so an older build simply stays silent instead of crashing.
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface LiveAudioNative {
  /** Starts the audio engine (plays even when the ring/silent switch is on). */
  start(): boolean;
  stop(): void;
  setMuted(muted: boolean): void;
  setRinging(on: boolean): void;
  /** track 0 = the business, 1 = Dialess (the AI). payload = base64 8 kHz mu-law, as Twilio sends it. */
  push(track: number, payload: string): void;
  /** Reads a translated line aloud; who = 'ai' or 'business' (two voices). Missing on builds before 17 Nov evening. */
  speak?(text: string, lang: string, who: string): void;
  stopSpeaking?(): void;
}

export const LiveAudio = requireOptionalNativeModule<LiveAudioNative>('LiveAudio');
