export type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: any) => void) | null;
};

export function getSpeechRecognition(): (new () => SpeechRec) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition as new () => SpeechRec) || (w.webkitSpeechRecognition as new () => SpeechRec) || null;
}

/** Read the best text from a speech result event. */
export function readSpeechEvent(event: any): { finalText: string; interim: string } {
  let finalText = '';
  let interim = '';
  for (let i = 0; i < event.results.length; i += 1) {
    const res = event.results[i];
    let best = res[0];
    for (let j = 1; j < res.length; j += 1) {
      if ((res[j]?.confidence ?? 0) > (best?.confidence ?? 0)) best = res[j];
    }
    const piece = best?.transcript ?? '';
    if (res.isFinal) finalText += ` ${piece}`;
    else interim += ` ${piece}`;
  }
  return { finalText: finalText.trim(), interim: interim.trim() };
}
