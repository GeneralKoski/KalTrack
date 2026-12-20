/**
 * La cascata della trascrizione vocale: prima il riconoscitore del telefono,
 * Gemini solo quando quello non c'è, non ha il permesso o non restituisce
 * niente di affidabile.
 *
 * Ogni frase trascritta sul telefono è una richiesta Gemini in meno, e il
 * tetto giornaliero è per richieste (§ La quota in `CLAUDE.md`). Il
 * riconoscitore registra anche il file audio mentre ascolta, così un
 * riconoscimento fallito ripiega su Gemini con lo stesso audio e non chiede
 * di ripetere la frase.
 *
 * Qui stanno solo le decisioni, senza moduli nativi: la colla con
 * expo-speech-recognition è `src/hooks/useVoiceCapture.ts`.
 */

/** Il tag che il riconoscitore preferisce per ciascuna lingua dell'app. */
const PREFERRED_LOCALES: Record<string, string> = {
  it: "it-IT",
  en: "en-US",
};

export interface RecognizerLocales {
  /** Lingue con il modello già sul telefono: si riconoscono senza rete. */
  installed: string[];
  /** Tutte quelle che il servizio dichiara, rete compresa. */
  supported: string[];
}

export interface RecognizerChoice {
  lang: string;
  onDevice: boolean;
}

export type PermissionState = "granted" | "speech-denied" | "microphone-denied";

export interface RecognizerProbe {
  isAvailable(): boolean;
  supportsRecording(): boolean;
  ensurePermission(): Promise<PermissionState>;
  locales(): Promise<RecognizerLocales>;
}

export type FallbackReason =
  | "unavailable"
  | "no-recording"
  | "permission"
  | "probe-failed"
  | "error"
  | "empty";

export type CapturePlan =
  | ({ kind: "recognizer" } & RecognizerChoice)
  | { kind: "recorder"; reason: FallbackReason }
  /** Manca il microfono: nessuna delle due strade può ascoltare. */
  | { kind: "denied" };

export type CapturedVoice =
  | { source: "device"; text: string }
  | { source: "gemini"; uri: string; reason: FallbackReason };

export interface RecognitionOutcome {
  /** I risultati definitivi, uno per segmento di parlato. */
  finals: string[];
  error: string | null;
  /** Il file che il riconoscitore ha scritto mentre ascoltava. */
  audioUri: string | null;
}

const normalize = (tag: string): string => tag.replace(/_/g, "-").toLowerCase();

function matchLocale(language: string, locales: string[]): string | null {
  const preferred = normalize(PREFERRED_LOCALES[language] ?? language);
  const exact = locales.find((tag) => normalize(tag) === preferred);
  if (exact) return exact;
  return (
    locales.find((tag) => {
      const n = normalize(tag);
      return n === language || n.startsWith(`${language}-`);
    }) ?? null
  );
}

/**
 * Sul telefono se il modello della lingua è installato, altrimenti in rete.
 *
 * La rete del riconoscitore (Google su Android, Apple su iOS) non consuma
 * quota Gemini e non manda a terzi più di quanto mandi già Gemini, che è
 * anche lui Google: è comunque meglio del ripiego. Se rifiuta la lingua, il
 * suo errore fa ripiegare su Gemini.
 */
export function chooseRecognizerLocale(
  language: string,
  locales: RecognizerLocales,
): RecognizerChoice {
  const installed = matchLocale(language, locales.installed);
  if (installed) return { lang: installed, onDevice: true };
  return {
    lang:
      matchLocale(language, locales.supported) ??
      PREFERRED_LOCALES[language] ??
      language,
    onDevice: false,
  };
}

const EMPTY_LOCALES: RecognizerLocales = { installed: [], supported: [] };

export async function planCapture(
  probe: RecognizerProbe,
  language: string,
): Promise<CapturePlan> {
  try {
    if (!probe.isAvailable())
      return { kind: "recorder", reason: "unavailable" };
    // Senza il file registrato un riconoscimento fallito costringerebbe a
    // ripetere la frase: dove manca (Android sotto il 13) resta Gemini.
    if (!probe.supportsRecording()) {
      return { kind: "recorder", reason: "no-recording" };
    }
    const permission = await probe.ensurePermission();
    if (permission === "microphone-denied") return { kind: "denied" };
    // iOS chiede un permesso a parte per il riconoscimento: negato quello, il
    // microfono resta e si registra per Gemini.
    if (permission === "speech-denied") {
      return { kind: "recorder", reason: "permission" };
    }
    const locales = await probe.locales().catch(() => EMPTY_LOCALES);
    return { kind: "recognizer", ...chooseRecognizerLocale(language, locales) };
  } catch {
    return { kind: "recorder", reason: "probe-failed" };
  }
}

/**
 * Errori che non mettono in dubbio il testo già riconosciuto: dicono solo
 * che a un certo punto non si è più parlato.
 */
const SILENCE_ERRORS = new Set(["no-speech", "speech-timeout"]);

const joinFinals = (finals: string[]): string =>
  finals
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ");

/** Il testo del telefono se è affidabile, altrimenti l'audio per Gemini. */
export function settleRecognition(outcome: RecognitionOutcome): CapturedVoice {
  const text = joinFinals(outcome.finals);
  const silent = outcome.error === null || SILENCE_ERRORS.has(outcome.error);
  if (text && silent) return { source: "device", text };
  if (outcome.audioUri) {
    return {
      source: "gemini",
      uri: outcome.audioUri,
      reason: silent ? "empty" : "error",
    };
  }
  // Né testo né audio: per chi ascolta è una frase non sentita.
  return { source: "device", text: "" };
}

/**
 * Un errore arrivato mentre si sta ancora ascoltando ha spento il
 * riconoscitore: si continua col registratore, e la frase va a Gemini.
 *
 * Fa eccezione il silenzio dopo una frase già riconosciuta: quella frase c'è,
 * e il registratore ascolterebbe solo il resto del silenzio.
 */
export function shouldSwitchToRecorder(outcome: RecognitionOutcome): boolean {
  const text = joinFinals(outcome.finals);
  return !(text && outcome.error !== null && SILENCE_ERRORS.has(outcome.error));
}
