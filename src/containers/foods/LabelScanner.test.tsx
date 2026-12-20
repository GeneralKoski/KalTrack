import type { LabelReading } from "@/src/ai/readNutritionLabel";
import { LabelScanner } from "@/src/containers/foods/LabelScanner";
import React from "react";
import { useForm, FormProvider, type UseFormReturn } from "react-hook-form";
import { TouchableOpacity } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

let mockHasKey = true;
jest.mock("@/src/ai/config", () => ({
  hasAiKey: () => mockHasKey,
}));

const mockExtract = jest.fn<Promise<string[]>, [string]>();
jest.mock("expo-text-extractor", () => ({
  isSupported: true,
  extractTextFromImage: (uri: string) => mockExtract(uri),
}));

const mockReadNutritionLabel = jest.fn<Promise<LabelReading>, [string]>();
jest.mock("@/src/ai/readNutritionLabel", () => ({
  ...jest.requireActual("@/src/ai/readNutritionLabel"),
  readNutritionLabel: (uri: string) => mockReadNutritionLabel(uri),
}));

const mockRequestCameraPermissions = jest.fn(async () => ({ granted: false }));
const mockLaunchCamera = jest.fn(async () => ({
  canceled: false,
  assets: [{ uri: "file:///label.jpg" }],
}));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: () => mockRequestCameraPermissions(),
  launchCameraAsync: () => mockLaunchCamera(),
  launchImageLibraryAsync: jest.fn(),
}));

const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
jest.mock("@/src/utils/toast", () => ({
  showToast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

interface Values {
  name: string;
  defaultServingG: number | null;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

let form!: UseFormReturn<Values>;

const Wrapper: React.FC = () => {
  form = useForm<Values>({
    defaultValues: { name: "", defaultServingG: null },
  });
  return (
    <FormProvider {...form}>
      <LabelScanner />
    </FormProvider>
  );
};

const pressCamera = async () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<Wrapper />);
  });
  const [cameraButton] = renderer.root.findAllByType(TouchableOpacity);
  await act(async () => {
    cameraButton.props.onPress();
  });
};

const PARTIAL = [
  "Energia 1891 kJ / 451 kcal",
  "Carboidrati 64 g",
  "Proteine 8,0 g",
];

beforeEach(() => {
  mockHasKey = true;
  mockRequestCameraPermissions.mockReset().mockResolvedValue({ granted: true });
  mockExtract.mockReset().mockResolvedValue([]);
  mockReadNutritionLabel.mockReset();
  mockToastSuccess.mockReset();
  mockToastError.mockReset();
});

describe("LabelScanner, la fotocamera dell'etichetta", () => {
  it("senza account apre comunque la fotocamera", async () => {
    mockRequestCameraPermissions.mockResolvedValue({ granted: false });
    await pressCamera();

    expect(mockRequestCameraPermissions).toHaveBeenCalledTimes(1);
  });

  /**
   * Con l'OCR sul telefono la chiave non serve più per scansionare: prima il
   * tocco apriva la richiesta della chiave e la fotocamera restava chiusa.
   */
  it("senza chiave AI legge l'etichetta sul telefono e riempie il modulo", async () => {
    mockHasKey = false;
    mockExtract.mockResolvedValue(PARTIAL);

    await pressCamera();

    expect(mockExtract).toHaveBeenCalledWith("file:///label.jpg");
    expect(mockReadNutritionLabel).not.toHaveBeenCalled();
    expect(form.getValues("kcal")).toBe(451);
    expect(form.getValues("carbs")).toBe(64);
    expect(form.getValues("protein")).toBe(8);
    expect(form.getValues("fat")).toBeUndefined();
    expect(mockToastSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("Grassi"),
      }),
    );
  });

  it("con la chiave passa al modello quando il telefono non legge abbastanza", async () => {
    mockExtract.mockResolvedValue(PARTIAL);
    mockReadNutritionLabel.mockResolvedValue({
      per100: { kcal: 451, protein: 8, carbs: 64, fat: 17 },
      productName: "Frollini",
      servingG: 30,
      missing: [],
    });

    await pressCamera();

    expect(mockReadNutritionLabel).toHaveBeenCalledWith("file:///label.jpg");
    expect(form.getValues("fat")).toBe(17);
    expect(form.getValues("name")).toBe("Frollini");
    expect(form.getValues("defaultServingG")).toBe(30);
  });

  it("dice che non ha letto niente quando la foto non è un'etichetta", async () => {
    mockHasKey = false;

    await pressCamera();

    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });
});
