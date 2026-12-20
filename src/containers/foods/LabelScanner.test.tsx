import { LabelScanner } from "@/src/containers/foods/LabelScanner";
import React from "react";
import { useForm, FormProvider } from "react-hook-form";
import { TouchableOpacity } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("@/src/ai/config", () => ({
  hasAiKey: () => true,
}));

const mockReadNutritionLabel = jest.fn(async () => ({}));
jest.mock("@/src/ai/readNutritionLabel", () => ({
  readNutritionLabel: (...args: unknown[]) =>
    mockReadNutritionLabel(...(args as [])),
  labelUpdates: () => ({ nutrients: {}, name: null, defaultServingG: null, missing: [] }),
}));

const mockRequestCameraPermissions = jest.fn(async () => ({ granted: false }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: () => mockRequestCameraPermissions(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

// Non c'entra con quel che si verifica (se il tocco apre la fotocamera);
// porta DfAlert, che sotto Jest non si mocka gratis (vedi SessionScreen.test).
jest.mock("@/src/containers/settings/AiKeyPrompt", () => ({
  AiKeyPrompt: () => null,
}));

const Wrapper: React.FC = () => {
  const form = useForm({ defaultValues: { name: "", defaultServingG: null } });
  return (
    <FormProvider {...form}>
      <LabelScanner />
    </FormProvider>
  );
};

beforeEach(() => {
  mockRequestCameraPermissions.mockClear();
});

describe("LabelScanner, la fotocamera dell'etichetta", () => {
  it("senza account apre comunque la fotocamera", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<Wrapper />);
    });

    const [cameraButton] = renderer.root.findAllByType(TouchableOpacity);
    act(() => {
      cameraButton.props.onPress();
    });

    expect(mockRequestCameraPermissions).toHaveBeenCalledTimes(1);
  });
});
