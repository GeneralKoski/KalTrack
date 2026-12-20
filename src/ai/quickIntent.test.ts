import { parseQuickIntent } from "@/src/ai/quickIntent";

const now = new Date(2026, 7, 28, 20, 41);
const parse = (text: string) => parseQuickIntent(text, now);

const steps = (value: number, date?: string) => ({
  toolName: "log_steps",
  args: { days: [date ? { date, steps: value } : { steps: value }] },
});

const weight = (value: number, date?: string) => ({
  toolName: "log_weight",
  args: date ? { date, weightKg: value } : { weightKg: value },
});

describe("parseQuickIntent: passi", () => {
  it.each([
    ["8000 passi", 8000],
    ["8.000 passi", 8000],
    ["8,000 passi", 8000],
    ["12.500 passi", 12500],
    ["8000 Passi.", 8000],
    ["  8000   passi  ", 8000],
    ["ho fatto 8000 passi", 8000],
    ["Ho camminato 9500 passi!", 9500],
    ["segna 8000 passi", 8000],
    ["registra 8000 passi", 8000],
    ["12mila passi", 12000],
    ["12 mila passi", 12000],
    ["passi 8000", 8000],
    ["passi: 8000", 8000],
    ["segna i passi 8000", 8000],
    ["10000 steps", 10000],
    ["10,000 steps", 10000],
    ["10k steps", 10000],
    ["I walked 10000 steps", 10000],
    ["log 7500 steps", 7500],
    ["steps 9000", 9000],
    ["my steps: 9000", 9000],
  ])("%s", (text, value) => {
    expect(parse(text)).toEqual(steps(value));
  });

  it("risolve il giorno contro adesso, all'inizio o in fondo alla frase", () => {
    expect(parse("ieri 12000 passi")).toEqual(steps(12000, "2026-08-27"));
    expect(parse("ieri, 12000 passi")).toEqual(steps(12000, "2026-08-27"));
    expect(parse("12000 passi ieri")).toEqual(steps(12000, "2026-08-27"));
    expect(parse("ieri ho fatto 12.000 passi")).toEqual(
      steps(12000, "2026-08-27"),
    );
    expect(parse("oggi 8000 passi")).toEqual(steps(8000, "2026-08-28"));
    expect(parse("l'altro ieri 6000 passi")).toEqual(
      steps(6000, "2026-08-26"),
    );
    expect(parse("6000 passi l’altro ieri")).toEqual(
      steps(6000, "2026-08-26"),
    );
    expect(parse("passi di ieri 12000")).toEqual(steps(12000, "2026-08-27"));
    expect(parse("yesterday 10000 steps")).toEqual(
      steps(10000, "2026-08-27"),
    );
    expect(parse("steps today 9000")).toEqual(steps(9000, "2026-08-28"));
  });

  it("senza giorno omette la data: decide il giorno di riferimento", () => {
    expect(parse("8000 passi")?.args).toEqual({ days: [{ steps: 8000 }] });
  });

  it("scarta i passi fuori scala", () => {
    expect(parse("50 passi")).toBeNull();
    expect(parse("0 passi")).toBeNull();
    expect(parse("150000 passi")).toBeNull();
    expect(parse("1.000.000 passi")).toBeNull();
    expect(parse("100 passi")).toEqual(steps(100));
    expect(parse("100000 passi")).toEqual(steps(100000));
  });

  it("non arretra prima del primo giorno dell'app", () => {
    expect(parseQuickIntent("ieri 8000 passi", new Date(2026, 0, 1))).toBeNull();
  });
});

describe("parseQuickIntent: peso", () => {
  it.each([
    ["peso 78", 78],
    ["peso 78 e mezzo", 78.5],
    ["peso 78,5", 78.5],
    ["peso 78.5", 78.5],
    ["peso 78,25", 78.25],
    ["peso 78 kg", 78],
    ["peso 78kg", 78],
    ["peso 78,5 chili", 78.5],
    ["peso 78 chili e mezzo", 78.5],
    ["peso 78 e mezzo kg", 78.5],
    ["Peso: 78,5 kg.", 78.5],
    ["il peso è 78,5", 78.5],
    ["il mio peso è 80", 80],
    ["io peso 80", 80],
    ["mi sono pesato 79,4", 79.4],
    ["mi sono pesata 61", 61],
    ["segna il peso 78", 78],
    ["registra peso 78,5", 78.5],
    ["weight 78.5", 78.5],
    ["weight 78 and a half", 78.5],
    ["my weight is 78.5 kg", 78.5],
    ["weight: 78.5 kg", 78.5],
    ["I weigh 82", 82],
    ["log weight 78.5", 78.5],
    ["body weight 78", 78],
  ])("%s", (text, value) => {
    expect(parse(text)).toEqual(weight(value));
  });

  it("risolve il giorno come per i passi", () => {
    expect(parse("ieri peso 79")).toEqual(weight(79, "2026-08-27"));
    expect(parse("peso 79 ieri")).toEqual(weight(79, "2026-08-27"));
    expect(parse("peso di ieri 79,5")).toEqual(weight(79.5, "2026-08-27"));
    expect(parse("oggi peso 78 e mezzo")).toEqual(weight(78.5, "2026-08-28"));
    expect(parse("weight yesterday 80.2")).toEqual(weight(80.2, "2026-08-27"));
  });

  it("scarta i pesi fuori scala", () => {
    expect(parse("peso 25")).toBeNull();
    expect(parse("peso 301")).toBeNull();
    expect(parse("peso 30")).toEqual(weight(30));
    expect(parse("peso 300")).toEqual(weight(300));
  });
});

describe("parseQuickIntent: tutto il resto va al modello", () => {
  it.each([
    // Due cose nella stessa frase.
    "ho fatto 8000 passi e mangiato una mela",
    "8000 passi e peso 78",
    "peso 78 e 8000 passi",
    "lunedì 8000, martedì 12000",
    "ieri 8000 passi e oggi 9000",
    "ieri 8000 passi oggi",
    "passi di ieri 8000 oggi",
    // Cibo, non peso corporeo.
    "peso la pasta 80 grammi",
    "peso 80 grammi",
    "peso 80 g",
    "peso 80 grammi di pasta",
    "80 kg",
    "78,5 chili",
    "due etti e mezzo di pasta",
    // Domande.
    "quanti passi ho fatto",
    "quanti passi ho fatto ieri?",
    "ho fatto 8000 passi?",
    "quanto peso?",
    "how many steps did I do",
    "what's my weight",
    // Numeri senza unità o unità sbagliate.
    "8000",
    "ieri 8000",
    "78,5",
    "weight 170 lbs",
    "peso 78 libbre",
    // Somme e correzioni: log_steps sostituisce, non somma.
    "aggiungi 2000 passi",
    "add 2000 steps",
    "ho fatto altri 2000 passi",
    // Obiettivi, non misure.
    "peso obiettivo 75",
    "obiettivo 10000 passi",
    "target weight 75",
    "imposta l'obiettivo a 10000 passi",
    // Numeri che non si leggono in un modo solo.
    "8,5 passi",
    "8.5 steps",
    "peso 78.500",
    "peso 78,5 e mezzo",
    "peso 78 e mezzo e mezzo",
    "12 000 passi",
    "circa 8000 passi",
    "non ho fatto 8000 passi",
    // Giorni della settimana e date: decide il modello.
    "lunedì 8000 passi",
    "il 3 settembre 8000 passi",
    "domani 8000 passi",
    // Parole a metà.
    "passi8000",
    "pesone 78",
    "",
    "   ",
  ])("%s", (text) => {
    expect(parse(text)).toBeNull();
  });
});
