import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { productName, qty3, roundHalfUp, uid } from '../lib/format';
import { languageName } from '../lib/languages';
import { useI18n } from '../i18n';
import { useShop } from '../data/store';
import { useTheme } from '../lib/theme';
import {
  parseJarvisCommands,
  parseStartListening,
  parseStoreSettings,
  parseVoiceControl,
  mentionsSettings,
  type JarvisAction,
  type StoreSettingsPatch,
} from '../lib/jarvis';
import {
  asksToAddProduct,
  parseNewProductCommand,
  parseNavigation,
  parseProductSpeech,
  parseTranscript,
  type ProductSpeechFields,
} from '../lib/agentParser';
import {
  closeProductForm,
  fillProductForm,
  hasProductFields,
  isProductFormOpen,
  saveProductForm,
} from '../lib/productForm';
import {
  AI_PAGE_PATHS,
  aiReady,
  askAi,
  namesSimilar,
  textMentions,
  transcribeAi,
  type AiStep,
} from '../lib/ai';
import {
  getSpeechRecognition,
  isMeaningfulOrder,
  isNoiseSpeech,
  readSpeechEvent,
  type SpeechRec,
} from '../lib/speech';
import { VoiceRecorder, transcribeWispr } from '../lib/wispr';
import { browserLocaleFor, useVoice } from '../lib/voice';
import type { Draft, DraftPayload, Lang, Product, StoreSettings } from '../types';
import { DraftCard, draftSummary } from './DraftCard';
import { Icon } from './Icon';

/**
 * Always-on voice bar at the bottom of the screen.
 * Tap the mic button once and it stays on. Speak one order after another:
 * no tap is needed between orders. The bar is still listening while a draft
 * is shown, so say "confirm" or "cancel" to finish it.
 * Turn it off with the Stop button, the mic button again, or the words
 * "stop listening".
 *
 * Hearing: Browser voice (free), Wispr Flow, or AI voice (Whisper model).
 * Understanding: when an AI key is set, the AI reads the words with the store
 * products and current screen as context. If the AI cannot answer, the app
 * uses its built-in rules, so voice input always works.
 */
export function AgentPanel({ open, onOpen, onClose }: { open: boolean; onOpen: () => void; onClose: () => void }) {
  const { t, lang, setLang } = useI18n();
  const { setTheme } = useTheme();
  const voice = useVoice();
  const { state, addDraft, saveProduct, confirmDraft, rejectDraft, updateSettings } = useShop();
  const navigate = useNavigate();
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const recRef = useRef<SpeechRec | null>(null);
  const wakeRef = useRef<SpeechRec | null>(null);
  const wakeWantRef = useRef(false);
  const wakeRestartRef = useRef<number | null>(null);
  const wakeRecorderRef = useRef<VoiceRecorder | null>(null);
  const startWakeRef = useRef<() => void>(() => {});
  const resumePauseRef = useRef<() => void>(() => {});
  const wakeOpenedRef = useRef<() => void>(() => {});
  const onOpenRef = useRef(onOpen);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const wantListenRef = useRef(false);
  const confRef = useRef(0);
  const baseRef = useRef('');
  const finalRef = useRef('');
  const textRef = useRef('');
  const idleTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const openRef = useRef(open);
  const draftIdRef = useRef<string | null>(draftId);
  const runRef = useRef<(transcript: string) => void>(() => {});
  const runStepsRef = useRef<(steps: AiStep[], transcript: string) => void>(() => {});
  const runLocalRef = useRef<(transcript: string) => void>(() => {});
  const startRef = useRef<() => void>(() => {});
  const speechCtor = getSpeechRecognition();

  openRef.current = open;
  onOpenRef.current = onOpen;
  draftIdRef.current = draftId;

  const clearIdleTimer = () => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  };

  const clearNoticeTimer = () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  };

  const clearRestartTimer = () => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  };

  const clearNotice = () => {
    clearNoticeTimer();
    setNotice(null);
  };

  const clearHeard = () => {
    baseRef.current = '';
    finalRef.current = '';
    textRef.current = '';
    confRef.current = 0;
    setText('');
  };

  const stopBrowser = () => {
    wantListenRef.current = false;
    clearIdleTimer();
    const rec = recRef.current;
    recRef.current = null;
    try {
      rec?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  };

  const clearWakeTimer = () => {
    if (wakeRestartRef.current !== null) {
      window.clearTimeout(wakeRestartRef.current);
      wakeRestartRef.current = null;
    }
  };

  const stopWake = () => {
    wakeWantRef.current = false;
    clearWakeTimer();
    const rec = wakeRef.current;
    wakeRef.current = null;
    try {
      rec?.abort();
    } catch {
      // ignore
    }
    const wr = wakeRecorderRef.current;
    wakeRecorderRef.current = null;
    wr?.cancel();
  };

  /** True while the wake words ("start listening") should stay open. */
  const wantsWake = (): boolean => (openRef.current ? pausedRef.current : true);

  /**
   * Keep a small wake listener open. It works while paused and also while the
   * voice bar is closed, so "start listening" opens the voice input with no tap.
   * All other sounds are thrown away.
   */
  const startWake = () => {
    stopWake();
    if (!wantsWake()) return;
    wakeWantRef.current = true;
    // Let the old microphone stream close before the new listener starts.
    wakeRestartRef.current = window.setTimeout(() => {
      wakeRestartRef.current = null;
      launchWake(0);
    }, 350);
  };

  const launchWake = (attempt: number) => {
    if (!wakeWantRef.current || !wantsWake()) return;
    if (speechCtor) {
      try {
        const rec = new speechCtor();
        rec.lang = browserLocaleFor(voice.langs, lang);
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.onresult = (event: any) => {
          if (wakeRef.current !== rec) return;
          const { finalText, interim } = readSpeechEvent(event);
          const said = [finalText, interim].filter(Boolean).join(' ').trim();
          if (said && parseStartListening(said)) wakeOpenedRef.current();
        };
        rec.onerror = (event: any) => {
          if (wakeRef.current !== rec) return;
          const code = String(event?.error ?? '');
          if (code === 'no-speech' || code === 'aborted') return;
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            wakeRef.current = null;
            wakeWantRef.current = false;
            return;
          }
          wakeRef.current = null;
          if (wakeWantRef.current && wantsWake()) {
            wakeRestartRef.current = window.setTimeout(() => {
              wakeRestartRef.current = null;
              launchWake(attempt + 1);
            }, 800);
          }
        };
        rec.onend = () => {
          if (wakeRef.current !== rec) return;
          wakeRef.current = null;
          if (!wakeWantRef.current || !wantsWake()) return;
          // Browsers stop after a pause. Start the wake listener again.
          wakeRestartRef.current = window.setTimeout(() => {
            wakeRestartRef.current = null;
            launchWake(0);
          }, 300);
        };
        wakeRef.current = rec;
        rec.start();
        return;
      } catch {
        wakeRef.current = null;
        if (attempt < 2 && wakeWantRef.current && wantsWake()) {
          wakeRestartRef.current = window.setTimeout(() => {
            wakeRestartRef.current = null;
            launchWake(attempt + 1);
          }, 600);
        } else {
          wakeWantRef.current = false;
        }
        return;
      }
    }
    // No browser voice: the AI or Wispr engine listens and drops all words except the wake words.
    const recorderReady =
      voice.engine === 'ai'
        ? !!(voice.aiKey.trim() && voice.aiBaseUrl.trim() && voice.aiSttModel.trim())
        : voice.engine === 'wispr'
          ? !!voice.wisprKey.trim()
          : false;
    if (!recorderReady) {
      wakeWantRef.current = false;
      return;
    }
    const recorder = new VoiceRecorder();
    wakeRecorderRef.current = recorder;
    void recorder.start({
      silenceMs: 1500,
      maxMs: 15000,
      onSpeechEnd: (wavBase64) => {
        if (wakeRecorderRef.current !== recorder) return;
        wakeRecorderRef.current = null;
        void speakToText(wavBase64)
          .then((words) => {
            if (!wakeWantRef.current || !wantsWake()) return;
            if (parseStartListening(words)) wakeOpenedRef.current();
            else startWakeRef.current();
          })
          .catch(() => {
            if (wakeWantRef.current && wantsWake()) startWakeRef.current();
          });
      },
      onError: () => {
        if (wakeRecorderRef.current === recorder) wakeRecorderRef.current = null;
        wakeWantRef.current = false;
      },
    });
  };
  startWakeRef.current = startWake;

  /** "Stop listening": pause the voice but keep the wake words open. */
  const pauseVoice = () => {
    clearIdleTimer();
    clearRestartTimer();
    stopBrowser();
    cancelRecorder();
    clearHeard();
    setError(null);
    setDraftId(null);
    draftIdRef.current = null;
    setThinking(false);
    setTranscribing(false);
    clearNotice();
    pausedRef.current = true;
    setPaused(true);
    startWakeRef.current();
  };

  /** "Start listening" (or the Start button): listen for orders again. */
  const resumeFromPause = () => {
    stopWake();
    if (!openRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    clearHeard();
    setError(null);
    showNotice(t('agent.resumed'));
    resumeListening(200);
  };
  resumePauseRef.current = resumeFromPause;

  /** Wake words heard: open the voice bar when closed, or resume when paused. */
  const wakeOpened = () => {
    if (openRef.current) {
      resumeFromPause();
      return;
    }
    stopWake();
    clearHeard();
    setError(null);
    setDraftId(null);
    draftIdRef.current = null;
    onOpenRef.current();
  };
  wakeOpenedRef.current = wakeOpened;

  const cancelRecorder = () => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    rec?.cancel();
    setTranscribing(false);
  };

  const finishRecorder = () => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    rec?.stop();
  };

  const resetAll = () => {
    clearIdleTimer();
    clearNoticeTimer();
    clearRestartTimer();
    stopWake();
    stopBrowser();
    cancelRecorder();
    clearHeard();
    pausedRef.current = false;
    setPaused(false);
    setListening(false);
    setTranscribing(false);
    setThinking(false);
    setNotice(null);
  };

  const closeAll = () => {
    resetAll();
    setError(null);
    setDraftId(null);
    draftIdRef.current = null;
    onClose();
  };

  /** Show a short result message in the bar. Voice stays on. */
  const showNotice = (message: string) => {
    clearNoticeTimer();
    setError(null);
    setNotice(message);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 3500);
  };

  /** Start listening again after an order runs, so the bar stays hands-free. */
  const resumeListening = (delay = 450) => {
    if (!openRef.current) return;
    clearRestartTimer();
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (openRef.current) startRef.current();
    }, delay);
  };

  /** Send recorded speech to the chosen voice engine and get the words. */
  const speakToText = async (wavBase64: string): Promise<string> => {
    const res =
      voice.engine === 'ai'
        ? {
            text: await transcribeAi({
              key: voice.aiKey,
              baseUrl: voice.aiBaseUrl,
              model: voice.aiSttModel,
              wavBase64,
              languages: voice.langs,
              contextWords: state.products.map((p) => p.name).slice(0, 60),
            }),
          }
        : await transcribeWispr({
            key: voice.wisprKey,
            wavBase64,
            languages: voice.langs,
            contextWords: state.products.map((p) => p.name).slice(0, 60),
          });
    return res.text.trim();
  };

  /** Write the recorded audio with the chosen voice engine, then run the order. */
  const transcribe = async (wavBase64: string) => {
    setListening(false);
    setTranscribing(true);
    setError(null);
    try {
      const said = await speakToText(wavBase64);
      if (!openRef.current) return;
      setTranscribing(false);
      // A click or a small background sound is not an order. Ignore it without an error.
      if (!said || isNoiseSpeech(said)) {
        clearHeard();
        resumeListening(500);
        return;
      }
      setText(said);
      runRef.current(said);
    } catch {
      if (!openRef.current) return;
      setTranscribing(false);
      setError(t(voice.engine === 'ai' ? 'agent.aiVoiceError' : 'agent.wisprError'));
      resumeListening(1200);
    }
  };

  const startRecorder = () => {
    setError(null);
    clearHeard();
    setTranscribing(false);
    clearIdleTimer();
    stopBrowser();
    cancelRecorder();
    const recorder = new VoiceRecorder();
    recorderRef.current = recorder;
    wantListenRef.current = true;
    setListening(true);
    void recorder.start({
      silenceMs: 1800,
      maxMs: 30000,
      onSpeechEnd: (wavBase64) => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        void transcribe(wavBase64);
      },
      onError: () => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        wantListenRef.current = false;
        setListening(false);
        if (openRef.current) setError(t('agent.voiceError'));
      },
    });
  };

  const startListening = () => {
    if (!openRef.current) return;
    if (voice.engine === 'wispr' || voice.engine === 'ai') {
      if (voice.engine === 'wispr' && !voice.wisprKey.trim()) {
        setError(t('agent.wisprNeedKey'));
        return;
      }
      if (
        voice.engine === 'ai' &&
        !(voice.aiKey.trim() && voice.aiBaseUrl.trim() && voice.aiSttModel.trim())
      ) {
        setError(t('agent.aiNeedKey'));
        return;
      }
      startRecorder();
      return;
    }
    if (!speechCtor) {
      setError(t('agent.voiceUnsupported'));
      return;
    }
    clearIdleTimer();
    clearRestartTimer();
    stopBrowser();
    cancelRecorder();
    setError(null);
    try {
      const rec = new speechCtor();
      rec.lang = browserLocaleFor(voice.langs, lang);
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      clearHeard();

      rec.onresult = (event: any) => {
        if (recRef.current !== rec) return;
        const { finalText, interim, confidence } = readSpeechEvent(event);
        finalRef.current = finalText;
        if (confidence > 0) {
          confRef.current = confRef.current > 0 ? Math.min(confRef.current, confidence) : confidence;
        }
        const full = [baseRef.current, finalText, interim].filter(Boolean).join(' ');
        textRef.current = full;
        setText(full);
        if (finalText) {
          // Drop small sounds, filler words, and guesses the browser is not sure about.
          const good =
            isMeaningfulOrder(finalText) && !(confRef.current > 0 && confRef.current < 0.45);
          if (!good) {
            finalRef.current = '';
            textRef.current = [baseRef.current, interim].filter(Boolean).join(' ');
            setText(textRef.current);
            return;
          }
          clearNotice();
          // After 1.5 seconds of no new words, run the order without a tap,
          // then listen again for the next order.
          clearIdleTimer();
          idleTimerRef.current = window.setTimeout(() => {
            idleTimerRef.current = null;
            if (recRef.current !== rec) return;
            const said = textRef.current.trim();
            if (said) runRef.current(said);
          }, 1500);
        } else if (interim) {
          clearNotice();
        }
      };
      rec.onerror = (event: any) => {
        if (recRef.current !== rec) return;
        const code = String(event?.error ?? '');
        if (code === 'no-speech' || code === 'aborted') return;
        wantListenRef.current = false;
        recRef.current = null;
        setListening(false);
        setError(t('agent.voiceError'));
      };
      rec.onend = () => {
        if (recRef.current !== rec) return;
        if (!wantListenRef.current || !openRef.current) {
          recRef.current = null;
          setListening(false);
          return;
        }
        // Browsers stop after a pause. Keep the old words and start again.
        baseRef.current = [baseRef.current, finalRef.current].filter(Boolean).join(' ');
        finalRef.current = '';
        textRef.current = baseRef.current;
        if (baseRef.current) setText(baseRef.current);
        try {
          rec.start();
        } catch {
          wantListenRef.current = false;
          recRef.current = null;
          setListening(false);
          setError(t('agent.voiceError'));
        }
      };

      recRef.current = rec;
      wantListenRef.current = true;
      rec.start();
      setListening(true);
    } catch {
      wantListenRef.current = false;
      recRef.current = null;
      setListening(false);
      setError(t('agent.voiceUnsupported'));
    }
  };

  startRef.current = startListening;

  // Open: start listening at once and stay on. Close: stop the mic and clear everything.
  useEffect(() => {
    if (open) {
      stopWake();
      pausedRef.current = false;
      setPaused(false);
      setDraftId(null);
      draftIdRef.current = null;
      setNotice(null);
      setError(null);
      startRef.current();
    } else {
      resetAll();
      setError(null);
      setDraftId(null);
      draftIdRef.current = null;
      // Closed voice bar: keep the wake listener on so "start listening" opens
      // the voice input with no screen tap.
      startWakeRef.current();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Stop the microphone when the bar unmounts.
  useEffect(
    () => () => {
      clearIdleTimer();
      clearNoticeTimer();
      clearRestartTimer();
      stopWake();
      pausedRef.current = false;
      wantListenRef.current = false;
      const rec = recRef.current;
      recRef.current = null;
      try {
        rec?.abort();
      } catch {
        // ignore
      }
      recorderRef.current?.cancel();
      recorderRef.current = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /**
   * Save a product that came from voice at once. If the product is already
   * in the list, update it and add the spoken stock.
   */
  const saveVoiceProduct = (f: ProductSpeechFields): { name: string; updated: boolean } | null => {
    const name = (f.name ?? '').trim();
    if (!name) return null;
    const num = (s: string | undefined, fallback: number): number => {
      if (s === undefined || s === '') return fallback;
      const n = Number(s);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const threshold = num(f.threshold, state.settings.defaultLowStockThreshold);
    const existing = state.products.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    const unit = f.unit ?? existing?.unit ?? 'piece';
    const product: Product = existing
      ? {
          ...existing,
          name,
          category: f.category?.trim() || existing.category,
          unit,
          pricePaise: f.priceRupees !== undefined ? roundHalfUp(num(f.priceRupees, 0) * 100) : existing.pricePaise,
          costPaise: f.costRupees !== undefined ? roundHalfUp(num(f.costRupees, 0) * 100) : existing.costPaise,
          physicalStock:
            f.stock !== undefined ? qty3(existing.physicalStock + num(f.stock, 0)) : existing.physicalStock,
          lowStockThreshold: f.threshold !== undefined ? threshold : existing.lowStockThreshold,
          isActive: true,
        }
      : {
          id: uid('p'),
          name,
          category: f.category?.trim() || 'General',
          unit,
          pricePaise: roundHalfUp(num(f.priceRupees, 0) * 100),
          costPaise: roundHalfUp(num(f.costRupees, 0) * 100),
          physicalStock: qty3(num(f.stock, 0)),
          reservedStock: 0,
          lowStockThreshold: threshold,
          isActive: true,
        };
    saveProduct(product);
    return { name: product.name, updated: !!existing };
  };

  /** Find a product by its name or another-language name, with small spelling tolerance. */
  const findProductByName = (name: string): Product | undefined => {
    const needle = name.trim();
    if (!needle) return undefined;
    return state.products.find(
      (p) =>
        namesSimilar(p.name, needle) ||
        Object.values(p.nameI18n ?? {}).some((v) => typeof v === 'string' && namesSimilar(v, needle)),
    );
  };

  /** Change store details (name, phone, address, delivery, low stock alert). */
  const applySettingsPatch = (patch: {
    name?: string;
    phone?: string;
    address?: string;
    deliveryEnabled?: boolean;
    deliveryFeeRupees?: number;
    lowStockThreshold?: number;
  }): boolean => {
    const next: StoreSettings = { ...state.settings };
    let changed = false;
    if (patch.name !== undefined) {
      next.name = patch.name;
      changed = true;
    }
    if (patch.phone !== undefined) {
      next.phone = patch.phone;
      changed = true;
    }
    if (patch.address !== undefined) {
      next.address = patch.address;
      changed = true;
    }
    if (patch.deliveryEnabled !== undefined) {
      next.deliveryEnabled = patch.deliveryEnabled;
      changed = true;
    }
    if (patch.deliveryFeeRupees !== undefined) {
      next.deliveryFeePaise = roundHalfUp(patch.deliveryFeeRupees * 100);
      changed = true;
    }
    if (patch.lowStockThreshold !== undefined) {
      next.defaultLowStockThreshold = patch.lowStockThreshold;
      changed = true;
    }
    if (changed) updateSettings(next);
    return changed;
  };

  /**
   * Change the app language everywhere: text, saved store preference, and
   * the voice listening language, so the next words use the new language.
   */
  const applyLanguage = (code: string) => {
    const next = code as Lang;
    setLang(next);
    voice.setLangs([code]);
    if (state.settings.preferredLanguage !== next) {
      updateSettings({ ...state.settings, preferredLanguage: next });
    }
  };

  /** Run Jarvis orders (theme, language, voice, print) and return the result. */
  const runActions = (actions: JarvisAction[]): { msgs: string[]; path: string | null; print: boolean } => {
    const msgs: string[] = [];
    let path: string | null = null;
    let print = false;
    for (const a of actions) {
      if (a.type === 'theme') {
        setTheme(a.value);
        msgs.push(t(a.value === 'light' ? 'jarvis.lightOn' : 'jarvis.darkOn'));
      } else if (a.type === 'language') {
        applyLanguage(a.value);
        msgs.push(`${t('settings.language')}: ${languageName(a.value)}`);
      } else if (a.type === 'voiceEngine') {
        voice.setEngine(a.value);
        msgs.push(t(a.value === 'wispr' ? 'jarvis.wisprOn' : a.value === 'ai' ? 'jarvis.aiOn' : 'jarvis.browserOn'));
      } else if (a.type === 'print') {
        path = '/shopkeeper/products';
        print = true;
        msgs.push(t('jarvis.printing'));
      }
    }
    return { msgs, path, print };
  };

  const pendingDraftNow = (): Draft | undefined =>
    draftIdRef.current ? state.drafts.find((d) => d.id === draftIdRef.current && d.status === 'pending') : undefined;

  const doConfirm = (id: string) => {
    const err = confirmDraft(id);
    if (err) {
      setError(t(err));
      return;
    }
    setDraftId(null);
    draftIdRef.current = null;
    showNotice(t('drafts.saved'));
  };

  const doCancel = (id: string) => {
    rejectDraft(id);
    setDraftId(null);
    draftIdRef.current = null;
    showNotice(t('agent.cancelled'));
  };

  /**
   * Run the steps that the AI returned. Every step is checked against the
   * shopkeeper's own words and the product list first, so the AI cannot make
   * up a product name or do an action that was not said.
   */
  /** Make form fields from an AI product step. Only the values present are set. */
  const productFieldsFromStep = (s: {
    name?: string;
    category?: string;
    unit?: Product['unit'];
    price?: number;
    cost?: number;
    stock?: number;
    threshold?: number;
  }): ProductSpeechFields => {
    const f: ProductSpeechFields = {};
    if (s.name) f.name = s.name;
    if (s.category) f.category = s.category;
    if (s.unit) f.unit = s.unit;
    if (s.price !== undefined) f.priceRupees = String(s.price);
    if (s.cost !== undefined) f.costRupees = String(s.cost);
    if (s.stock !== undefined) f.stock = String(s.stock);
    if (s.threshold !== undefined) f.threshold = String(s.threshold);
    return f;
  };

  const runVoiceSteps = (steps: AiStep[], transcript: string) => {
    let navPath: string | null = null;
    let print = false;
    let newDraftId: string | null = null;
    let openForm: ProductSpeechFields | null = null;
    let acted = false;
    let problem: string | null = null;
    const msgs: string[] = [];

    for (const s of steps) {
      if (s.type === 'stop') {
        pauseVoice();
        return;
      }
      if (s.type === 'confirm' || s.type === 'cancel') {
        const d = pendingDraftNow();
        if (d) {
          acted = true;
          if (s.type === 'confirm') doConfirm(d.id);
          else doCancel(d.id);
          continue;
        }
        // No draft, but the product form is open: confirm saves it, cancel closes it.
        if (isProductFormOpen()) {
          acted = true;
          if (s.type === 'confirm') saveProductForm();
          else closeProductForm();
        }
        continue;
      }
      if (s.type === 'storeSettings') {
        // Keep only values that are in the spoken words, so nothing is guessed.
        const patch: StoreSettingsPatch = {};
        if (s.name && textMentions(transcript, s.name)) patch.name = s.name;
        if (s.phone) patch.phone = s.phone;
        if (s.address && textMentions(transcript, s.address)) patch.address = s.address;
        if (s.deliveryEnabled !== undefined) patch.deliveryEnabled = s.deliveryEnabled;
        if (s.deliveryFee !== undefined) patch.deliveryFeeRupees = s.deliveryFee;
        if (s.lowStockThreshold !== undefined) patch.lowStockThreshold = s.lowStockThreshold;
        if (applySettingsPatch(patch)) {
          msgs.push(t('settings.saved'));
          acted = true;
        }
        continue;
      }
      if (s.type === 'openProductForm') {
        openForm = productFieldsFromStep(s);
        navPath = '/shopkeeper/products';
        msgs.push(t('agent.productFormOpen'));
        acted = true;
        continue;
      }
      if (s.type === 'fillProduct') {
        const f = productFieldsFromStep(s);
        // A guessed product name (not in the spoken words) is not filled.
        if (f.name && !textMentions(transcript, f.name)) delete f.name;
        if (!hasProductFields(f)) continue;
        if (openForm !== null) {
          // The form is opening in this same reply: add the values to it.
          openForm = { ...openForm, ...f };
          acted = true;
          continue;
        }
        if (isProductFormOpen() && fillProductForm(f)) {
          acted = true;
          msgs.push(t('agent.productFormFilled'));
        }
        continue;
      }
      if (s.type === 'navigate') {
        navPath = AI_PAGE_PATHS[s.page];
        acted = true;
        continue;
      }
      if (s.type === 'theme') {
        setTheme(s.value);
        msgs.push(t(s.value === 'light' ? 'jarvis.lightOn' : 'jarvis.darkOn'));
        acted = true;
        continue;
      }
      if (s.type === 'language') {
        applyLanguage(s.value);
        msgs.push(`${t('settings.language')}: ${languageName(s.value)}`);
        acted = true;
        continue;
      }
      if (s.type === 'voiceEngine') {
        voice.setEngine(s.value);
        msgs.push(t(s.value === 'wispr' ? 'jarvis.wisprOn' : s.value === 'ai' ? 'jarvis.aiOn' : 'jarvis.browserOn'));
        acted = true;
        continue;
      }
      if (s.type === 'print') {
        navPath = '/shopkeeper/products';
        print = true;
        msgs.push(t('jarvis.printing'));
        acted = true;
        continue;
      }
      if (s.type === 'answer') {
        msgs.push(s.text);
        acted = true;
        continue;
      }
      if (s.type === 'addProduct') {
        // The product name must be in the spoken words, or it is a guess.
        if (!textMentions(transcript, s.name)) continue;
        const saved = saveVoiceProduct({
          name: s.name,
          category: s.category,
          unit: s.unit,
          priceRupees: s.price !== undefined ? String(s.price) : undefined,
          costRupees: s.cost !== undefined ? String(s.cost) : undefined,
          stock: s.stock !== undefined ? String(s.stock) : undefined,
          threshold: s.threshold !== undefined ? String(s.threshold) : undefined,
        });
        if (saved) {
          navPath = navPath ?? '/shopkeeper/products';
          msgs.push(`${saved.updated ? t('products.saved') : t('products.added')}: ${saved.name}`);
          acted = true;
        }
        continue;
      }
      if (s.type === 'draft') {
        const payload: DraftPayload = {};
        if (s.intent === 'note') {
          const words = (s.note ?? transcript).trim();
          payload.text = words;
          payload.title = s.title ?? words.split(/\s+/).slice(0, 3).join(' ');
        } else if (s.intent === 'expense') {
          if (s.amount === undefined) continue;
          payload.amountPaise = roundHalfUp(s.amount * 100);
          const cat = (s.category ?? 'Other').trim() || 'Other';
          payload.category = cat.charAt(0).toUpperCase() + cat.slice(1);
          payload.text = `Expense: ${payload.category} ${s.amount}`.trim();
        } else {
          const pname = (s.productName ?? '').trim();
          const prod = findProductByName(pname);
          if (prod) {
            payload.productId = prod.id;
            payload.productName = productName(prod, lang);
          } else if (s.intent === 'purchase') {
            const nn = (s.newProductName ?? pname).trim();
            // A new product name must be in the spoken words. Do not add a guess.
            if (!nn || !textMentions(transcript, nn)) {
              problem = t('agent.productNotFound');
              continue;
            }
            payload.newProductName = nn;
            payload.newUnit = s.unit ?? 'piece';
            payload.newPricePaise = 0;
          } else {
            // Sale of a product that is not in the list: stop and ask.
            problem = t('agent.productNotFound');
            continue;
          }
          if (s.qty !== undefined) payload.qty = s.qty;
          if (s.unitPrice !== undefined) payload.unitPricePaise = roundHalfUp(s.unitPrice * 100);
          else if (prod) payload.unitPricePaise = s.intent === 'purchase' ? prod.costPaise : prod.pricePaise;
        }
        const d = addDraft(s.intent, transcript, lang, payload);
        newDraftId = d.id;
        acted = true;
      }
    }

    clearHeard();
    if (openForm !== null) navigate('/shopkeeper/products', { state: { addProduct: openForm } });
    else if (navPath) navigate(navPath, print ? { state: { print: true } } : undefined);
    if (newDraftId) {
      setDraftId(newDraftId);
      draftIdRef.current = newDraftId;
    }
    if (msgs.length) showNotice(msgs.join(' · '));
    if (problem) setError(problem);
    else if (!acted) setError(t('agent.notUnderstood'));
    resumeListening();
  };

  runStepsRef.current = runVoiceSteps;

  /** Built-in rules. Used when no AI key is set, or when the AI call fails. */
  const runLocalTranscript = (transcript: string) => {
    const nav = parseNavigation(transcript);

    // 1. Add a product by voice. It saves at once and shows in the list.
    let addFields = parseNewProductCommand(transcript);
    if (
      !addFields &&
      nav?.path === '/shopkeeper/products' &&
      /^(?:add|create|make|new)\b/i.test(nav.rest)
    ) {
      addFields = parseProductSpeech(nav.rest);
    }
    if (addFields && hasProductFields(addFields)) {
      const hasValues = !!(addFields.priceRupees || addFields.costRupees || addFields.stock);
      if (!hasValues) {
        // Only a name was said: open the product form and fill that box.
        clearHeard();
        setError(null);
        setDraftId(null);
        draftIdRef.current = null;
        showNotice(t('agent.productFormOpen'));
        navigate('/shopkeeper/products', { state: { addProduct: addFields } });
        resumeListening();
        return;
      }
      const saved = saveVoiceProduct(addFields);
      clearHeard();
      setError(null);
      if (saved) {
        setDraftId(null);
        draftIdRef.current = null;
        navigate('/shopkeeper/products');
        showNotice(`${saved.updated ? t('products.saved') : t('products.added')}: ${saved.name}`);
        resumeListening();
        return;
      }
      // No name heard: keep listening and ask for the name again.
      setError(t('agent.needProductName'));
      resumeListening();
      return;
    }

    // Only the ask ("add a new product"), with no details: open the Add Product form.
    if (
      asksToAddProduct(transcript) ||
      (nav?.path === '/shopkeeper/products' && /^(?:add|create|make|new)\b/i.test(nav.rest))
    ) {
      clearHeard();
      setError(null);
      setDraftId(null);
      draftIdRef.current = null;
      showNotice(t('agent.productFormOpen'));
      navigate('/shopkeeper/products', { state: { addProduct: {} } });
      resumeListening();
      return;
    }

    // Store details by voice: "change store name to ...", "delivery fee 30",
    // "turn off delivery", "low stock alert 5", "address ...".
    const settingsPatch = parseStoreSettings(transcript);
    if (settingsPatch) {
      const done = applySettingsPatch(settingsPatch);
      clearHeard();
      setError(null);
      setDraftId(null);
      draftIdRef.current = null;
      if (nav) navigate(nav.path);
      if (done) showNotice(t('settings.saved'));
      else setError(t('agent.notUnderstood'));
      resumeListening();
      return;
    }

    // 2. Jarvis orders: "change dark mode to light mode", "language Hindi",
    //    "use AI voice", "print". These run with or after a page command.
    const actions = parseJarvisCommands(transcript);

    if (nav) {
      if (actions.length && nav.rest) {
        const { msgs, path, print } = runActions(actions);
        clearHeard();
        setDraftId(null);
        draftIdRef.current = null;
        navigate(path ?? nav.path, print ? { state: { print: true } } : undefined);
        showNotice(msgs.join(' · ') || t('jarvis.done'));
        resumeListening();
        return;
      }
      const rest = nav.rest;
      if (rest) {
        // "Open expenses and add expense 450 rupees electricity": open the page and make the draft.
        const { intent, payload } = parseTranscript(transcript, state.products);
        if (intent !== 'note') {
          if (payload.productId) {
            const p = state.products.find((pr) => pr.id === payload.productId);
            if (p) payload.productName = productName(p, lang);
          }
          const draft = addDraft(intent, transcript, lang, payload);
          clearHeard();
          setError(null);
          navigate(nav.path);
          setDraftId(draft.id);
          draftIdRef.current = draft.id;
          resumeListening();
          return;
        }
      }
      clearHeard();
      setError(null);
      setDraftId(null);
      draftIdRef.current = null;
      navigate(nav.path);
      resumeListening();
      return;
    }

    if (actions.length) {
      // No page named, but an order was said: "turn on light mode", "print products".
      const { msgs, path, print } = runActions(actions);
      const target = path ?? (mentionsSettings(transcript) ? '/shopkeeper/settings' : null);
      clearHeard();
      setError(null);
      if (target) navigate(target, print ? { state: { print: true } } : undefined);
      showNotice(msgs.join(' · ') || t('jarvis.done'));
      resumeListening();
      return;
    }

    // 3. Purchase, sale, expense, or note: show a small draft card here.
    //    The bar still listens, so the next words "confirm" or "cancel" finish it.
    const { intent, payload } = parseTranscript(transcript, state.products);
    if (intent !== 'note' && payload.productId) {
      const p = state.products.find((pr) => pr.id === payload.productId);
      if (p) payload.productName = productName(p, lang);
    }
    const draft: Draft = addDraft(intent, transcript, lang, payload);
    clearHeard();
    setError(null);
    setDraftId(draft.id);
    draftIdRef.current = draft.id;
    resumeListening();
  };

  runLocalRef.current = runLocalTranscript;

  /** No AI: put the spoken fields into the open product form with the built-in rules. */
  const fillLocalProductForm = (transcript: string) => {
    const f = parseProductSpeech(transcript);
    clearHeard();
    if (hasProductFields(f) && fillProductForm(f)) {
      setError(null);
      showNotice(t('agent.productFormFilled'));
    } else {
      setError(t('voice.tryAgain'));
    }
    resumeListening();
  };

  const runTranscript = (raw: string) => {
    const transcript = raw.trim();
    if (!transcript) return;
    clearIdleTimer();
    clearRestartTimer();
    stopBrowser();
    cancelRecorder();

    const control = parseVoiceControl(transcript);

    // "Stop listening": pause the voice. The bar stays open and waits for
    // "start listening", so no screen tap is needed to speak again.
    if (control === 'stop') {
      pauseVoice();
      return;
    }
    if (pausedRef.current && parseStartListening(transcript)) {
      resumeFromPause();
      return;
    }
    // Small sounds and background noise: ignore them and keep listening.
    if (!control && isNoiseSpeech(transcript)) {
      clearHeard();
      resumeListening(300);
      return;
    }

    // A draft on the screen: "confirm" saves it, "cancel" throws it away.
    const pendingDraft = pendingDraftNow();
    if (control && pendingDraft) {
      clearHeard();
      if (control === 'confirm') doConfirm(pendingDraft.id);
      else doCancel(pendingDraft.id);
      resumeListening();
      return;
    }
    // The Add Product form is open: "confirm" saves it, "cancel" closes it.
    if (control && isProductFormOpen()) {
      clearHeard();
      if (control === 'confirm') saveProductForm();
      else closeProductForm();
      resumeListening();
      return;
    }
    if (control) {
      // "Yes" or "No" with no draft open: nothing to do, just keep listening.
      clearHeard();
      resumeListening();
      return;
    }

    // The Add Product form is open: fill its boxes, do not make a draft.
    if (isProductFormOpen()) {
      if (aiReady(voice)) {
        setThinking(true);
        setError(null);
        void askAi({
          text: transcript,
          key: voice.aiKey,
          baseUrl: voice.aiBaseUrl,
          model: voice.aiModel,
          context: {
            lang,
            path: window.location.pathname,
            products: state.products,
            pendingDraft: null,
            productFormOpen: true,
            settings: state.settings,
          },
        })
          .then((steps) => {
            if (!openRef.current) return;
            setThinking(false);
            if (steps === null) {
              fillLocalProductForm(transcript);
              return;
            }
            if (steps.length === 0) {
              clearHeard();
              // Noise gives an empty reply. Do not show an error for it.
              if (isMeaningfulOrder(transcript)) setError(t('voice.tryAgain'));
              resumeListening();
              return;
            }
            runStepsRef.current(steps, transcript);
          })
          .catch(() => {
            if (!openRef.current) return;
            setThinking(false);
            fillLocalProductForm(transcript);
          });
        return;
      }
      fillLocalProductForm(transcript);
      return;
    }

    // AI understanding: the AI reads the words with products and screen context.
    if (aiReady(voice)) {
      setThinking(true);
      setError(null);
      const shownDraft = pendingDraft ?? (draftIdRef.current ? state.drafts.find((d) => d.id === draftIdRef.current) : undefined);
      const pendingSummary = shownDraft ? draftSummary(shownDraft, t, lang) : null;
      void askAi({
        text: transcript,
        key: voice.aiKey,
        baseUrl: voice.aiBaseUrl,
        model: voice.aiModel,
        context: {
          lang,
          path: window.location.pathname,
          products: state.products,
          pendingDraft: pendingSummary,
          productFormOpen: false,
          settings: state.settings,
        },
      })
        .then((steps) => {
          if (!openRef.current) return;
          setThinking(false);
          if (steps === null) {
            // AI call failed: use the built-in rules so the order is not lost.
            runLocalRef.current(transcript);
            return;
          }
          if (steps.length === 0) {
            clearHeard();
            // Noise gives an empty reply. Do not show an error for it.
            if (isMeaningfulOrder(transcript)) setError(t('agent.notUnderstood'));
            resumeListening();
            return;
          }
          runStepsRef.current(steps, transcript);
        })
        .catch(() => {
          if (!openRef.current) return;
          setThinking(false);
          runLocalRef.current(transcript);
        });
      return;
    }

    runLocalRef.current(transcript);
  };

  runRef.current = runTranscript;

  const submit = () => {
    if (transcribing || thinking) return;
    const typed = text.trim();
    if (voice.engine !== 'browser' && listening && !typed) {
      // Done before the silence timer: send what was recorded so far.
      finishRecorder();
      return;
    }
    if (!typed) return;
    runTranscript(typed);
  };

  if (!open && !draftId && !notice) return null;
  const draft = draftId ? state.drafts.find((d) => d.id === draftId) : undefined;
  const pendingDraft = draft?.status === 'pending';
  const doneDisabled =
    transcribing || thinking || (!text.trim() && !(voice.engine !== 'browser' && listening));

  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-3 lg:bottom-6">
      <div
        role="dialog"
        aria-label={t('agent.title')}
        className="pointer-events-auto w-full max-w-md rounded-2xl border border-border bg-surface p-3 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full ${
                listening ? 'bg-danger/15 text-danger' : 'bg-primary/10 text-primary'
              }`}
            >
              <Icon name="mic" className="h-4 w-4" />
            </span>
            {listening ? (
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
                {t('agent.listening')}
              </span>
            ) : paused ? (
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-ink-muted" />
                {t('agent.paused')}
              </span>
            ) : transcribing ? (
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
                {t('agent.transcribing')}
              </span>
            ) : thinking ? (
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
                {t('agent.thinking')}
              </span>
            ) : (
              t('agent.title')
            )}
          </p>
          <button
            type="button"
            className="btn-ghost !min-h-[36px] !px-2"
            onClick={closeAll}
            aria-label={t('agent.stop')}
            title={t('agent.stop')}
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">
          {paused ? t('agent.pausedHint') : t('agent.alwaysOnHint')}
        </p>

        {notice && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-success/30 bg-success/10 px-2.5 py-2">
            <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <p className="min-w-0 flex-1 text-xs font-semibold text-ink">
              {t('jarvis.done')}: <span className="font-medium text-ink-muted">{notice}</span>
            </p>
          </div>
        )}

        {draft && (
          <div className="mt-2">
            <DraftCard key={draft.id} draft={draft} />
            {pendingDraft && <p className="mt-1.5 text-[11px] font-medium text-ink-muted">{t('agent.draftVoiceHint')}</p>}
          </div>
        )}

        {!draft && paused && (
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-primary btn-sm flex-1" onClick={resumeFromPause}>
              <Icon name="mic" className="h-4 w-4" />
              {t('agent.start')}
            </button>
            <button type="button" className="btn-outline btn-sm flex-1" onClick={closeAll}>
              <Icon name="stop" className="h-4 w-4" />
              {t('agent.stop')}
            </button>
          </div>
        )}

        {!draft && !paused && (
          <>
            <input
              className="input mt-2 !py-2"
              aria-label={t('agent.title')}
              placeholder={t('agent.placeholder')}
              value={text}
              onChange={(e) => {
                clearIdleTimer();
                textRef.current = e.target.value;
                setText(e.target.value);
                baseRef.current = '';
                finalRef.current = '';
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn-primary btn-sm flex-1" onClick={submit} disabled={doneDisabled}>
                <Icon name="check" className="h-4 w-4" />
                {t('agent.done')}
              </button>
              <button type="button" className="btn-outline btn-sm flex-1" onClick={closeAll}>
                <Icon name="stop" className="h-4 w-4" />
                {t('agent.stop')}
              </button>
            </div>
          </>
        )}

        {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}
      </div>
    </div>
  );
}
