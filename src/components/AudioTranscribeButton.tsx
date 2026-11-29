import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';

interface AudioTranscribeButtonProps {
  onTranscribed: (text: string) => void;
  prompt?: string;
  label?: string;
  compact?: boolean;
  onError?: (message: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function AudioTranscribeButton({
  onTranscribed,
  prompt,
  label = 'Dictate',
  compact = false,
  onError,
}: AudioTranscribeButtonProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const reportError = (msg: string) => {
    setLocalError(msg);
    onError?.(msg);
  };

  const startRecording = async () => {
    setLocalError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      reportError('Microphone capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const recordedType = recorder.mimeType || 'audio/webm';
        const cleanMime = recordedType.split(';')[0] || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: cleanMime });

        if (blob.size < 100) {
          setStatus('idle');
          reportError('Recording was too short. Please try again.');
          return;
        }

        setStatus('transcribing');
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: cleanMime,
              prompt,
            }),
          });
          const data = (await response.json()) as { transcript?: string; error?: string };
          if (!response.ok) {
            throw new Error(data.error || 'Transcription request failed.');
          }
          if (data.transcript) {
            onTranscribed(data.transcript);
          } else {
            reportError('No speech detected in the recording.');
          }
        } catch (err) {
          reportError(err instanceof Error ? err.message : 'Transcription failed.');
        } finally {
          setStatus('idle');
          setElapsedSec(0);
        }
      };

      recorder.start(250);
      setStatus('recording');
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch {
      reportError('Microphone permission denied or unavailable.');
      setStatus('idle');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleClick = () => {
    if (status === 'idle') {
      void startRecording();
    } else if (status === 'recording') {
      stopRecording();
    }
  };

  const formattedTime = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={status === 'transcribing'}
        title={
          status === 'recording'
            ? 'Stop recording and transcribe'
            : 'Record voice and transcribe with Gemini'
        }
        className={`inline-flex items-center gap-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'
        } ${
          status === 'recording'
            ? 'bg-red-600 text-white hover:bg-red-700'
            : status === 'transcribing'
              ? 'bg-muted-surface text-ink-muted border border-line cursor-wait'
              : 'bg-card text-ink-secondary border border-line hover:bg-surface-hover hover:border-line-strong'
        }`}
      >
        {status === 'recording' ? (
          <>
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span className="tabular-nums">Stop ({formattedTime})</span>
          </>
        ) : status === 'transcribing' ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>Transcribing...</span>
          </>
        ) : (
          <>
            <Mic className="w-3.5 h-3.5 text-brand-ink" aria-hidden="true" />
            <span>{label}</span>
          </>
        )}
      </button>

      {localError && !onError && (
        <span
          className="text-[11px] text-red-600 dark:text-red-400 max-w-[200px] truncate"
          title={localError}
        >
          {localError}
        </span>
      )}
    </div>
  );
}
