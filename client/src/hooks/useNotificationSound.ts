import { useCallback, useEffect, useRef } from "react";

// Builds a tiny WAV chime at runtime (no asset to ship). Playing through a real
// <audio> element is more reliable in background tabs than a raw AudioContext,
// which browsers may suspend when the tab is hidden.
function buildChimeDataUrl(): string {
  const sampleRate = 22050;
  const duration = 0.45;
  const numSamples = Math.floor(sampleRate * duration);
  const bytesPerSample = 2;
  const dataSize = numSamples * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  // WAV header (mono, 16-bit PCM)
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  const twoPi = Math.PI * 2;
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 0.14) {
      // First tone — higher "ding"
      const env = Math.min(1, t / 0.01) * Math.exp(-t * 12);
      sample = Math.sin(twoPi * 880 * t) * env;
    } else if (t < 0.42) {
      // Second tone — lower "dong"
      const local = t - 0.14;
      const env = Math.min(1, local / 0.01) * Math.exp(-local * 9);
      sample = Math.sin(twoPi * 660 * t) * env;
    }
    view.setInt16(44 + i * bytesPerSample, Math.max(-1, Math.min(1, sample)) * 0.32 * 0x7fff, true);
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

// Generates a pleasant two-tone notification chime so no audio file has to be
// shipped.
//
// Browsers refuse to play audio until the user has interacted with the page, so
// we keep ONE persistent <audio> element and "unlock" it on the first gesture.
// Once an element has been unlocked, later programmatic play() calls (e.g. when
// an SSE notification arrives while the tab is in the background) are allowed.
export function useNotificationSound() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const unlockedRef = useRef(false);

  useEffect(() => {
    const url = buildChimeDataUrl();
    urlRef.current = url;
    unlockedRef.current = false;

    const audio = new Audio(url);
    audio.preload = "auto";
    audio.setAttribute("playsinline", "true");
    audio.style.display = "none";
    audioRef.current = audio;
    document.body.appendChild(audio);

    return () => {
      try {
        audio.pause();
      } catch {
        // ignore
      }
      audio.remove();
      audioRef.current = null;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, []);

  // Must be called from inside a real user gesture (click / keydown / tap).
  const unlock = useCallback(async () => {
    if (unlockedRef.current) return true;
    const audio = audioRef.current;
    if (!audio) return false;
    try {
      audio.currentTime = 0;
      // A tiny but non-zero volume keeps this an "audible" play, which is what
      // lets the browser mark the element as allowed for later playback.
      audio.volume = 0.001;
      await audio.play();
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 1;
      unlockedRef.current = true;
      return true;
    } catch {
      return false;
    }
  }, []);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return false;
    try {
      audio.currentTime = 0;
      audio.volume = 1;
      await audio.play();
      unlockedRef.current = true;
      return true;
    } catch {
      return false;
    }
  }, []);

  // Any first interaction unlocks playback for the rest of the session.
  useEffect(() => {
    const handler = () => void unlock();
    const events = ["pointerdown", "keydown", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, handler, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, handler));
  }, [unlock]);

  return { play, unlock };
}
