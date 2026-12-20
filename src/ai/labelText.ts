import {
  NUTRIENT_KEYS,
  sanitizeReading,
  type LabelReading,
} from "@/src/ai/readNutritionLabel";
import type { Nutrients } from "@/src/domain/nutrition";

/**
 * Lettura della tabella nutrizionale dal testo riconosciuto sul telefono
 * (ML Kit su Android, Vision su iOS). Nessuna rete e nessuna quota.
 *
 * Valgono le stesse regole di readNutritionLabel.ts: si trascrive e basta, un
 * campo non letto resta assente e non diventa zero, e alla fine passa tutto da
 * `sanitizeReading`. Nel dubbio un campo manca: il modello sa leggere quel che
 * qui non si capisce, un numero sbagliato invece nessuno lo vede.
 *
 * Le regole:
 *  - si prende il PRIMO numero dopo l'etichetta, cioè la colonna per 100 g/ml:
 *    la colonna per porzione e la % di assunzione di riferimento vengono dopo;
 *  - l'energia si legge in kcal, mai in kJ; con i soli kJ il campo manca;
 *  - "<0,5 g" vale 0: le linee guida UE permettono di stampare indifferentemente
 *    "0 g" o "<0,5 g" per la stessa quantità trascurabile;
 *  - il sodio diventa sale (× 2,5) solo se il sale non è stampato, e senza
 *    unità non si legge: 280 può essere mg o g;
 *  - un'etichetta su una riga e il valore sulla riga dopo (Vision spezza così
 *    le celle), e una colonna di etichette seguita da una colonna di valori
 *    (ML Kit restituisce così i blocchi) si appaiano solo se i conti tornano.
 */

type Field = keyof Nutrients | "sodium";

/**
 * L'ordine conta: le voci specifiche prima delle generiche, così "acidi grassi
 * saturi" non viene presa per "grassi". Le voci con `field: null` si
 * riconoscono per non attribuirle a nessuno (monoinsaturi, polioli, amido).
 */
const LABELS: { field: Field | null; re: RegExp }[] = [
  {
    field: null,
    re: /\b(?:acidi )?(?:grassi )?(?:mono|poli) ?insaturi\b|\b(?:mono|poly) ?unsaturate[sd]?(?: fat)?\b|\b(?:acidi )?(?:grassi )?trans\b|\bpolioli\b|\bpolyols\b|\bamido\b|\bstarch\b/g,
  },
  {
    field: "saturatedFat",
    re: /\b(?:acidi )?(?:grassi )?saturi\b|\bsaturate[sd]?(?: fat)?\b/g,
  },
  { field: "sugars", re: /\bzuccheri\b|\bsugars?\b/g },
  { field: "fiber", re: /\bfibr[ae]\b|\bfiber\b/g },
  { field: "sodium", re: /\bsodio\b|\bsodium\b/g },
  { field: "fat", re: /\bgrassi\b|\bfat\b|\blipidi\b/g },
  { field: "carbs", re: /\bcarboidrati\b|\bcarbohydrates?\b/g },
  { field: "protein", re: /\bproteine\b|\bproteins?\b/g },
  { field: "salt", re: /\bsale\b|\bsalt\b/g },
  { field: "kcal", re: /\bvalore energetico\b|\benergia\b|\benergy\b/g },
];

/** I quattro campi che bastano per non chiedere al modello. */
const REQUIRED: (keyof Nutrients)[] = ["kcal", "protein", "carbs", "fat"];

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const PERCENT = /\d+(?:[.,]\d+)?\s*%/g;
const GRAMS = new RegExp(
  String.raw`(?:^|[^a-z\d.,<])(<\s*)?(${NUMBER})(?!\d|[.,]\d)\s*(mg|µg|μg|mcg|g)?(?![a-z])`,
);
const KCAL_AFTER_NUMBER = new RegExp(String.raw`(${NUMBER})\s*kcal`);
const KCAL_BEFORE_NUMBER = new RegExp(
  String.raw`kcal\)?\s*:?\s*(<\s*)?(${NUMBER})`,
);
const NUMBER_PAIR = new RegExp(String.raw`(${NUMBER})\s*/\s*(${NUMBER})`);
const SERVING_VALUE = new RegExp(String.raw`(${NUMBER})\s*(?:g|ml)\b`);
const SERVING_WORD = /porzione|serving|portion/;
const HEADER =
  /\b(?:per|for|pro|porzion[ei]|serving|portion|valori|values|nutrizional[ei]|nutrition|dichiarazione|informazioni|typical|average|medi)\b/;
/** Una riga fatta solo di numeri, unità e separatori: una cella di valori. */
const VALUE_LINE = /^(?:[\s<>~|/:;()\-*.,=]|\d|kj|kcal|mg|µg|μg|mcg|ml|g|%)+$/;
const FILLER =
  /\b(?:di|cui|of|which|kj|kcal|mg|ml|g|per|valori|medi|typical|values|alimentari|alimentare|dietary|totali|total)\b/g;

const toNumber = (text: string): number => Number(text.replace(",", "."));

const round2 = (value: number): number => Math.round(value * 100) / 100;

const normalize = (line: string): string =>
  line
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** "O" letta al posto di "0" dentro un numero: "1O,5", "O,5", "5,O". */
const fixZeros = (text: string): string =>
  text.replace(/[\do][\do.,]*/g, (token) =>
    /\d/.test(token) ? token.replace(/o/g, "0") : token,
  );

/** Ha un numero che non sia una percentuale. */
const hasValue = (text: string): boolean =>
  /\d/.test(fixZeros(text).replace(PERCENT, " "));

const parseGrams = (text: string, field: Field): number | undefined => {
  const match = GRAMS.exec(fixZeros(text).replace(PERCENT, " "));
  if (match === null) return undefined;
  const unit = match[3];
  if (unit === "µg" || unit === "μg" || unit === "mcg") return undefined;
  if (field === "sodium" && unit === undefined) return undefined;
  if (match[1] !== undefined) return 0;
  const value = toNumber(match[2]);
  return unit === "mg" ? value / 1000 : value;
};

const parseEnergy = (text: string): number | undefined => {
  const t = fixZeros(text);
  const lessThan = (index: number) => t.slice(0, index).trimEnd().endsWith("<");

  // "kJ/kcal 560/133": l'ordine delle unità dice quale dei due numeri prendere.
  const pair = NUMBER_PAIR.exec(t);
  if (pair !== null && /kj\s*\/\s*kcal/.test(t)) return toNumber(pair[2]);
  if (pair !== null && /kcal\s*\/\s*kj/.test(t)) return toNumber(pair[1]);

  const before = KCAL_BEFORE_NUMBER.exec(t);
  const after = KCAL_AFTER_NUMBER.exec(t);
  // "kJ 560 kcal 133": l'unità precede il numero.
  const firstDigit = t.search(/\d/);
  const unitFirst = t.includes("kj") && t.indexOf("kj") < firstDigit;
  if (unitFirst && before !== null) {
    return before[1] !== undefined ? 0 : toNumber(before[2]);
  }
  if (after !== null) {
    return lessThan(after.index) ? 0 : toNumber(after[1]);
  }
  if (before !== null && !t.includes("kj")) {
    return before[1] !== undefined ? 0 : toNumber(before[2]);
  }
  return undefined;
};

const readServing = (line: string): number | undefined => {
  const word = SERVING_WORD.exec(line);
  if (word === null) return undefined;
  const value = SERVING_VALUE.exec(line.slice(word.index, word.index + 40));
  if (value === null) return undefined;
  const grams = toNumber(value[1]);
  return grams > 0 && grams <= 1000 ? grams : undefined;
};

interface Span {
  field: Field | null;
  start: number;
  end: number;
}

interface Entry {
  field: Field | null;
  /** Il testo fra questa etichetta e la successiva. */
  text: string;
}

const findSpans = (line: string): Span[] => {
  const spans: Span[] = [];
  for (const { field, re } of LABELS) {
    for (const match of line.matchAll(re)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (spans.some((span) => start < span.end && end > span.start)) continue;
      spans.push({ field, start, end });
    }
  }
  return spans.sort((a, b) => a.start - b.start);
};

const toEntries = (line: string, spans: Span[]): Entry[] => {
  const entries = spans.map((span, i) => ({
    field: span.field,
    text: line.slice(span.end, spans[i + 1]?.start ?? line.length),
  }));
  // "Grassi / Fat 5,0 g": due nomi della stessa voce, vale l'ultimo.
  return entries.filter(
    (entry, i) => hasValue(entry.text) || entries[i + 1]?.field !== entry.field,
  );
};

/**
 * Una riga di tabella ha poco altro oltre all'etichetta. Una frase che nomina
 * "sale" (gli ingredienti) non deve aspettare un valore dalla riga dopo.
 */
const isTableLike = (line: string, spans: Span[]): boolean => {
  let rest = "";
  let cursor = 0;
  for (const span of spans) {
    rest += `${line.slice(cursor, span.start)} `;
    cursor = span.end;
  }
  rest += line.slice(cursor);
  const words = rest
    .replace(/[^a-z ]/g, " ")
    .replace(FILLER, " ")
    .split(" ")
    .filter((word) => word.length > 1);
  return words.length <= 2;
};

/** "560 kJ" e "133 kcal" su due righe sono la stessa cella. */
const mergeEnergyRows = (rows: string[]): string[] => {
  const merged: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const next = rows[i + 1];
    const kjOnly = (text: string) =>
      text.includes("kj") && !text.includes("kcal");
    const kcalOnly = (text: string) =>
      text.includes("kcal") && !text.includes("kj");
    if (next !== undefined && kjOnly(row) && kcalOnly(next)) {
      merged.push(`${row} ${next}`);
      i++;
    } else {
      merged.push(row);
    }
  }
  return merged;
};

const firstNumber = (row: string): number => {
  const match = new RegExp(NUMBER).exec(fixZeros(row));
  return match === null ? 0 : toNumber(match[0]);
};

/**
 * Due colonne di valori sotto una colonna di etichette: per 100 g è la prima,
 * a meno che la porzione dichiarata dica il contrario. Una porzione sotto i
 * 100 g ha valori più piccoli di quelli per 100 g, una sopra più grandi.
 */
const pickColumn = (
  rows: string[],
  size: number,
  servingG: number | undefined,
): string[] => {
  const first = rows.slice(0, size);
  if (rows.length !== size * 2 || servingG === undefined || servingG === 100) {
    return first;
  }
  const second = rows.slice(size);
  const sum = (column: string[]) =>
    column.reduce((total, row) => total + firstNumber(row), 0);
  const firstIsLarger = sum(first) >= sum(second);
  return firstIsLarger === servingG < 100 ? first : second;
};

/**
 * Dal testo riconosciuto alla stessa forma che restituisce il modello. Accetta
 * sia i blocchi di ML Kit (più righe per elemento) sia le righe di Vision.
 */
export const parseLabelText = (blocks: string[]): LabelReading => {
  const values: Partial<Record<Field, number>> = {};
  let servingG: number | undefined;
  let pending: Entry[] = [];
  let queue: string[] = [];

  const set = (field: Field | null, text: string) => {
    if (field === null || values[field] !== undefined) return;
    const value =
      field === "kcal" ? parseEnergy(text) : parseGrams(text, field);
    if (value !== undefined && Number.isFinite(value)) values[field] = value;
  };

  const flush = () => {
    const rows = mergeEnergyRows(queue);
    const size = pending.length;
    if (size > 0 && rows.length > 0 && rows.length % size === 0) {
      const column = size === 1 ? rows : pickColumn(rows, size, servingG);
      pending.forEach((entry, i) =>
        set(entry.field, `${entry.text} ${column[i]}`),
      );
    }
    pending = [];
    queue = [];
  };

  // "di cui acidi grassi" a capo "saturi" è una voce sola: da sola la prima
  // metà sembrerebbe la riga dei grassi. Vision la spezza anche in tre.
  const lines: string[] = [];
  for (const raw of blocks.flatMap((block) => block.split("\n"))) {
    const line = normalize(raw);
    if (line === "") continue;
    const last = lines.length - 1;
    if (
      last >= 0 &&
      /\b(?:acidi(?: grassi)?|di cui|of which)$/.test(lines[last])
    ) {
      lines[last] = `${lines[last]} ${line}`;
    } else {
      lines.push(line);
    }
  }

  for (const line of lines) {
    servingG ??= readServing(line);

    const spans = findSpans(line);
    if (spans.length === 0) {
      const fixed = fixZeros(line);
      if (HEADER.test(line) || !hasValue(fixed)) continue;
      if (VALUE_LINE.test(fixed)) {
        if (pending.length > 0) queue.push(line);
      } else {
        flush();
      }
      continue;
    }

    const entries = toEntries(line, spans);
    const tableLike = isTableLike(line, spans);
    const [only] = entries;
    // Anche una voce senza campo (monoinsaturi) occupa una riga della
    // colonna: saltarla sfaserebbe tutte le voci sotto.
    const labelOnly = tableLike && entries.length === 1 && !hasValue(only.text);
    if (labelOnly && queue.length === 0) {
      pending.push(only);
      continue;
    }

    flush();
    for (const entry of entries) {
      if (hasValue(entry.text)) set(entry.field, entry.text);
    }
    const last = entries[entries.length - 1];
    if (tableLike && last.field !== null && values[last.field] === undefined) {
      pending = [last];
    }
  }
  flush();

  if (values.salt === undefined && values.sodium !== undefined) {
    values.salt = round2(values.sodium * 2.5);
  }

  const per100: Partial<Nutrients> = {};
  for (const key of NUTRIENT_KEYS) {
    const value = values[key];
    if (value !== undefined) per100[key] = value;
  }
  const clean = sanitizeReading(per100);

  return {
    per100: clean,
    productName: null,
    servingG: servingG ?? null,
    missing: NUTRIENT_KEYS.filter((key) => clean[key] === undefined),
  };
};

/**
 * Basta la lettura del telefono, senza chiedere al modello?
 *
 * Sì quando ci sono kcal, proteine, carboidrati e grassi DOPO `sanitizeReading`.
 * Sono i quattro che muovono il diario, e sono anche i soli che insieme si
 * verificano a vicenda: con tutti e quattro presenti `sanitizeReading`
 * confronta le kcal coi macro e scarta quelle incoerenti, quindi una cifra
 * letta male in uno dei quattro fa quasi sempre mancare le kcal e la foto va
 * al modello. Zuccheri, saturi, fibre e sale mancanti non bastano a spendere
 * una richiesta: la schermata li nomina e l'utente li ha davanti.
 */
export const isOnDeviceReadingEnough = (reading: LabelReading): boolean =>
  REQUIRED.every((key) => reading.per100[key] !== undefined);
