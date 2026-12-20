import type { LabelReading } from "@/src/ai/readNutritionLabel";
import { scanNutritionLabel } from "@/src/ai/scanLabel";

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

const COMPLETE = [
  "Energia 1891 kJ / 451 kcal",
  "Grassi 17 g",
  "Carboidrati 64 g",
  "Proteine 8,0 g",
];

/** Manca la riga dei grassi: sotto la soglia. */
const PARTIAL = [
  "Energia 1891 kJ / 451 kcal",
  "Carboidrati 64 g",
  "Proteine 8,0 g",
];

const FROM_AI: LabelReading = {
  per100: { kcal: 451, protein: 8, carbs: 64, fat: 17 },
  productName: "Frollini",
  servingG: 30,
  missing: ["sugars", "saturatedFat", "fiber", "salt"],
};

beforeEach(() => {
  mockHasKey = true;
  mockExtract.mockReset();
  mockReadNutritionLabel.mockReset().mockResolvedValue(FROM_AI);
});

describe("scanNutritionLabel, prima il telefono e poi il modello", () => {
  it("non chiama il modello quando il telefono ha letto abbastanza", async () => {
    mockExtract.mockResolvedValue(COMPLETE);

    const reading = await scanNutritionLabel("file:///label.jpg");

    expect(mockExtract).toHaveBeenCalledWith("file:///label.jpg");
    expect(mockReadNutritionLabel).not.toHaveBeenCalled();
    expect(reading.per100).toEqual({
      kcal: 451,
      fat: 17,
      carbs: 64,
      protein: 8,
    });
  });

  it("manda la stessa foto al modello quando la lettura non basta", async () => {
    mockExtract.mockResolvedValue(PARTIAL);

    const reading = await scanNutritionLabel("file:///label.jpg");

    expect(mockReadNutritionLabel).toHaveBeenCalledWith("file:///label.jpg");
    expect(reading).toBe(FROM_AI);
  });

  it("va al modello quando l'OCR del telefono fallisce", async () => {
    mockExtract.mockRejectedValue(new Error("ML Kit non disponibile"));

    expect(await scanNutritionLabel("file:///label.jpg")).toBe(FROM_AI);
  });

  it("senza chiave restituisce quel che ha letto il telefono", async () => {
    mockHasKey = false;
    mockExtract.mockResolvedValue(PARTIAL);

    const reading = await scanNutritionLabel("file:///label.jpg");

    expect(mockReadNutritionLabel).not.toHaveBeenCalled();
    expect(reading.per100).toEqual({ kcal: 451, carbs: 64, protein: 8 });
    expect(reading.missing).toContain("fat");
  });

  it("senza chiave e senza niente di leggibile torna una lettura vuota, non un errore", async () => {
    mockHasKey = false;
    mockExtract.mockResolvedValue([]);

    const reading = await scanNutritionLabel("file:///label.jpg");

    expect(reading.per100).toEqual({});
    expect(reading.missing).toHaveLength(8);
  });

  it("se il modello fallisce tiene la lettura parziale del telefono", async () => {
    mockExtract.mockResolvedValue(PARTIAL);
    mockReadNutritionLabel.mockRejectedValue(new Error("429"));

    const reading = await scanNutritionLabel("file:///label.jpg");

    expect(reading.per100).toEqual({ kcal: 451, carbs: 64, protein: 8 });
  });

  it("se il modello fallisce e il telefono non ha letto niente, l'errore arriva alla schermata", async () => {
    mockExtract.mockResolvedValue([]);
    mockReadNutritionLabel.mockRejectedValue(new Error("429"));

    await expect(scanNutritionLabel("file:///label.jpg")).rejects.toThrow(
      "429",
    );
  });
});
