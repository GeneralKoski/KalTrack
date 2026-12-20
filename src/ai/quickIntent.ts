import { addDays, isWithinRange, todayIso } from "@/src/domain/date";

/**
 * Le frasi di passi e peso che non hanno bisogno di un modello.
 *
 * Riconosce SOLO l'inequivocabile: la frase intera deve combaciare con una
 * delle forme qui sotto, altrimenti torna `null` e la frase va al modello.
 * Un riconoscimento sbagliato scrive nel diario un dato falso senza dirlo,
 * che costa più di una chiamata in più.
 *
 * Gli argomenti sono quelli che il modello passerebbe a `log_steps` e
 * `log_weight` (`src/ai/tools/registry.ts`): senza giorno la data si omette e
 * vale il giorno di riferimento; "oggi" e "ieri" si risolvono contro adesso,
 * come chiede il prompt di sistema al modello.
 */

export type QuickIntent =
  | {
      toolName: "log_steps";
      args: { days: { date?: string; steps: number }[] };
    }
  | { toolName: "log_weight"; args: { date?: string; weightKg: number } };

export const MIN_QUICK_STEPS = 100;
export const MAX_QUICK_STEPS = 100_000;
export const MIN_QUICK_WEIGHT_KG = 30;
export const MAX_QUICK_WEIGHT_KG = 300;

const DAY_OFFSETS: Record<string, number> = {
  oggi: 0,
  today: 0,
  ieri: -1,
  yesterday: -1,
  "l'altro ieri": -2,
  "l'altroieri": -2,
  "altro ieri": -2,
  avantieri: -2,
  "the day before yesterday": -2,
};

// Le alternative più lunghe prima: "l'altro ieri" non deve fermarsi a "ieri".
const DAY = Object.keys(DAY_OFFSETS)
  .sort((a, b) => b.length - a.length)
  .join("|");

const LOG_VERB = "(?:segna|registra|salva|log|record|save)";

// Niente "aggiungi"/"add": log_steps sostituisce il valore del giorno, e
// "aggiungi 2000 passi" può voler dire sommarli a quelli già scritti.
const STEPS_VERB =
  "(?:segna|registra|salva|ho fatto|ho camminato|log|record|save|i did|i walked|i've walked|walked)";
const STEPS_WORD = "(?:passi|steps)";
const STEPS_NUMBER =
  "(\\d{1,3}(?:\\.\\d{3})+|\\d{1,3}(?:,\\d{3})+|\\d{1,6}|\\d{1,3} ?(?:mila|k))";

const WEIGHT_LEAD =
  "(?:(?:il mio |il )?peso(?: corporeo)?|io peso|mi sono pesat[oa]|(?:my |the )?(?:body ?)?weight|i weigh|i weighed)";
const WEIGHT_NUMBER = "(\\d{2,3})(?:[.,](\\d{1,2}))?";
const HALF = "(?:e mezzo|and a half)";
const KG = "(?:kg|kgs|chili|chilo|chilogrammi|kili|kilo|kilos|kilograms)";

const STEPS_FORMS: RegExp[] = [
  // "8000 passi", "ho fatto 8.000 passi", "i walked 10,000 steps"
  new RegExp(`^(?:${STEPS_VERB} )?${STEPS_NUMBER} ${STEPS_WORD}$`),
  // "passi 8000", "segna i passi di ieri: 12000", "steps today 9000"
  new RegExp(
    `^(?:${LOG_VERB} )?(?:i |the |my )?${STEPS_WORD}(?: (?:di |del )?(${DAY}))?:? ${STEPS_NUMBER}$`,
  ),
];

const WEIGHT_FORM = new RegExp(
  `^(?:${LOG_VERB} )?${WEIGHT_LEAD}(?: (?:di |del )?(${DAY}))?(?: (?:è|e'|is))?:? ${WEIGHT_NUMBER}( ${HALF})?(?: ?${KG})?( ${HALF})?$`,
);

const LEADING_DAY = new RegExp(`^(${DAY}),? (.+)$`);
const TRAILING_DAY = new RegExp(`^(.+?),? (${DAY})$`);

/**
 * Minuscolo, spazi compattati, apostrofi tipografici resi dritti. Il punto
 * esclamativo e quello finale si tolgono; il punto interrogativo NO: "ho
 * fatto 8000 passi?" è una domanda e va al modello.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/, "")
    .trim();
}

function parseSteps(raw: string): number {
  const thousands = /^(\d{1,3}) ?(?:mila|k)$/.exec(raw);
  if (thousands) return Number(thousands[1]) * 1000;
  // Un passo non ha decimali: "8.000" e "8,000" sono migliaia in tutte e due
  // le lingue, e la regex accetta il separatore solo davanti a tre cifre.
  return Number(raw.replace(/[.,]/g, ""));
}

function parseWeight(
  whole: string,
  decimals: string | undefined,
  halfBefore: string | undefined,
  halfAfter: string | undefined,
): number | null {
  const halves = (halfBefore ? 1 : 0) + (halfAfter ? 1 : 0);
  if (halves > 1) return null;
  // "78,5 e mezzo" non è un numero.
  if (halves === 1 && decimals !== undefined) return null;
  const base = Number(decimals === undefined ? whole : `${whole}.${decimals}`);
  return base + (halves === 1 ? 0.5 : 0);
}

const inRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

/** Il giorno detto, se uno solo; `false` se ne sono stati detti due. */
function pickDay(days: (string | undefined)[]): string | undefined | false {
  const said = days.filter((day): day is string => day !== undefined);
  if (said.length > 1) return false;
  return said[0];
}

export function parseQuickIntent(
  text: string,
  now: Date = new Date(),
): QuickIntent | null {
  let body = normalize(text);
  if (!body) return null;

  let edgeDay: string | undefined;
  const leading = LEADING_DAY.exec(body);
  const trailing = leading ? null : TRAILING_DAY.exec(body);
  if (leading) {
    edgeDay = leading[1];
    body = leading[2];
  } else if (trailing) {
    body = trailing[1];
    edgeDay = trailing[2];
  }

  const today = todayIso(now);
  const dateOf = (
    day: string | undefined,
  ): { date?: string } | null => {
    if (day === undefined) return {};
    const date = addDays(today, DAY_OFFSETS[day]);
    return isWithinRange(date, today) ? { date } : null;
  };

  for (const form of STEPS_FORMS) {
    const match = form.exec(body);
    if (!match) continue;
    const numberRaw = match[match.length - 1];
    const innerDay = match.length === 3 ? match[1] : undefined;
    const day = pickDay([edgeDay, innerDay]);
    if (day === false) return null;
    const steps = parseSteps(numberRaw);
    if (!Number.isInteger(steps)) return null;
    if (!inRange(steps, MIN_QUICK_STEPS, MAX_QUICK_STEPS)) return null;
    const date = dateOf(day);
    if (!date) return null;
    return { toolName: "log_steps", args: { days: [{ ...date, steps }] } };
  }

  const weight = WEIGHT_FORM.exec(body);
  if (weight) {
    const [, innerDay, whole, decimals, halfBefore, halfAfter] = weight;
    const day = pickDay([edgeDay, innerDay]);
    if (day === false) return null;
    const weightKg = parseWeight(whole, decimals, halfBefore, halfAfter);
    if (weightKg === null) return null;
    if (!inRange(weightKg, MIN_QUICK_WEIGHT_KG, MAX_QUICK_WEIGHT_KG)) {
      return null;
    }
    const date = dateOf(day);
    if (!date) return null;
    return { toolName: "log_weight", args: { ...date, weightKg } };
  }

  return null;
}
