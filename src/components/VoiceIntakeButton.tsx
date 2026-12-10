import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { geminiApiClient } from '../services/geminiApiClient.ts';

interface VoiceIntakeButtonProps {
  disabled?: boolean;
  onTranscriptReady: (result: {
    transcript: string;
    suggestedKind: 'lost' | 'found' | null;
    suggestedPlace: string | null;
  }) => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const MAX_RECORD_SECONDS = 45;

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'audio/webm';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Unable to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Voice-to-Report Dictation Control:
 * - Captures microphone audio via MediaRecorder (max 45s) and transcribes server-side via Gemini 3.5 Transcribe
 * - Falls back smoothly to browser Web Speech API when MediaRecorder or server key is unavailable
 * - Announces every status transition in an accessible ARIA live region
 */
export function VoiceIntakeButton({ disabled = false, onTranscriptReady }: VoiceIntakeButtonProps) {
  const [phase, setPhase] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const browserTranscriptRef = useRef<string>('');

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
      speechRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => cleanupMedia, [cleanupMedia]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else if (speechRef.current) {
      speechRef.current.stop();
    }
  }, []);

  const startRecording = async () => {
    if (disabled || phase !== 'idle') return;
    setErrorNote(null);
    setStatusNote(null);
    browserTranscriptRef.current = '';

    // Optionally start silent browser SpeechRecognition backup alongside MediaRecorder
    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (!SpeechCtor) {
        setErrorNote('Voice recording is not supported in this browser.');
        return;
      }
      // Browser SpeechRecognition-only mode
      try {
        const recog = new SpeechCtor();
        recog.lang = 'en-US';
        recog.interimResults = false;
        recog.maxAlternatives = 1;
        recog.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript?.trim() ?? '';
          if (text) {
            onTranscriptReady({ transcript: text, suggestedKind: null, suggestedPlace: null });
            setStatusNote('Voice report transcribed via browser speech recognition.');
          }
        };
        recog.onerror = () => {
          setErrorNote('Could not capture speech. Please check microphone permissions.');
          setPhase('idle');
        };
        recog.onend = () => {
          setPhase('idle');
          speechRef.current = null;
        };
        speechRef.current = recog;
        setPhase('recording');
        setStatusNote('Listening... speak your lost or found item description.');
        recog.start();
      } catch {
        setErrorNote('Unable to start microphone dictation.');
        setPhase('idle');
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMime();
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      chunksRef.current = [];

      if (SpeechCtor) {
        try {
          const backupRecog = new SpeechCtor();
          backupRecog.lang = 'en-US';
          backupRecog.interimResults = false;
          backupRecog.maxAlternatives = 1;
          backupRecog.onresult = (ev) => {
            const parts: string[] = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              const seg = ev.results[i]?.[0]?.transcript;
              if (seg) parts.push(seg.trim());
            }
            browserTranscriptRef.current = parts.join(' ').trim();
          };
          backupRecog.start();
          speechRef.current = backupRecog;
        } catch {
          // Optional backup only
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = chunksRef.current;
        const backupText = browserTranscriptRef.current;
        cleanupMedia();
        setPhase('transcribing');
        setStatusNote('Transcribing voice report with Gemini...');

        try {
          const blob = new Blob(chunks, { type: mimeType });
          if (blob.size < 250) {
            throw new Error('Recording was too short. Hold and speak for at least 2 seconds.');
          }
          const audioBase64 = await blobToBase64(blob);
          const cleanMime = mimeType.split(';')[0].trim();
          const res = await geminiApiClient.transcribeVoiceReport({
            audioBase64,
            mimeType: cleanMime,
          });

          if (res.offlineFallback) {
            if (backupText) {
              onTranscriptReady({
                transcript: backupText,
                suggestedKind: null,
                suggestedPlace: null,
              });
              setStatusNote('Transcribed locally via browser speech recognition.');
            } else {
              setErrorNote(
                'Gemini transcription requires an API key and browser speech fallback captured no words.',
              );
            }
          } else if (res.transcript) {
            onTranscriptReady({
              transcript: res.transcript,
              suggestedKind: res.suggestedKind,
              suggestedPlace: res.suggestedPlace,
            });
            setStatusNote('Voice report transcribed and added to your description.');
          } else {
            setErrorNote('No speech detected. Try speaking closer to your microphone.');
          }
        } catch (err: unknown) {
          if (backupText) {
            onTranscriptReady({
              transcript: backupText,
              suggestedKind: null,
              suggestedPlace: null,
            });
            setStatusNote('Transcribed via browser speech backup.');
          } else {
            setErrorNote(err instanceof Error ? err.message : 'Unable to transcribe audio.');
          }
        } finally {
          setPhase('idle');
          setElapsedSec(0);
        }
      };

      setPhase('recording');
      setElapsedSec(0);
      setStatusNote('Recording... describe the item, color, and where it was lost or found.');
      recorder.start();

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      cleanupMedia();
      setErrorNote('Microphone access denied. Allow mic permission or type your description below.');
      setPhase('idle');
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {phase === 'idle' && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startRecording()}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium rounded-md border border-[var(--cyan)]/45 bg-[var(--ink)] text-[var(--cyan)] hover:bg-[var(--cyan)]/10 disabled:opacity-50 cursor-pointer transition-colors"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dictate by Voice</span>
          </button>
        )}

        {phase === 'recording' && (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-2 min-h-[34px] px-3 py-1 text-xs font-semibold rounded-md bg-[var(--red)] text-white hover:opacity-95 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Stop Recording</span>
            <span className="font-mono tabular-nums opacity-90">
              0:{String(elapsedSec).padStart(2, '0')}
            </span>
          </button>
        )}

        {phase === 'transcribing' && (
          <span className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium rounded-md border border-[var(--cyan)]/40 bg-[var(--ink)] text-[var(--cyan)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>Transcribing...</span>
          </span>
        )}
      </div>

      <div aria-live="polite" aria-atomic="true">
        {statusNote && !errorNote && (
          <p className="text-xs text-[var(--cyan)]">{statusNote}</p>
        )}
        {errorNote && (
          <p role="alert" className="text-xs text-[var(--red)]">
            {errorNote}
          </p>
        )}
      </div>
    </div>
  );
}
