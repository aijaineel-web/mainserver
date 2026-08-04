import { useCallback, useEffect, useRef, useState } from 'react';
import {
  containsWakeWord,
  parseVoiceCommand,
  stripWakeWord,
} from '../lib/nlp';
import type { ParsedVoiceCommand } from '../types';
import {
  getSpeechRecognition,
  isSpeechSupported,
  type SpeechRecognitionEventLike,
} from '../lib/speech';

export type ListeningMode = 'idle' | 'wake' | 'command' | 'meeting';

interface UseVoiceOptions {
  enabled: boolean;
  meetingActive: boolean;
  onCommand: (command: ParsedVoiceCommand, transcript: string) => void;
  onMeetingTranscript?: (chunk: string, full: string) => void;
  onWake?: () => void;
  onStatus?: (message: string) => void;
}

export function useVoiceAssistant({
  enabled,
  meetingActive,
  onCommand,
  onMeetingTranscript,
  onWake,
  onStatus,
}: UseVoiceOptions) {
  const [mode, setMode] = useState<ListeningMode>('idle');
  const [supported] = useState(() => isSpeechSupported());
  const [lastHeard, setLastHeard] = useState('');
  const [isMicActive, setIsMicActive] = useState(false);
  const recognitionRef = useRef<InstanceType<NonNullable<ReturnType<typeof getSpeechRecognition>>> | null>(null);
  const meetingTranscriptRef = useRef('');
  const shouldRestartRef = useRef(true);
  const modeRef = useRef<ListeningMode>('idle');
  const meetingActiveRef = useRef(meetingActive);
  const enabledRef = useRef(enabled);
  const onCommandRef = useRef(onCommand);
  const onMeetingTranscriptRef = useRef(onMeetingTranscript);
  const onWakeRef = useRef(onWake);
  const onStatusRef = useRef(onStatus);

  useEffect(() => {
    meetingActiveRef.current = meetingActive;
  }, [meetingActive]);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);
  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);
  useEffect(() => {
    onMeetingTranscriptRef.current = onMeetingTranscript;
  }, [onMeetingTranscript]);
  useEffect(() => {
    onWakeRef.current = onWake;
  }, [onWake]);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const setListeningMode = useCallback((next: ListeningMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const stopRecognition = useCallback(() => {
    shouldRestartRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      /* ignore */
    }
    recognitionRef.current = null;
    setIsMicActive(false);
  }, []);

  const startRecognition = useCallback(
    (nextMode: ListeningMode) => {
      const Ctor = getSpeechRecognition();
      if (!Ctor) {
        onStatusRef.current?.('Speech recognition is not supported in this browser.');
        return;
      }

      shouldRestartRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }

      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      recognitionRef.current = recognition;
      setListeningMode(nextMode);
      setIsMicActive(true);

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) finalChunk += text;
          else interim += text;
        }

        const heard = (finalChunk || interim).trim();
        if (heard) setLastHeard(heard);

        if (modeRef.current === 'meeting') {
          if (finalChunk.trim()) {
            meetingTranscriptRef.current = `${meetingTranscriptRef.current} ${finalChunk}`.trim();
            onMeetingTranscriptRef.current?.(
              finalChunk.trim(),
              meetingTranscriptRef.current,
            );
          }
          return;
        }

        if (!finalChunk.trim()) return;
        const finalText = finalChunk.trim();

        if (modeRef.current === 'wake') {
          if (containsWakeWord(finalText)) {
            onWakeRef.current?.();
            onStatusRef.current?.('Listening… say your request.');
            setListeningMode('command');
            const rest = stripWakeWord(finalText);
            if (rest.length > 3) {
              const command = parseVoiceCommand(rest);
              onCommandRef.current(command, rest);
              setListeningMode('wake');
            }
          }
          return;
        }

        if (modeRef.current === 'command') {
          const command = parseVoiceCommand(finalText);
          onCommandRef.current(command, finalText);
          if (!meetingActiveRef.current) {
            setListeningMode(enabledRef.current ? 'wake' : 'idle');
          }
        }
      };

      recognition.onerror = (event: Event & { error?: string }) => {
        const err = event.error ?? 'unknown';
        if (err === 'not-allowed') {
          onStatusRef.current?.('Microphone permission denied.');
          shouldRestartRef.current = false;
          setIsMicActive(false);
          setListeningMode('idle');
          return;
        }
        if (err === 'no-speech' || err === 'aborted') return;
        onStatusRef.current?.(`Voice error: ${err}`);
      };

      recognition.onend = () => {
        setIsMicActive(false);
        if (!shouldRestartRef.current) return;
        if (meetingActiveRef.current) {
          setTimeout(() => startRecognition('meeting'), 200);
          return;
        }
        if (enabledRef.current && modeRef.current !== 'idle') {
          setTimeout(() => startRecognition(modeRef.current === 'command' ? 'command' : 'wake'), 250);
        }
      };

      try {
        recognition.start();
      } catch {
        /* already started */
      }
    },
    [setListeningMode],
  );

  const startWakeListening = useCallback(() => {
    if (!supported) return;
    meetingTranscriptRef.current = '';
    startRecognition('wake');
    onStatusRef.current?.('Wake word armed — say “Hi Sage”.');
  }, [startRecognition, supported]);

  const startPushToTalk = useCallback(() => {
    if (!supported) {
      onStatusRef.current?.('Speech recognition is not supported in this browser.');
      return;
    }
    startRecognition('command');
    onStatusRef.current?.('Listening to your request…');
  }, [startRecognition, supported]);

  const startMeetingListening = useCallback(() => {
    meetingTranscriptRef.current = '';
    startRecognition('meeting');
    onStatusRef.current?.('Meeting recording — transcription in progress.');
  }, [startRecognition]);

  const stopMeetingListening = useCallback(() => {
    const full = meetingTranscriptRef.current;
    stopRecognition();
    if (enabledRef.current) {
      setTimeout(() => startWakeListening(), 300);
    } else {
      setListeningMode('idle');
    }
    return full;
  }, [startWakeListening, stopRecognition, setListeningMode]);

  useEffect(() => {
    if (!supported) return;
    if (meetingActive) return;
    if (enabled) {
      startWakeListening();
    } else {
      stopRecognition();
      setListeningMode('idle');
    }
    return () => {
      shouldRestartRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
    };
  }, [enabled, meetingActive, supported, startWakeListening, stopRecognition, setListeningMode]);

  return {
    supported,
    mode,
    lastHeard,
    isMicActive,
    startPushToTalk,
    startMeetingListening,
    stopMeetingListening,
    startWakeListening,
    stopRecognition,
    getMeetingTranscript: () => meetingTranscriptRef.current,
  };
}
