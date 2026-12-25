/**
 * Wispr Flow voice interface.
 * REST endpoint: POST https://platform-api.wisprflow.ai/api/v1/dash/api
 * It takes base64 16 kHz WAV audio and a list of ISO 639-1 language codes.
 * No language list means Wispr Flow detects the language itself (100+ languages).
 */

const TARGET_RATE = 16000;
const WISPR_URL = 'https://platform-api.wisprflow.ai/api/v1/dash/api';

export interface WisprRequest {
  key: string;
  wavBase64: string;
  /** ISO 639-1 codes, for example ['hi', 'en']. Empty means auto detect. */
  languages: string[];
  contextWords?: string[];
}

export interface WisprResponse {
  text: string;
  detected?: string;
}

export async function transcribeWispr(req: WisprRequest): Promise<WisprResponse> {
  const body: Record<string, unknown> = { audio: req.wavBase64 };
  if (req.languages.length > 0) body.language = req.languages;
  body.context = {
    app: { type: 'other' },
    dictionary_context: (req.contextWords ?? []).slice(0, 100),
  };
  const res = await fetch(WISPR_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${req.key.trim()}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') detail = data.detail;
    } catch {
      // ignore
    }
    throw new Error(detail || `Wispr Flow returned ${res.status}`);
  }
  const data = await res.json();
  return {
    text: String(data?.text ?? '').trim(),
    detected: typeof data?.detected_language === 'string' ? data.detected_language : undefined,
  };
}

function resample(data: Float32Array, from: number, to: number): Float32Array {
  if (from === to || from <= 0) return data;
  const ratio = from / to;
  const outLen = Math.max(1, Math.floor(data.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const a = data[idx] ?? 0;
    const b = data[idx + 1] ?? a;
    out[i] = a + (b - a) * (pos - idx);
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i += 1, off += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export interface RecorderOptions {
  /** Stop and send the audio after this much silence. */
  silenceMs?: number;
  /** Hard stop after this much time. */
  maxMs?: number;
  onSpeechEnd: (wavBase64: string) => void;
  onError: (error: unknown) => void;
}

/**
 * Records the microphone to 16 kHz WAV and stops by itself after a short silence.
 */
export class VoiceRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private proc: ScriptProcessorNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private length = 0;
  private startedAt = 0;
  private lastVoiceAt = 0;
  private heardVoice = false;
  private done = false;
  private opts: RecorderOptions | null = null;

  async start(opts: RecorderOptions): Promise<void> {
    this.opts = opts;
    this.done = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('No microphone API');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.stream = stream;
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('No audio context');
      let ctx: AudioContext;
      try {
        ctx = new Ctor({ sampleRate: TARGET_RATE });
      } catch {
        ctx = new Ctor();
      }
      this.ctx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const sink = ctx.createGain();
      sink.gain.value = 0;
      src.connect(proc);
      proc.connect(sink);
      sink.connect(ctx.destination);
      this.src = src;
      this.proc = proc;
      this.sink = sink;

      this.chunks = [];
      this.length = 0;
      this.startedAt = performance.now();
      this.lastVoiceAt = this.startedAt;
      this.heardVoice = false;

      const silenceMs = opts.silenceMs ?? 1500;
      const maxMs = opts.maxMs ?? 30000;
      proc.onaudioprocess = (ev: AudioProcessingEvent) => {
        if (this.done) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        this.chunks.push(copy);
        this.length += input.length;
        let sum = 0;
        for (let i = 0; i < input.length; i += 1) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / input.length);
        const now = performance.now();
        if (rms > 0.012) {
          this.heardVoice = true;
          this.lastVoiceAt = now;
        }
        if (this.heardVoice && now - this.lastVoiceAt >= silenceMs) this.finish();
        else if (now - this.startedAt >= maxMs) this.finish();
      };
      void ctx.resume?.();
    } catch (err) {
      this.cleanup();
      this.opts = null;
      opts.onError(err);
    }
  }

  /** Stop now and send what was recorded so far. */
  stop(): void {
    this.finish();
  }

  /** Stop and throw the audio away. */
  cancel(): void {
    if (this.done) return;
    this.done = true;
    this.opts = null;
    this.cleanup();
  }

  private merge(): Float32Array {
    const out = new Float32Array(this.length);
    let off = 0;
    for (const c of this.chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    const rate = this.ctx?.sampleRate ?? TARGET_RATE;
    const data = this.merge();
    const cb = this.opts?.onSpeechEnd;
    this.opts = null;
    this.cleanup();
    if (!cb) return;
    const fixed = resample(data, rate, TARGET_RATE);
    cb(toBase64(encodeWav(fixed, TARGET_RATE)));
  }

  private cleanup(): void {
    try {
      if (this.proc) this.proc.onaudioprocess = null;
    } catch {
      // ignore
    }
    try {
      this.src?.disconnect();
      this.proc?.disconnect();
      this.sink?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.stream = null;
    this.proc = null;
    this.src = null;
    this.sink = null;
  }
}
