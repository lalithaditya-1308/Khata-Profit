import { useEffect, useRef, useState } from 'react';
import { getSpeechRecognition, readSpeechEvent, type SpeechRec } from '../lib/speech';
import { VoiceRecorder, transcribeWispr } from '../lib/wispr';
import { transcribeAi } from '../lib/ai';
import { browserLocaleFor, useVoice } from '../lib/voice';
import { useI18n } from '../i18n';
import { Icon } from './Icon';

/**
 * A small microphone button for a form. Speak one sentence, and the form
 * fills its boxes. `onResult` returns an error key to show, or null on success.
 * Uses the browser voice or Wispr Flow, as chosen in Settings.
 */
export function VoiceFill({ onResult, hint }: { onResult: (transcript: string) => string | null; hint?: string }) {
  const { t, lang } = useI18n();
  const voice = useVoice();
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const aliveRef = useRef(true);

  const stopBrowser = () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setListening(false);
  };

  useEffect(
    () => () => {
      aliveRef.current = false;
      try {
        recRef.current?.abort();
      } catch {
        // ignore
      }
      recorderRef.current?.cancel();
      recorderRef.current = null;
    },
    [],
  );

  const stop = () => {
    const rec = recorderRef.current;
    if (rec) {
      // Manual stop: send the audio now.
      stopBrowser();
      rec.stop();
      return;
    }
    stopBrowser();
  };

  const startRecorder = () => {
    if (voice.engine === 'wispr' && !voice.wisprKey.trim()) {
      setError(t('agent.wisprNeedKey'));
      return;
    }
    if (voice.engine === 'ai' && !(voice.aiKey.trim() && voice.aiBaseUrl.trim() && voice.aiSttModel.trim())) {
      setError(t('agent.aiNeedKey'));
      return;
    }
    setError(null);
    setHeard('');
    const recorder = new VoiceRecorder();
    recorderRef.current = recorder;
    setListening(true);
    void recorder.start({
      silenceMs: 1500,
      maxMs: 30000,
      onSpeechEnd: (wavBase64) => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        setListening(false);
        if (!aliveRef.current) return;
        setBusy(true);
        const write =
          voice.engine === 'ai'
            ? transcribeAi({
                key: voice.aiKey,
                baseUrl: voice.aiBaseUrl,
                model: voice.aiSttModel,
                wavBase64,
                languages: voice.langs,
              }).then((text) => ({ text }))
            : transcribeWispr({
                key: voice.wisprKey,
                wavBase64,
                languages: voice.langs,
              });
        void write
          .then((res) => {
            if (!aliveRef.current) return;
            setBusy(false);
            const said = res.text.trim();
            setHeard(said);
            if (!said) {
              setError(t('agent.nothingHeard'));
              return;
            }
            const err = onResult(said);
            setError(err ? t(err) : null);
          })
          .catch(() => {
            if (!aliveRef.current) return;
            setBusy(false);
            setError(t('agent.wisprError'));
          });
      },
      onError: () => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        setListening(false);
        if (aliveRef.current) setError(t('agent.voiceError'));
      },
    });
  };

  const start = () => {
    if (voice.engine === 'wispr' || voice.engine === 'ai') {
      startRecorder();
      return;
    }
    const ctor = getSpeechRecognition();
    if (!ctor) {
      setError(t('agent.voiceUnsupported'));
      return;
    }
    setError(null);
    setHeard('');
    try {
      const rec = new ctor();
      rec.lang = browserLocaleFor(voice.langs, lang);
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.onresult = (event: any) => {
        const { finalText, interim } = readSpeechEvent(event);
        setHeard(finalText || interim);
        if (finalText) {
          const err = onResult(finalText);
          setError(err ? t(err) : null);
        }
      };
      rec.onerror = (event: any) => {
        const code = String(event?.error ?? '');
        if (code === 'no-speech' || code === 'aborted') return;
        setError(t('agent.voiceError'));
      };
      rec.onend = () => {
        recRef.current = null;
        setListening(false);
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setError(t('agent.voiceUnsupported'));
    }
  };

  const active = listening || busy;

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={active ? 'btn-danger btn-sm' : 'btn-outline btn-sm'} onClick={active ? stop : start}>
          <Icon name={active ? 'stop' : 'mic'} className="h-4 w-4" />
          {active ? t('agent.stop') : t('voice.fill')}
        </button>
        {listening && <span className="text-xs font-medium text-primary">{t('agent.listening')}</span>}
        {busy && <span className="text-xs font-medium text-primary">{t('agent.transcribing')}</span>}
      </div>
      {heard && <p className="mt-1 text-xs text-ink-muted">“{heard}”</p>}
      {error && <p className="mt-1 text-xs font-medium text-danger">{error}</p>}
      {!error && !heard && hint && <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>}
    </div>
  );
}
