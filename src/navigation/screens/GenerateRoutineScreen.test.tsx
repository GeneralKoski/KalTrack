import { GenerateRoutineScreen } from "@/src/navigation/screens/GenerateRoutineScreen";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
const mockGoBack = jest.fn();
const mockReplace = jest.fn();
jest.mock("@/src/hooks/useAppNav", () => ({
  useAppNav: () => ({
    navigate: mockNavigate,
    popTo: mockPopTo,
    goBack: mockGoBack,
    replace: mockReplace,
  }),
}));

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: () => undefined,
}));

/*
 * `DfSelect` porta `@/components/ui/select`, un modulo gluestack ESM che il
 * transform di Jest non copre (stesso genere di problema di
 * `alert-dialog` in DfAlert, vedi SessionScreen.test.tsx). Il barrel `kal`
 * porta invece la catena reanimated/gorhom. Nessuno dei due c'entra con
 * quel che si verifica qui - se la schermata resta al suo posto.
 */
jest.mock("@/src/components/form/DfSelect", () => ({
  DfSelect: () => null,
}));
jest.mock("@/src/components/kal", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  ScreenBackground: () => null,
  SectionLabel: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("@/src/db/queries/exercises", () => ({
  listAvailableEquipment: jest.fn(async () => []),
}));

beforeEach(() => {
  mockNavigate.mockClear();
  mockPopTo.mockClear();
  mockGoBack.mockClear();
  mockReplace.mockClear();
});

describe("GenerateRoutineScreen, l'ingresso", () => {
  it("senza account la schermata resta (anche da deep link)", async () => {

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<GenerateRoutineScreen />);
      await Promise.resolve();
    });

    expect(mockReplace).not.toHaveBeenCalled();
    expect(renderer.toJSON()).not.toBeNull();

    act(() => {
      renderer.unmount();
    });
  });
});
