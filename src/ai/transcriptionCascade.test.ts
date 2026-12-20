import {
  chooseRecognizerLocale,
  planCapture,
  settleRecognition,
  shouldSwitchToRecorder,
  type PermissionState,
  type RecognizerLocales,
  type RecognizerProbe,
} from "@/src/ai/transcriptionCascade";

function fakeProbe(
  over: {
    available?: boolean;
    recording?: boolean;
    permission?: PermissionState;
    locales?: RecognizerLocales | Error;
    throws?: boolean;
  } = {},
): RecognizerProbe {
  return {
    isAvailable: () => {
      if (over.throws) throw new Error("modulo nativo assente");
      return over.available ?? true;
    },
    supportsRecording: () => over.recording ?? true,
    ensurePermission: async () => over.permission ?? "granted",
    locales: async () => {
      if (over.locales instanceof Error) throw over.locales;
      return over.locales ?? { installed: ["it-IT", "en-US"], supported: [] };
    },
  };
}

describe("chooseRecognizerLocale", () => {
  it("la lingua dell'app installata si riconosce sul telefono", () => {
    const locales = { installed: ["en-US", "it-IT"], supported: [] };
    expect(chooseRecognizerLocale("it", locales)).toEqual({
      lang: "it-IT",
      onDevice: true,
    });
    expect(chooseRecognizerLocale("en", locales)).toEqual({
      lang: "en-US",
      onDevice: true,
    });
  });

  it("accetta un'altra variante della stessa lingua, ma non un'altra lingua", () => {
    expect(
      chooseRecognizerLocale("en", {
        installed: ["it-IT", "en_GB"],
        supported: [],
      }),
    ).toEqual({ lang: "en_GB", onDevice: true });
    expect(
      chooseRecognizerLocale("it", { installed: ["en-US"], supported: [] }),
    ).toEqual({ lang: "it-IT", onDevice: false });
  });

  it("senza il modello installato ascolta in rete", () => {
    expect(
      chooseRecognizerLocale("it", { installed: [], supported: ["it-CH"] }),
    ).toEqual({ lang: "it-CH", onDevice: false });
  });
});

describe("planCapture", () => {
  it("con tutto a posto ascolta il telefono nella lingua dell'app", async () => {
    await expect(planCapture(fakeProbe(), "it")).resolves.toEqual({
      kind: "recognizer",
      lang: "it-IT",
      onDevice: true,
    });
  });

  it("riconoscitore assente: registratore per Gemini", async () => {
    await expect(
      planCapture(fakeProbe({ available: false }), "it"),
    ).resolves.toEqual({ kind: "recorder", reason: "unavailable" });
  });

  it("senza il file registrato non si rischia di far ripetere la frase", async () => {
    await expect(
      planCapture(fakeProbe({ recording: false }), "it"),
    ).resolves.toEqual({ kind: "recorder", reason: "no-recording" });
  });

  it("permesso del riconoscimento negato: registratore per Gemini", async () => {
    await expect(
      planCapture(fakeProbe({ permission: "speech-denied" }), "it"),
    ).resolves.toEqual({ kind: "recorder", reason: "permission" });
  });

  it("microfono negato: non ascolta nessuno", async () => {
    await expect(
      planCapture(fakeProbe({ permission: "microphone-denied" }), "it"),
    ).resolves.toEqual({ kind: "denied" });
  });

  it("un guasto del modulo nativo non blocca la voce", async () => {
    await expect(
      planCapture(fakeProbe({ throws: true }), "it"),
    ).resolves.toEqual({ kind: "recorder", reason: "probe-failed" });
  });

  it("lingue illeggibili: si prova in rete con il tag preferito", async () => {
    await expect(
      planCapture(fakeProbe({ locales: new Error("error_5") }), "en"),
    ).resolves.toEqual({ kind: "recognizer", lang: "en-US", onDevice: false });
  });
});

describe("settleRecognition", () => {
  const audioUri = "file:///cache/kaltrack-voice.wav";

  it("una frase riconosciuta resta sul telefono", () => {
    expect(
      settleRecognition({
        finals: ["ho mangiato ", "una mela"],
        error: null,
        audioUri,
      }),
    ).toEqual({ source: "device", text: "ho mangiato una mela" });
  });

  it("niente riconosciuto: il file va a Gemini", () => {
    expect(
      settleRecognition({ finals: ["  "], error: null, audioUri }),
    ).toEqual({
      source: "gemini",
      uri: audioUri,
      reason: "empty",
    });
  });

  it("un errore del riconoscitore manda il file a Gemini anche con testo parziale", () => {
    expect(
      settleRecognition({
        finals: ["ho mangiato"],
        error: "network",
        audioUri,
      }),
    ).toEqual({ source: "gemini", uri: audioUri, reason: "error" });
  });

  it("il silenzio dopo la frase non la mette in dubbio", () => {
    expect(
      settleRecognition({
        finals: ["8000 passi"],
        error: "no-speech",
        audioUri,
      }),
    ).toEqual({ source: "device", text: "8000 passi" });
  });

  it("né testo né audio: una frase non sentita", () => {
    expect(
      settleRecognition({ finals: [], error: "client", audioUri: null }),
    ).toEqual({ source: "device", text: "" });
  });
});

describe("shouldSwitchToRecorder", () => {
  it("un errore a metà ascolto passa al registratore", () => {
    expect(
      shouldSwitchToRecorder({
        finals: [],
        error: "language-not-supported",
        audioUri: null,
      }),
    ).toBe(true);
  });

  it("il silenzio dopo una frase riconosciuta la tiene", () => {
    expect(
      shouldSwitchToRecorder({
        finals: ["8000 passi"],
        error: "speech-timeout",
        audioUri: null,
      }),
    ).toBe(false);
  });
});
