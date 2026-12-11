import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createTask } from '../services/taskService';
import { createWakeListener, speak, voiceSupport } from '../services/voiceService';
import { describeAdded, describeToday, parseVoiceCommand, voiceTaskDraft, WAKE_PHRASE } from '../utils/voice';

/**
 * "Hey Sivi": while switched on in Settings, listens for the wake phrase and
 * reads out today's tasks, or adds one ("Hey Sivi, add call mom at 5pm").
 *
 * status: 'off' | 'unsupported' | 'starting' | 'listening' | 'speaking' | 'denied' | 'error'
 */
export function useVoiceAssistant(tasks, settings, todayKey, toast) {
  const supported = voiceSupport().listen;
  const enabled = !!settings.voiceAssistant && settings.loaded;
  const [status, setStatus] = useState(supported ? 'off' : 'unsupported');
  const listenerRef = useRef(null);

  // The listener lives for as long as the assistant is on; it reads the latest data through this ref.
  const latest = useRef({ tasks, settings, todayKey, toast });
  latest.current = { tasks, settings, todayKey, toast };

  const say = useCallback(async (text) => {
    const listener = listenerRef.current;
    listener?.pause(); // so it doesn't hear itself
    setStatus('speaking');
    await speak(text);
    if (listener) {
      setStatus('listening');
      listener.resume();
    } else {
      setStatus(latest.current.settings.voiceAssistant ? 'listening' : 'off');
    }
  }, []);

  const readToday = useCallback(() => {
    const { tasks: list, settings: s, todayKey: day } = latest.current;
    return say(describeToday(list || [], day, { name: s.name }));
  }, [say]);

  const handle = useCallback(
    async (command) => {
      if (command.action === 'today') return readToday();
      const { settings: s, todayKey: day, toast: t } = latest.current;
      const draft = voiceTaskDraft(command.text, { todayKey: day, settings: s });
      if (!draft.title) return say('What should the task be called?');
      try {
        await createTask(draft);
        t?.success(`Added "${draft.title}" by voice.`);
        return say(describeAdded(draft, day));
      } catch (err) {
        t?.error(`Couldn't add that task: ${err.message}`);
        return say("Sorry, I couldn't add that task.");
      }
    },
    [readToday, say],
  );

  useEffect(() => {
    if (!supported || !enabled) {
      setStatus(supported ? 'off' : 'unsupported');
      return undefined;
    }
    const listener = createWakeListener({
      onPhrase: (alternatives) => {
        const command = alternatives.map(parseVoiceCommand).find(Boolean);
        if (command) handle(command);
      },
      onState: (state) => {
        if (state === 'listening') setStatus((s) => (s === 'speaking' ? s : 'listening'));
        else if (state === 'denied') {
          setStatus('denied');
          latest.current.toast?.error(`Daybook can't use the microphone, so "${WAKE_PHRASE}" won't work. Allow it in the browser's site settings.`);
        } else if (state === 'error') setStatus('error');
      },
    });
    listenerRef.current = listener;
    setStatus('starting');
    listener.start();
    return () => {
      listener.stop();
      listenerRef.current = null;
    };
  }, [supported, enabled, handle]);

  return useMemo(() => ({ status, supported, readToday }), [status, supported, readToday]);
}
