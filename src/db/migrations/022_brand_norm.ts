import type { Migration } from "@/src/db/migrations/types";

/**
 * Il marchio normalizzato, come `name_norm` (migrazione 003): senza, cercare
 * "nestle" non trovava "Nestlé".
 *
 * La migrazione aggiunge solo colonna e indice. Il riempimento non sta qui
 * perché SQL non sa chiamare `normalizeText`: lo fa `applyBrandNorms`
 * (`src/db/seed/index.ts`) a ogni avvio e dopo un ripristino, che è anche
 * l'unico modo di coprire un backup preso prima di questa migrazione.
 */
export const migration022: Migration = {
  version: 22,
  name: "brand_norm",
  up: `
ALTER TABLE foods ADD COLUMN brand_norm TEXT;
CREATE INDEX idx_foods_brand_norm ON foods (brand_norm);
`,
};
