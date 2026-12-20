import { AssistantButton } from "@/src/containers/assistant/AssistantButton";
import React from "react";
import { TouchableOpacity } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

/*
 * Il barrel `kal` porta `PhotoField`, che importa `DfBottomSheet`, che importa
 * @gorhom/bottom-sheet - e quello, sotto jest, cerca il modulo nativo di
 * react-native-worklets che qui non c'e'. Niente di tutto cio' c'entra con
 * quel che si verifica (se l'ascolto parte o si naviga ai piani), quindi si
 * mocka solo `MetalSurface`, l'unica esportazione che questo file usa.
 */
jest.mock("@/src/components/kal", () => ({
  MetalSurface: ({ children }: { children: React.ReactNode }) => children,
}));

const mockStartListening = jest.fn(async () => undefined);
jest.mock("@/src/containers/assistant/useAssistantSession", () => ({
  useAssistantSession: () => ({
    phase: "idle",
    level: null,
    transcript: "",
    reply: "",
    pending: [],
    executed: [],
    failure: null,
    spokenReplyUnavailable: false,
    cancelListening: jest.fn(),
    startListening: mockStartListening,
    stopListening: jest.fn(),
    submitText: jest.fn(),
    resolvePending: jest.fn(),
    reset: jest.fn(),
  }),
}));

// L'overlay non c'entra con la logica verificata qui, ma il suo prop
// `visible` e' l'unico modo di vedere dall'esterno se `setOpen(true)` e'
// scattato: senza chiamare l'AI davvero, e' il segno che il cancello ha
// lasciato passare l'azione invece di navigare.
const mockOverlay = jest.fn();
jest.mock("@/src/containers/assistant/AssistantOverlay", () => ({
  AssistantOverlay: (props: { visible: boolean }) => {
    mockOverlay(props);
    return null;
  },
}));

/*
 * `useAssistantLaunch` e' il hook vero (src/services/assistantLaunch.ts):
 * non lo si mocka, si simula il deep link mockando `expo-linking` a monte,
 * cosi' il test esercita davvero il percorso che parte da
 * `kaltrack://assistente`.
 */
let deepLinkHandler: ((event: { url: string }) => void) | null = null;
jest.mock("expo-linking", () => ({
  getInitialURL: jest.fn(async () => null),
  addEventListener: (
    _event: string,
    handler: (e: { url: string }) => void,
  ) => {
    deepLinkHandler = handler;
    return { remove: jest.fn() };
  },
}));

beforeEach(() => {
  mockStartListening.mockClear();
  mockOverlay.mockClear();
  deepLinkHandler = null;
});

const lastVisible = (): boolean =>
  Boolean(mockOverlay.mock.calls.at(-1)?.[0]?.visible);

describe("AssistantButton, il tocco sul microfono", () => {
  it("senza account il tocco apre l'overlay", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<AssistantButton />);
    });

    act(() => {
      renderer.root.findByType(TouchableOpacity).props.onPress();
    });

    expect(lastVisible()).toBe(true);
  });
});

describe("AssistantButton, la scorciatoia da fuori l'app", () => {
  it("la scorciatoia apre l'ascolto, anche senza account", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<AssistantButton />);
      await Promise.resolve();
    });

    await act(async () => {
      deepLinkHandler?.({ url: "kaltrack://assistente" });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockStartListening).toHaveBeenCalledTimes(1);

    act(() => {
      renderer.unmount();
    });
  });
});
