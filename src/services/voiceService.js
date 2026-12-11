/**
 * Microphone and speaker for the "Hey Sivi" assistant, on top of the browser's
 * Web Speech API. Recognition exists in Chrome and Edge (desktop and Android
 * Chrome); speech output exists almost everywhere.
 */

import { platform } from '../platform/alerts';

// The Android and Windows apps' web views have the API but no speech service behind it, so it only works in a browser.
const recognitionClass = () =>
  typeof window !== 'undefined' && platform === 'web' ? window.SpeechRecognition || window.webkitSpeechRecognition : undefined;

export const voiceSupport = () => ({
  listen: !!recognitionClass(),
  speak: typeof window !== 'undefined' && 'speechSynthesis' in window,
});

/** Reads text aloud. Resolves when it has finished (or straight away if speech isn't available). */
export function speak(text, { lang } = {}) {
  if (!voiceSupport().speak) return Promise.resolve();
  return new Promise((resolve) => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang || navigator.language || 'en-US';
    utterance.rate = 1;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

export const stopSpeaking = () => voiceSupport().speak && window.speechSynthesis.cancel();

/**
 * Listens continuously and hands every finished phrase to onPhrase. Browsers end a
 * recognition session after a stretch of silence, so it restarts itself, backing
 * off when it keeps failing. pause()/resume() keep it from hearing its own voice.
 *
 * onState receives 'listening' | 'paused' | 'stopped' | 'denied' | 'error'.
 */
export function createWakeListener({ onPhrase, onState = () => {}, lang } = {}) {
  const Recognition = recognitionClass();
  if (!Recognition) return null;

  let recognition = null;
  let wanted = false; // should be listening
  let paused = false;
  let failures = 0;
  let restartTimer = null;

  const start = () => {
    clearTimeout(restartTimer);
    if (!wanted || paused || recognition) return;
    const r = new Recognition();
    r.continuous = true;
    r.interimResults = false;
    r.maxAlternatives = 3;
    r.lang = lang || navigator.language || 'en-US';

    r.onstart = () => onState('listening');
    r.onresult = (event) => {
      failures = 0;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result.isFinal) continue;
        const alternatives = Array.from(result, (alt) => alt.transcript);
        onPhrase(alternatives);
      }
    };
    r.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        wanted = false;
        onState('denied');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        failures += 1;
        if (failures >= 5) onState('error');
      }
    };
    r.onend = () => {
      recognition = null;
      if (!wanted) return onState('stopped');
      if (paused) return onState('paused');
      // Quick restart after a normal timeout; slower after repeated errors.
      const delay = failures ? Math.min(30000, 1000 * 2 ** failures) : 250;
      restartTimer = setTimeout(start, delay);
      return undefined;
    };

    recognition = r;
    try {
      r.start();
    } catch {
      recognition = null;
      restartTimer = setTimeout(start, 1000);
    }
  };

  const halt = () => {
    clearTimeout(restartTimer);
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        /* already stopped */
      }
    }
  };

  return {
    start() {
      wanted = true;
      paused = false;
      failures = 0;
      start();
    },
    stop() {
      wanted = false;
      halt();
      onState('stopped');
    },
    pause() {
      paused = true;
      halt();
    },
    resume() {
      paused = false;
      start();
    },
  };
}
