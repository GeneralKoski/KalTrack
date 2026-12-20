import type { AssistantContext } from "@/src/ai/assistant";
import { runAssistant } from "@/src/ai/assistant";
import {
  useAssistantSession,
  type AssistantSession,
} from "@/src/containers/assistant/useAssistantSession";
import { transcribeVoice } from "@/src/ai/transcribe";
import { i18n } from "@/src/i18n";
import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("@/src/ai/assistant", () => ({
  ...jest.requireActual("@/src/ai/assistant"),
  runAssistant: jest.fn(),
}));

let mockHasKey = true;
jest.mock("@/src/ai/config", () => ({
  ...jest.requireActual("@/src/ai/config"),
  hasAiKey: () => mockHasKey,
}));

let mockOnline = true;
jest.mock("@/src/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline,
}));

const mockRecording = {
  level: null,
  start: jest.fn(async () => true),
  stop: jest.fn(async () => "file:///voce.m4a"),
  cancel: jest.fn(async () => undefined),
};
jest.mock("@/src/hooks/useVoiceRecording", () => ({
  useVoiceRecording: () => mockRecording,
}));

jest.mock("@/src/ai/speak", () => ({
  speak: jest.fn(async () => true),
  stopSpeaking: jest.fn(),
}));

jest.mock("@/src/ai/transcribe", () => ({
  ...jest.requireActual("@/src/ai/transcribe"),
  transcribeVoice: jest.fn(),
}));

jest.mock("expo-audio", () => ({
  setAudioModeAsync: async () => undefined,
}));

/*
 * Il riconoscitore del telefono, finto: i suoi eventi li manda il test. Di
 * serie non c'è, così i test scritti per il registratore restano com'erano.
 */
type SpeechListener = (event: unknown) => void;
const mockSpeech = {
  available: false,
  speechGranted: true,
  listeners: new Map<string, Set<SpeechListener>>(),
  start: jest.fn<void, [{ lang: string; requiresOnDeviceRecognition: boolean }]>(),
  onStop: (): void => undefined,
  emit(name: string, event: unknown = null) {
    this.listeners.get(name)?.forEach((listener) => listener(event));
  },
};
jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => mockSpeech.available,
    supportsRecording: () => true,
    getPermissionsAsync: async () => ({
      granted: mockSpeech.speechGranted,
      canAskAgain: false,
    }),
    requestPermissionsAsync: async () => ({
      granted: mockSpeech.speechGranted,
      canAskAgain: false,
    }),
    getMicrophonePermissionsAsync: async () => ({
      granted: true,
      canAskAgain: false,
    }),
    getSupportedLocales: async () => ({
      locales: [],
      installedLocales: ["it-IT", "en-US"],
    }),
    addListener: (name: string, listener: SpeechListener) => {
      const set = mockSpeech.listeners.get(name) ?? new Set<SpeechListener>();
      set.add(listener);
      mockSpeech.listeners.set(name, set);
      return { remove: () => set.delete(listener) };
    },
    start: (options: { lang: string; requiresOnDeviceRecognition: boolean }) =>
      mockSpeech.start(options),
    stop: () => mockSpeech.onStop(),
    abort: () => undefined,
  },
}));

const DEVICE_WAV = "file:///cache/kaltrack-voice.wav";

/** Quel che il riconoscitore manda allo stop: i risultati, poi il file, poi la fine. */
function recognizerStopsWith(events: [string, unknown][]) {
  mockSpeech.onStop = () => {
    for (const [name, event] of events) mockSpeech.emit(name, event);
    mockSpeech.emit("audioend", { uri: DEVICE_WAV });
    mockSpeech.emit("end");
  };
}

const finalResult = (transcript: string): [string, unknown] => [
  "result",
  { isFinal: true, results: [{ transcript, confidence: 1, segments: [] }] },
];

const runAssistantMock = runAssistant as jest.MockedFunction<
  typeof runAssistant
>;
const transcribeMock = transcribeVoice as jest.MockedFunction<
  typeof transcribeVoice
>;

const context: AssistantContext = {
  now: new Date(2026, 7, 28, 20, 41),
  date: "2026-08-28",
};

function mount(): () => AssistantSession {
  let session: AssistantSession | null = null;
  function Harness() {
    session = useAssistantSession(() => context);
    return null;
  }
  act(() => {
    create(<Harness />);
  });
  return () => {
    if (!session) throw new Error("hook non montato");
    return session;
  };
}

beforeEach(() => {
  mockSpeech.available = false;
  mockSpeech.speechGranted = true;
  mockSpeech.start.mockReset();
  mockSpeech.onStop = () => undefined;
  mockRecording.start.mockClear();
  mockHasKey = true;
  mockOnline = true;
  runAssistantMock.mockReset();
  transcribeMock.mockReset();
});

describe("useAssistantSession: il percorso senza modello", () => {
  it("una frase di passi scritta non chiama il modello", async () => {
    const session = mount();

    await act(async () => {
      await session().submitText("8000 passi");
    });

    expect(runAssistantMock).not.toHaveBeenCalled();
    expect(session().phase).toBe("confirming");
    expect(session().pending.map((i) => i.toolName)).toEqual(["log_steps"]);
    expect(session().reply).toBe("28/08: 8000 passi. Confermi?");
  });

  it("funziona anche senza rete e senza chiave, perché non le usa", async () => {
    mockHasKey = false;
    mockOnline = false;
    const session = mount();

    await act(async () => {
      await session().submitText("peso 78,5");
    });

    expect(session().failure).toBeNull();
    expect(session().pending.map((i) => i.toolName)).toEqual(["log_weight"]);
  });

  it("senza rete una frase che serve al modello resta un errore di rete", async () => {
    mockOnline = false;
    const session = mount();

    await act(async () => {
      await session().submitText("ho mangiato una mela");
    });

    expect(runAssistantMock).not.toHaveBeenCalled();
    expect(session().failure).toBe("offline");
  });

  it("il resto va al modello come prima", async () => {
    runAssistantMock.mockResolvedValue({ reply: "Fatto.", intents: [] });
    const session = mount();

    await act(async () => {
      await session().submitText("ho fatto 8000 passi e mangiato una mela");
    });

    expect(runAssistantMock).toHaveBeenCalledTimes(1);
    expect(session().reply).toBe("Fatto.");
  });

  it("dopo la trascrizione vocale salta il modello allo stesso modo", async () => {
    transcribeMock.mockResolvedValue("ieri 12000 passi");
    const session = mount();

    await act(async () => {
      await session().startListening();
    });
    await act(async () => {
      await session().stopListening();
    });

    expect(runAssistantMock).not.toHaveBeenCalled();
    expect(session().pending[0].preview.lines).toEqual(["27/08: 12000 passi"]);
  });
});

describe("useAssistantSession: la trascrizione sul telefono", () => {
  async function speak(session: () => AssistantSession) {
    await act(async () => {
      await session().startListening();
    });
    await act(async () => {
      await session().stopListening();
    });
  }

  it("una frase capita dal telefono non chiama Gemini", async () => {
    mockSpeech.available = true;
    recognizerStopsWith([finalResult("ieri 12000 passi")]);
    const session = mount();

    await speak(session);

    expect(mockRecording.start).not.toHaveBeenCalled();
    expect(transcribeMock).not.toHaveBeenCalled();
    expect(runAssistantMock).not.toHaveBeenCalled();
    expect(session().transcript).toBe("ieri 12000 passi");
    expect(session().pending[0].preview.lines).toEqual(["27/08: 12000 passi"]);
  });

  it("offline e senza chiave, una frase capita dal telefono si registra", async () => {
    mockHasKey = false;
    mockOnline = false;
    mockSpeech.available = true;
    recognizerStopsWith([finalResult("8000 passi")]);
    const session = mount();

    await speak(session);

    expect(session().failure).toBeNull();
    expect(session().pending.map((i) => i.toolName)).toEqual(["log_steps"]);
  });

  it("offline, una frase che serve al modello resta un errore di rete", async () => {
    mockOnline = false;
    mockSpeech.available = true;
    recognizerStopsWith([finalResult("ho mangiato una mela")]);
    const session = mount();

    await speak(session);

    expect(runAssistantMock).not.toHaveBeenCalled();
    expect(session().failure).toBe("offline");
  });

  it("senza chiave e senza riconoscitore lo dice senza chiamare Gemini", async () => {
    mockHasKey = false;
    const session = mount();

    await speak(session);

    expect(transcribeMock).not.toHaveBeenCalled();
    expect(session().failure).toBe("no-key");
  });

  it("riconoscitore assente: registra e trascrive Gemini", async () => {
    transcribeMock.mockResolvedValue("ieri 12000 passi");
    const session = mount();

    await speak(session);

    expect(mockSpeech.start).not.toHaveBeenCalled();
    expect(mockRecording.start).toHaveBeenCalledTimes(1);
    expect(transcribeMock).toHaveBeenCalledWith("file:///voce.m4a");
  });

  it("permesso del riconoscimento negato: registra e trascrive Gemini", async () => {
    mockSpeech.available = true;
    mockSpeech.speechGranted = false;
    transcribeMock.mockResolvedValue("ieri 12000 passi");
    const session = mount();

    await speak(session);

    expect(mockSpeech.start).not.toHaveBeenCalled();
    expect(transcribeMock).toHaveBeenCalledWith("file:///voce.m4a");
  });

  it("un errore allo stop manda a Gemini l'audio dello stesso ascolto", async () => {
    mockSpeech.available = true;
    recognizerStopsWith([
      finalResult("ho mangiato"),
      ["error", { error: "network", message: "" }],
    ]);
    transcribeMock.mockResolvedValue("ho mangiato una mela");
    runAssistantMock.mockResolvedValue({ reply: "Fatto.", intents: [] });
    const session = mount();

    await speak(session);

    expect(mockRecording.start).not.toHaveBeenCalled();
    expect(transcribeMock).toHaveBeenCalledWith(DEVICE_WAV);
    expect(session().transcript).toBe("ho mangiato una mela");
  });

  it("niente riconosciuto: lo stesso audio va a Gemini", async () => {
    mockSpeech.available = true;
    recognizerStopsWith([]);
    transcribeMock.mockResolvedValue("ieri 12000 passi");
    const session = mount();

    await speak(session);

    expect(transcribeMock).toHaveBeenCalledWith(DEVICE_WAV);
    expect(session().pending[0].preview.lines).toEqual(["27/08: 12000 passi"]);
  });

  it("un errore mentre ascolta passa al registratore senza far ripetere", async () => {
    mockSpeech.available = true;
    transcribeMock.mockResolvedValue("ieri 12000 passi");
    const session = mount();

    await act(async () => {
      await session().startListening();
    });
    await act(async () => {
      mockSpeech.emit("error", { error: "language-not-supported", message: "" });
      mockSpeech.emit("audioend", { uri: DEVICE_WAV });
      mockSpeech.emit("end");
    });
    expect(session().phase).toBe("listening");
    expect(mockRecording.start).toHaveBeenCalledTimes(1);

    await act(async () => {
      await session().stopListening();
    });
    expect(transcribeMock).toHaveBeenCalledWith("file:///voce.m4a");
  });

  it("se dopo l'errore il registratore non parte, lo dice", async () => {
    mockSpeech.available = true;
    mockRecording.start.mockResolvedValueOnce(false);
    const session = mount();

    await act(async () => {
      await session().startListening();
    });
    await act(async () => {
      mockSpeech.emit("error", { error: "busy", message: "" });
      mockSpeech.emit("end");
    });
    await act(async () => {
      await session().stopListening();
    });

    expect(transcribeMock).not.toHaveBeenCalled();
    expect(session().failure).toBe("permission");
  });

  it("ascolta nella lingua dell'app", async () => {
    mockSpeech.available = true;
    const previous = i18n.locale;
    try {
      const session = mount();
      await act(async () => {
        await session().startListening();
      });
      i18n.locale = "en";
      await act(async () => {
        await session().startListening();
      });
    } finally {
      i18n.locale = previous;
    }

    expect(mockSpeech.start.mock.calls.map(([options]) => options.lang)).toEqual([
      "it-IT",
      "en-US",
    ]);
    expect(mockSpeech.start.mock.calls[0][0].requiresOnDeviceRecognition).toBe(
      true,
    );
  });
});
