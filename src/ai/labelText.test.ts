import { isOnDeviceReadingEnough, parseLabelText } from "@/src/ai/labelText";

/*
 * Tre etichette come le restituisce l'OCR del telefono, perché chi legge veda
 * cosa il parser si aspetta.
 */

/** Biscotti, etichetta italiana a due colonne: una riga per voce (Vision). */
const BISCOTTI_IT = [
  "Dichiarazione nutrizionale",
  "Valori medi Per 100 g Per porzione (30 g)",
  "Energia 1891 kJ / 451 kcal 567 kJ / 135 kcal",
  "Grassi 17 g 5,1 g",
  "di cui acidi grassi saturi 2,1 g 0,6 g",
  "Carboidrati 64 g 19 g",
  "di cui zuccheri 23 g 6,9 g",
  "Fibre 4,5 g 1,4 g",
  "Proteine 8,0 g 2,4 g",
  "Sale 0,48 g 0,14 g",
];

/** Pasta, etichetta inglese: kJ e kcal su due righe, "<" sui valori minimi. */
const PASTA_EN = [
  "NUTRITION INFORMATION",
  "Typical values per 100g",
  "Energy 1569kJ",
  "372kcal",
  "Fat 1.5g",
  "of which saturates <0.1g",
  "Carbohydrate 77g",
  "of which sugars 3.5g",
  "Fibre 3.0g",
  "Protein 12g",
  "Salt <0.01g",
];

/**
 * Latte, come lo restituisce ML Kit: un blocco di etichette e un blocco di
 * valori, con il sodio in mg al posto del sale.
 */
const LATTE_BLOCCHI = [
  "Informazioni nutrizionali",
  "Energia\nGrassi\ndi cui saturi\nCarboidrati\ndi cui zuccheri\nProteine\nSodio",
  "per 100 ml\n190 kJ\n45 kcal\n1,6 g\n1,0 g\n4,9 g\n4,9 g\n3,3 g\n40 mg",
];

describe("parseLabelText, la tabella letta sul telefono", () => {
  it("legge la colonna per 100 g di un'etichetta italiana a due colonne", () => {
    const reading = parseLabelText(BISCOTTI_IT);

    expect(reading.per100).toEqual({
      kcal: 451,
      fat: 17,
      saturatedFat: 2.1,
      carbs: 64,
      sugars: 23,
      fiber: 4.5,
      protein: 8,
      salt: 0.48,
    });
    expect(reading.servingG).toBe(30);
    expect(reading.productName).toBeNull();
    expect(reading.missing).toEqual([]);
  });

  it("legge un'etichetta inglese con kJ e kcal su righe diverse", () => {
    const reading = parseLabelText(PASTA_EN);

    expect(reading.per100.kcal).toBe(372);
    expect(reading.per100.fat).toBe(1.5);
    expect(reading.per100.carbs).toBe(77);
    expect(reading.per100.sugars).toBe(3.5);
    expect(reading.per100.fiber).toBe(3);
    expect(reading.per100.protein).toBe(12);
    expect(reading.servingG).toBeNull();
  });

  /**
   * Le linee guida UE permettono "0 g" o "<0,5 g" per la stessa quantità
   * trascurabile: "<" vale zero, sempre.
   */
  it("legge '<0,1 g' come zero", () => {
    const reading = parseLabelText(PASTA_EN);

    expect(reading.per100.saturatedFat).toBe(0);
    expect(reading.per100.salt).toBe(0);
    expect(parseLabelText(["Grassi <0,5 g"]).per100.fat).toBe(0);
  });

  it("appaia una colonna di etichette con una colonna di valori", () => {
    const reading = parseLabelText(LATTE_BLOCCHI);

    expect(reading.per100).toEqual({
      kcal: 45,
      fat: 1.6,
      saturatedFat: 1,
      carbs: 4.9,
      sugars: 4.9,
      protein: 3.3,
      salt: 0.1,
    });
    expect(reading.missing).toEqual(["fiber"]);
  });

  /**
   * Due colonne di valori: la prima è per 100 g, ma una porzione dichiarata
   * da 30 g dice quale delle due è più grande.
   */
  it("con due colonne di valori prende quella per 100 g anche se arriva seconda", () => {
    const labels = "Energia\nGrassi\nCarboidrati\nProteine";
    const per100 = "1891 kJ / 451 kcal\n17 g\n64 g\n8,0 g";
    const perServing = "567 kJ / 135 kcal\n5,1 g\n19 g\n2,4 g";

    const inOrder = parseLabelText([
      "Per porzione (30 g)",
      labels,
      per100,
      perServing,
    ]);
    const swapped = parseLabelText([
      "Per porzione (30 g)",
      labels,
      perServing,
      per100,
    ]);

    expect(inOrder.per100).toEqual({
      kcal: 451,
      fat: 17,
      carbs: 64,
      protein: 8,
    });
    expect(swapped.per100).toEqual({
      kcal: 451,
      fat: 17,
      carbs: 64,
      protein: 8,
    });
  });

  it("tiene allineate le colonne con le etichette bilingui", () => {
    const reading = parseLabelText([
      "Grassi / Fat\nCarboidrati / Carbohydrate\nProteine / Protein",
      "17 g\n64 g\n8,0 g",
    ]);

    expect(reading.per100).toEqual({ fat: 17, carbs: 64, protein: 8 });
  });

  it("ricuce una voce andata a capo invece di leggerla come due", () => {
    const reading = parseLabelText([
      "Energia\nGrassi\ndi cui acidi grassi\nsaturi\nProteine",
      "1891 kJ / 451 kcal\n17 g\n2,1 g\n8,0 g",
      "567 kJ / 135 kcal\n5,1 g\n0,6 g\n2,4 g",
    ]);

    expect(reading.per100).toEqual({
      kcal: 451,
      fat: 17,
      saturatedFat: 2.1,
      protein: 8,
    });
  });

  /** L'uscita vera di Apple Vision su un'etichetta stretta a una colonna. */
  it("legge una colonna sola spezzata da Vision riga per riga", () => {
    const reading = parseLabelText([
      "Dichiarazione",
      "nutrizionale",
      "Valori medi",
      "Energia",
      "Grassi",
      "di cui acidi",
      "grassi",
      "saturi",
      "Carboidrati",
      "di cui",
      "zuccheri",
      "Fibre",
      "Proteine",
      "Sale",
      "Per 100 g",
      "1891 kJ / 451 kcal",
      "17 g",
      "2,1 g",
      "64 g",
      "23 g",
      "4,5 g",
      "8,0 g",
      "0,48 g",
    ]);

    expect(reading.per100).toEqual({
      kcal: 451,
      fat: 17,
      saturatedFat: 2.1,
      carbs: 64,
      sugars: 23,
      fiber: 4.5,
      protein: 8,
      salt: 0.48,
    });
  });

  /**
   * L'uscita vera di Apple Vision sull'etichetta a due colonne: i valori
   * arrivano in un ordine che senza le coordinate non si può appaiare. Meglio
   * niente, e la foto va al modello, che una colonna sfasata.
   */
  it("non appaia due colonne che Vision restituisce mescolate", () => {
    const reading = parseLabelText([
      "Dichiarazione nutrizionale",
      "Valori medi",
      "Energia",
      "Grassi",
      "di cui acidi grassi",
      "saturi",
      "Carboidrati",
      "di cui zuccheri",
      "Fibre",
      "Proteine",
      "Sale",
      "Per 100 g Per porzione (30 g)",
      "1891 kJ / 451 kcal 567 kJ / 135 kcal",
      "17 g",
      "5,1 g",
      "2,1 g",
      "64 g",
      "23 g",
      "4,5 g",
      "8,0 g",
      "0,48 g",
      "0,6 g",
      "19 g",
      "6,9 g",
      "1,4 g",
      "2,4 g",
      "0,14 g",
    ]);

    expect(reading.per100).toEqual({});
    expect(reading.servingG).toBe(30);
  });

  it("non appaia le colonne quando i conti non tornano", () => {
    const reading = parseLabelText([
      "Energia\nGrassi\nCarboidrati\nProteine",
      "451 kcal\n17 g\n64 g",
    ]);

    expect(reading.per100).toEqual({});
  });

  it("prende l'etichetta su una riga e il valore sulla riga dopo", () => {
    const reading = parseLabelText([
      "Grassi",
      "17 g",
      "5,1 g",
      "Proteine",
      "8,0 g",
    ]);

    expect(reading.per100).toEqual({ fat: 17, protein: 8 });
  });

  describe("energia", () => {
    it.each([
      ["Energia 1891 kJ / 451 kcal", 451],
      ["Energia kJ/kcal 1891/451 567/135", 451],
      ["Energia kJ 1891 kcal 451", 451],
      ["Energia (kcal) 451", 451],
      ["Valore energetico 451 kcal", 451],
    ])("da %p legge %p kcal", (line, kcal) => {
      expect(parseLabelText([line]).per100.kcal).toBe(kcal);
    });

    it("con i soli kJ lascia le kcal mancanti invece di convertirle", () => {
      const reading = parseLabelText(["Energia 1891 kJ"]);

      expect(reading.per100.kcal).toBeUndefined();
      expect(reading.missing).toContain("kcal");
    });
  });

  describe("sodio e sale", () => {
    it("converte il sodio in grammi in sale", () => {
      expect(parseLabelText(["Sodio 0,28 g"]).per100.salt).toBe(0.7);
    });

    it("converte il sodio in milligrammi in sale", () => {
      expect(parseLabelText(["Sodium 280 mg"]).per100.salt).toBe(0.7);
    });

    it("tiene il sale stampato anche quando c'è il sodio", () => {
      expect(parseLabelText(["Sodio 0,28 g", "Sale 0,75 g"]).per100.salt).toBe(
        0.75,
      );
    });

    it("non legge il sodio senza unità: può essere in mg o in g", () => {
      expect(parseLabelText(["Sodio 0,28"]).per100.salt).toBeUndefined();
    });
  });

  it("regge il rumore dell'OCR: O per 0, righe fuse, caratteri spuri", () => {
    const reading = parseLabelText([
      "Energia 2O7O kJ/ 494 kcal",
      "Grassi : 24,O g",
      "di cui acidi grassi saturi| 3,1 g",
      "Carboidrati 6O g Proteine 6,4 g",
      "di cui zuccheri 34 g",
      "Sale O,3 g",
    ]);

    expect(reading.per100).toEqual({
      kcal: 494,
      fat: 24,
      saturatedFat: 3.1,
      carbs: 60,
      protein: 6.4,
      sugars: 34,
      salt: 0.3,
    });
  });

  it("non attribuisce ai grassi i monoinsaturi", () => {
    const reading = parseLabelText([
      "Grassi 12 g",
      "di cui acidi grassi monoinsaturi 8,0 g",
    ]);

    expect(reading.per100.fat).toBe(12);
    expect(reading.per100.saturatedFat).toBeUndefined();
    expect(
      parseLabelText(["di cui acidi grassi monoinsaturi 8,0 g"]).per100.fat,
    ).toBeUndefined();
  });

  it("conta la riga dei monoinsaturi quando appaia le colonne", () => {
    const reading = parseLabelText([
      "Grassi\ndi cui monoinsaturi\nProteine",
      "12 g\n8,0 g\n6,0 g",
    ]);

    expect(reading.per100).toEqual({ fat: 12, protein: 6 });
  });

  it("non inventa niente da un testo che non è una tabella", () => {
    const reading = parseLabelText([
      "Ingredienti: farina di frumento, zucchero, olio di palma, sale.",
      "Lotto L2304 12/2027",
      "Può contenere tracce di latte e frutta a guscio.",
      "℮ 75 g",
      "Ingredienti: farina, zucchero, sale",
      "Peso netto",
      "75 g",
    ]);

    expect(reading.per100).toEqual({});
    expect(reading.missing).toHaveLength(8);
    expect(reading.servingG).toBeNull();
  });

  it("ignora le percentuali di assunzione di riferimento", () => {
    expect(parseLabelText(["Proteine 8% 6,4 g"]).per100.protein).toBe(6.4);
  });

  it("passa da sanitizeReading: le kcal incoerenti coi macro si scartano", () => {
    const reading = parseLabelText([
      "Energia 600 kcal",
      "Grassi 17 g",
      "Carboidrati 64 g",
      "Proteine 8 g",
    ]);

    expect(reading.per100.kcal).toBeUndefined();
    expect(reading.per100.fat).toBe(17);
  });

  it("torna tutto mancante su un testo vuoto", () => {
    expect(parseLabelText([]).missing).toHaveLength(8);
  });
});

describe("isOnDeviceReadingEnough, quando non serve il modello", () => {
  it("basta una lettura con kcal, proteine, carboidrati e grassi", () => {
    expect(isOnDeviceReadingEnough(parseLabelText(BISCOTTI_IT))).toBe(true);
  });

  it("basta anche senza fibre, zuccheri, saturi e sale", () => {
    expect(
      isOnDeviceReadingEnough(
        parseLabelText([
          "Energia 451 kcal",
          "Grassi 17 g",
          "Carboidrati 64 g",
          "Proteine 8 g",
        ]),
      ),
    ).toBe(true);
  });

  it.each(["Energia", "Grassi", "Carboidrati", "Proteine"])(
    "non basta senza %p",
    (dropped) => {
      const lines = BISCOTTI_IT.filter((line) => !line.startsWith(dropped));
      expect(isOnDeviceReadingEnough(parseLabelText(lines))).toBe(false);
    },
  );

  it("non basta quando le kcal non reggono il confronto coi macro", () => {
    const reading = parseLabelText([
      "Energia 600 kcal",
      "Grassi 17 g",
      "Carboidrati 64 g",
      "Proteine 8 g",
    ]);

    expect(isOnDeviceReadingEnough(reading)).toBe(false);
  });
});
