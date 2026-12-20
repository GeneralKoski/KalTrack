import { setAudioModeAsync } from "expo-audio";
import {
  ExpoSpeechRecognitionModule as Speech,
  type ExpoSpeechRecognitionOptions,
} from "expo-speech-recognition";
import { useCallback, useEffect, useRef, useState } from "react";

import { aiLanguage } from "@/src/ai/config";
import { DOMAIN_TERMS } from "@/src/ai/transcribe";
import {
  planCapture,
  settleRecognition,
  shouldSwitchToRecorder,
  type CapturedVoice,
  type FallbackReason,
  type RecognitionOutcome,
  type RecognizerChoice,
  type RecognizerLocales,
  type RecognizerProbe,
} from "@/src/ai/transcriptionCascade";
import { useVoiceRecording } from "@/src/hooks/useVoiceRecording";
import { logger } from "@/src/utils/logger";

export interface VoiceCapture {
  level: number | null;
  /** Vero solo se qualcosa sta davvero ascoltando. */
  start: () => Promise<boolean>;
  /** Il testo del telefono o il file per Gemini; null se non c'è niente. */
  stop: () => Promise<CapturedVoice | null>;
  cancel: () => Promise<void>;
}

/** Un nome fisso: ogni ascolto sovrascrive il precedente invece di accumulare file in cache. */
const RECORDING_FILE = "kaltrack-voice.wav";
/** Quanto si aspetta il risultato finale dopo lo stop, prima di abbandonare. */
const STOP_TIMEOUT_MS = 5_000;
/** Il file è chiuso subito dopo la fine; oltre questo non arriverà più. */
const AUDIO_END_TIMEOUT_MS = 1_000;
/** Interrogare il servizio può non rispondere mai su alcuni telefoni. */
const LOCALES_TIMEOUT_MS = 1_500;

const within = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });

/**
 * Le lingue installate cambiano di rado, e chiederle costa un collegamento al
 * servizio a ogni tocco del microfono. Si dimenticano quando il riconoscitore
 * rifiuta la lingua.
 */
let cachedLocales: RecognizerLocales | null = null;

const probe: RecognizerProbe = {
  isAvailable: () => Speech.isRecognitionAvailable(),
  supportsRecording: () => Speech.supportsRecording(),
  ensurePermission: async () => {
    let permission = await Speech.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Speech.requestPermissionsAsync();
    }
    if (permission.granted) return "granted";
    const microphone = await Speech.getMicrophonePermissionsAsync();
    return microphone.granted ? "speech-denied" : "microphone-denied";
  },
  locales: async () => {
    if (cachedLocales) return cachedLocales;
    const result = await within(
      Speech.getSupportedLocales({}).then((r) => ({
        installed: r.installedLocales,
        supported: r.locales,
      })),
      LOCALES_TIMEOUT_MS,
      null,
    );
    if (!result) return { installed: [], supported: [] };
    cachedLocales = result;
    return result;
  },
};

function recognizerOptions(
  choice: RecognizerChoice,
  language: string,
): ExpoSpeechRecognitionOptions {
  return {
    lang: choice.lang,
    // Si ascolta finché l'utente non tocca la palla, come col registratore.
    continuous: true,
    interimResults: false,
    maxAlternatives: 1,
    requiresOnDeviceRecognition: choice.onDevice,
    addsPunctuation: true,
    contextualStrings: DOMAIN_TERMS[language] ?? DOMAIN_TERMS.en,
    // Il file per Gemini, scritto nello stesso ascolto. Su iOS il default è
    // float a 48 kHz: 16 kHz interi pesano un sesto e bastano alla voce.
    recordingOptions: {
      persist: true,
      outputFileName: RECORDING_FILE,
      outputSampleRate: 16_000,
      outputEncoding: "pcmFormatInt16",
    },
    volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
  };
}

/** Il volume del riconoscitore va da -2 a 10, e sotto lo zero non si sente niente. */
const levelOf = (value: number): number => Math.min(1, Math.max(0, value / 10));

interface Listening extends RecognitionOutcome {
  stopping: boolean;
  ended: Promise<void>;
  audioEnded: Promise<void>;
  close: () => void;
}

/**
 * Ascolta la voce con il riconoscitore del telefono e, quando non si può,
 * con il registratore per Gemini. Le decisioni stanno in
 * `src/ai/transcriptionCascade.ts`; qui solo i moduli nativi.
 */
export function useVoiceCapture(): VoiceCapture {
  const recording = useVoiceRecording();
  const [speechLevel, setSpeechLevel] = useState<number | null>(null);

  const listeningRef = useRef<Listening | null>(null);
  /** Perché si sta registrando per Gemini; null quando ascolta il telefono. */
  const recorderReasonRef = useRef<FallbackReason | null>(null);
  /** L'avvio del registratore dopo un errore a metà ascolto. */
  const switchingRef = useRef<Promise<boolean> | null>(null);
  /** Cresce a ogni annullamento: un avvio ancora in corso sa che è scaduto. */
  const generationRef = useRef(0);

  const open = useCallback((): Listening => {
    let markEnded = () => {};
    let markAudioEnded = () => {};
    const listening: Listening = {
      finals: [],
      error: null,
      audioUri: null,
      stopping: false,
      ended: new Promise((resolve) => (markEnded = resolve)),
      audioEnded: new Promise((resolve) => (markAudioEnded = resolve)),
      close: () => {},
    };
    const subscriptions = [
      Speech.addListener("result", (event) => {
        const transcript = event.results[0]?.transcript;
        if (event.isFinal && transcript) listening.finals.push(transcript);
      }),
      Speech.addListener("audioend", (event) => {
        listening.audioUri = event.uri;
        markAudioEnded();
      }),
      Speech.addListener("volumechange", (event) => {
        setSpeechLevel(levelOf(event.value));
      }),
      Speech.addListener("error", (event) => {
        // "aborted" è il nostro annullamento, non un guasto del riconoscitore.
        if (event.error === "aborted") return;
        listening.error = event.error;
        if (event.error === "language-not-supported") cachedLocales = null;
        if (listening.stopping) return;
        if (!shouldSwitchToRecorder(listening)) return;
        logger.warn(
          `[voice] riconoscitore fermo mentre ascoltava (${event.error}), si registra per Gemini`,
        );
        listening.stopping = true;
        recorderReasonRef.current = "error";
        // Il microfono del riconoscitore si libera solo alla sua fine; un
        // annullamento arrivato nel frattempo vince.
        const generation = generationRef.current;
        switchingRef.current = within(listening.ended, 1_000, undefined).then(
          () => generation === generationRef.current && recording.start(),
        );
      }),
      Speech.addListener("end", () => {
        setSpeechLevel(null);
        markEnded();
      }),
    ];
    listening.close = () => subscriptions.forEach((s) => s.remove());
    return listening;
  }, [recording]);

  const cancel = useCallback(async () => {
    generationRef.current++;
    const listening = listeningRef.current;
    listeningRef.current = null;
    recorderReasonRef.current = null;
    switchingRef.current = null;
    setSpeechLevel(null);
    if (listening) {
      listening.stopping = true;
      listening.close();
      try {
        Speech.abort();
      } catch (cause) {
        logger.warn("[voice] annullamento riconoscitore fallito", cause);
      }
    }
    await recording.cancel();
  }, [recording]);

  const start = useCallback(async () => {
    const generation = generationRef.current;
    const language = aiLanguage();
    const plan = await planCapture(probe, language);
    if (generation !== generationRef.current) return false;

    if (plan.kind === "denied") return false;
    if (plan.kind === "recorder") {
      logger.info(`[voice] trascrizione con Gemini (${plan.reason})`);
      recorderReasonRef.current = plan.reason;
      return recording.start();
    }

    const listening = open();
    try {
      Speech.start(recognizerOptions(plan, language));
    } catch (cause) {
      listening.close();
      logger.warn(
        "[voice] avvio riconoscitore fallito, si registra per Gemini",
        cause,
      );
      recorderReasonRef.current = "error";
      return recording.start();
    }
    listeningRef.current = listening;
    logger.info(
      `[voice] trascrizione sul telefono (${plan.lang}, ${plan.onDevice ? "senza rete" : "in rete"})`,
    );
    return true;
  }, [open, recording]);

  const stop = useCallback(async (): Promise<CapturedVoice | null> => {
    const listening = listeningRef.current;
    listeningRef.current = null;
    const switching = switchingRef.current;
    switchingRef.current = null;
    const reason = recorderReasonRef.current;
    recorderReasonRef.current = null;

    if (reason) {
      listening?.close();
      if (switching && !(await switching)) return null;
      const uri = await recording.stop();
      return uri ? { source: "gemini", uri, reason } : null;
    }
    if (!listening) return null;

    listening.stopping = true;
    let ended = false;
    try {
      Speech.stop();
      ended = await within(
        listening.ended.then(() => true),
        STOP_TIMEOUT_MS,
        false,
      );
    } catch (cause) {
      logger.warn("[voice] stop del riconoscitore fallito", cause);
    }
    if (!ended) {
      logger.warn("[voice] il riconoscitore non si è chiuso, si interrompe");
      try {
        Speech.abort();
      } catch {
        // Già fermo.
      }
    }
    await within(listening.audioEnded, AUDIO_END_TIMEOUT_MS, undefined);
    listening.close();
    setSpeechLevel(null);
    // Su iOS il riconoscitore lascia la sessione audio in registrazione, che
    // abbassa il volume della risposta parlata.
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});

    const captured = settleRecognition(listening);
    if (captured.source === "gemini") {
      logger.info(
        `[voice] il telefono non basta (${captured.reason}), trascrive Gemini`,
      );
    }
    return captured;
  }, [recording]);

  useEffect(
    () => () => {
      const listening = listeningRef.current;
      if (!listening) return;
      listening.close();
      try {
        Speech.abort();
      } catch {
        // Già fermo.
      }
    },
    [],
  );

  return {
    level: speechLevel ?? recording.level,
    start,
    stop,
    cancel,
  };
}
