import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTestDb } from "@/src/db/__testing__/betterSqliteAdapter";
import { __setDbForTesting } from "@/src/db/index";
import { runMigrations } from "@/src/db/migrations";
import { toggleExerciseBan } from "@/src/db/queries/exercises";
import {
  createFood,
  deleteFood,
  getFood,
  searchFoods,
  updateFood,
} from "@/src/db/queries/foods";
import { listAllTaxonomy, replaceTaxonomy } from "@/src/db/queries/taxonomies";
import {
  applyBrandNorms,
  applyExerciseSeeds,
  applySeeds,
  applyTaxonomySeeds,
} from "@/src/db/seed";
import { toCatalogExercises, toCatalogFoods } from "@/src/db/seed/catalogExport";
import { SEED_EXERCISES } from "@/src/db/seed/exercises";
import { SEED_FOODS } from "@/src/db/seed/foods";
import {
  SEED_EQUIPMENT_TYPES,
  SEED_MUSCLE_GROUPS,
} from "@/src/db/seed/taxonomies";
import { EMPTY_NUTRIENTS } from "@/src/domain/nutrition";
import type { LocalDatabase } from "@/src/db/sqliteAdapter";
import { EQUIPMENT, MUSCLE_GROUPS } from "@/src/types/gym";

let db: LocalDatabase;

beforeEach(async () => {
  db = createTestDb();
  await runMigrations(db);
  __setDbForTesting(db);
});

afterEach(() => __setDbForTesting(null));

const countFoods = async (): Promise<number> => {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM foods",
  );
  return row?.n ?? 0;
};

describe("applySeeds", () => {
  it("inserisce tutti gli alimenti di seed", async () => {
    await applySeeds(db);
    expect(await countFoods()).toBe(SEED_FOODS.length);
  });

  it("è idempotente", async () => {
    await applySeeds(db);
    await applySeeds(db);
    expect(await countFoods()).toBe(SEED_FOODS.length);
  });

  it("marca gli alimenti come source 'seed'", async () => {
    await applySeeds(db);
    const row = await db.getFirstAsync<{ source: string }>(
      "SELECT source FROM foods WHERE id = ?",
      [SEED_FOODS[0].id],
    );
    expect(row?.source).toBe("seed");
  });

  it("popola il nome normalizzato, così la ricerca funziona subito", async () => {
    await applySeeds(db);
    const results = await searchFoods("");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.name_norm.length > 0)).toBe(true);
  });

  it("non resuscita un alimento di seed cancellato dall'utente", async () => {
    await applySeeds(db);
    await deleteFood(SEED_FOODS[0].id);
    await applySeeds(db);

    const row = await db.getFirstAsync<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM foods WHERE id = ?",
      [SEED_FOODS[0].id],
    );
    expect(row?.deleted_at).not.toBeNull();
  });

  it("non sovrascrive un valore corretto dall'utente", async () => {
    await applySeeds(db);
    await updateFood(SEED_FOODS[0].id, {
      name: SEED_FOODS[0].name,
      nutrients: { ...EMPTY_NUTRIENTS, kcal: 1 },
    });
    await applySeeds(db);

    const row = await db.getFirstAsync<{ kcal: number }>(
      "SELECT kcal FROM foods WHERE id = ?",
      [SEED_FOODS[0].id],
    );
    expect(row?.kcal).toBe(1);
  });

  it("inserisce solo quelli mancanti", async () => {
    await applySeeds(db);
    await db.runAsync("DELETE FROM foods WHERE id = ?", [SEED_FOODS[0].id]);
    await applySeeds(db);
    expect(await countFoods()).toBe(SEED_FOODS.length);
  });
});

describe("dati del seed", () => {
  it("copre almeno 150 alimenti", () => {
    expect(SEED_FOODS.length).toBeGreaterThanOrEqual(150);
  });

  it("gli id sono unici", () => {
    expect(new Set(SEED_FOODS.map((f) => f.id)).size).toBe(SEED_FOODS.length);
  });

  it("gli id sono slug ASCII con prefisso seed-", () => {
    for (const food of SEED_FOODS) {
      expect(food.id).toMatch(/^seed-[a-z0-9-]+$/);
    }
  });

  it("i nomi non sono vuoti", () => {
    for (const food of SEED_FOODS) {
      expect(food.name.trim().length).toBeGreaterThan(0);
    }
  });

  it("nessun valore nutrizionale è negativo", () => {
    for (const food of SEED_FOODS) {
      for (const [key, value] of Object.entries(food.nutrients)) {
        expect(`${food.id}.${key}=${value}`).toBe(
          `${food.id}.${key}=${Math.abs(value)}`,
        );
      }
    }
  });

  it("gli zuccheri non superano i carboidrati", () => {
    for (const food of SEED_FOODS) {
      expect(`${food.id}: ${food.nutrients.sugars} <= ${food.nutrients.carbs}`).toBe(
        `${food.id}: ${Math.min(food.nutrients.sugars, food.nutrients.carbs)} <= ${food.nutrients.carbs}`,
      );
    }
  });

  it("i grassi saturi non superano i grassi totali", () => {
    for (const food of SEED_FOODS) {
      expect(`${food.id}: ${food.nutrients.saturatedFat} <= ${food.nutrients.fat}`).toBe(
        `${food.id}: ${Math.min(food.nutrients.saturatedFat, food.nutrients.fat)} <= ${food.nutrients.fat}`,
      );
    }
  });

  it("le calorie sono coerenti con i macro", () => {
    // Tolleranza ampia: fibra, polioli e arrotondamenti delle tabelle CREA.
    // Serve a intercettare i refusi nei valori inseriti a mano, non a imporre
    // la formula 4/4/9 al grammo.
    for (const food of SEED_FOODS) {
      const { kcal, protein, carbs, fat } = food.nutrients;
      const fromMacros = protein * 4 + carbs * 4 + fat * 9;
      const tolerance = kcal * 0.25 + 25;
      expect(`${food.id}: scarto ${Math.abs(fromMacros - kcal).toFixed(1)}`).toBe(
        `${food.id}: scarto ${Math.min(Math.abs(fromMacros - kcal), tolerance - 0.01).toFixed(1)}`,
      );
    }
  });

  it("l'etichetta della porzione c'è solo se c'è la porzione", () => {
    for (const food of SEED_FOODS) {
      if (food.servingLabel) {
        expect(`${food.id} ha defaultServingG`).toBe(
          `${food.id} ha ${food.defaultServingG ? "defaultServingG" : "NIENTE"}`,
        );
      }
    }
  });
});

describe("applyExerciseSeeds", () => {
  const countExercises = async (): Promise<number> => {
    const row = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM exercises",
    );
    return row?.n ?? 0;
  };

  it("inserisce tutti gli esercizi di seed", async () => {
    await applyExerciseSeeds(db);
    expect(await countExercises()).toBe(SEED_EXERCISES.length);
  });

  it("è idempotente", async () => {
    await applyExerciseSeeds(db);
    await applyExerciseSeeds(db);
    expect(await countExercises()).toBe(SEED_EXERCISES.length);
  });

  it("non resuscita un esercizio vietato dall'utente", async () => {
    await applyExerciseSeeds(db);
    await toggleExerciseBan(SEED_EXERCISES[0].id);
    await applyExerciseSeeds(db);

    const row = await db.getFirstAsync<{ is_banned: number }>(
      "SELECT is_banned FROM exercises WHERE id = ?",
      [SEED_EXERCISES[0].id],
    );
    expect(row?.is_banned).toBe(1);
  });

  it("li marca come non custom, così si distinguono dai tuoi", async () => {
    await applyExerciseSeeds(db);
    const row = await db.getFirstAsync<{ is_custom: number }>(
      "SELECT is_custom FROM exercises WHERE id = ?",
      [SEED_EXERCISES[0].id],
    );
    expect(row?.is_custom).toBe(0);
  });
});

describe("applyTaxonomySeeds", () => {
  const countRows = async (table: string): Promise<number> => {
    const row = await db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${table}`,
    );
    return row?.n ?? 0;
  };

  /**
   * Il caso normale: la migrazione 020 ha gia' seminato le due tabelle, quindi
   * qui non c'e' niente da inserire. Verificato con lo stesso schema di
   * `applySeeds`/`applyExerciseSeeds`: idempotente, non aggiunge doppioni.
   */
  it("è idempotente quando le tabelle sono gia' seminate", async () => {
    await applyTaxonomySeeds(db);
    await applyTaxonomySeeds(db);
    expect(await countRows("muscle_groups")).toBe(SEED_MUSCLE_GROUPS.length);
    expect(await countRows("equipment_types")).toBe(
      SEED_EQUIPMENT_TYPES.length,
    );
  });

  /**
   * Il difetto che questa funzione esiste per chiudere: una tabella svuotata
   * da un ripristino (o da qualunque altra causa) non ha piu' un `up` di
   * migrazione che la ripopoli - `PRAGMA user_version` e' gia' all'ultima
   * versione. Senza un seme idempotente resterebbe vuota per sempre.
   */
  it("rimette gli slug mancanti su una tabella svuotata", async () => {
    await applyTaxonomySeeds(db);
    await db.execAsync("DELETE FROM muscle_groups; DELETE FROM equipment_types;");
    expect(await countRows("muscle_groups")).toBe(0);

    await applyTaxonomySeeds(db);

    expect(await countRows("muscle_groups")).toBe(SEED_MUSCLE_GROUPS.length);
    expect(await countRows("equipment_types")).toBe(
      SEED_EQUIPMENT_TYPES.length,
    );
  });

  /**
   * La scelta di un amministratore vince sul seme, come per alimenti ed
   * esercizi: uno slug gia' presente non si riscrive, nemmeno se e' stato
   * rinominato.
   */
  it("non tocca uno slug gia' presente, anche se rinominato", async () => {
    await applyTaxonomySeeds(db);
    await replaceTaxonomy("muscle_groups", [
      { slug: "petto", label_it: "Torace", label_en: "Chest", sort: 10, deleted_at: null },
    ]);

    await applyTaxonomySeeds(db);

    const row = await db.getFirstAsync<{ label_it: string }>(
      "SELECT label_it FROM muscle_groups WHERE slug = ?",
      ["petto"],
    );
    expect(row?.label_it).toBe("Torace");
    expect(await countRows("muscle_groups")).toBe(SEED_MUSCLE_GROUPS.length);
  });

  /**
   * Il presente della funzione (`SELECT slug FROM <table>`, SENZA
   * `deleted_at IS NULL`) e' deliberato: uno slug cancellato dal pannello
   * conta come presente, quindi non viene reinserito. Girando a OGNI avvio,
   * filtrare sui vivi lo avrebbe resuscitato al riavvio successivo - in
   * silenzio, e di nuovo a ogni avvio dopo quello - disfacendo per sempre una
   * scelta amministrativa deliberata.
   */
  it("non resuscita uno slug cancellato dal pannello", async () => {
    await applyTaxonomySeeds(db);
    await replaceTaxonomy("muscle_groups", [
      { slug: "petto", label_it: "Petto", label_en: "Chest", sort: 10, deleted_at: "2026-09-08T09:00:00+00:00" },
    ]);

    await applyTaxonomySeeds(db);

    const row = await db.getFirstAsync<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM muscle_groups WHERE slug = ?",
      ["petto"],
    );
    expect(row?.deleted_at).not.toBeNull();
  });
});

describe("applyBrandNorms", () => {
  /** Lo stato di una riga scritta prima della migrazione 022. */
  const senzaBrandNorm = async (id: string) =>
    db.runAsync("UPDATE foods SET brand_norm = NULL WHERE id = ?", [id]);

  it("ricalcola il marchio mancante e la ricerca lo ritrova", async () => {
    const id = await createFood({
      name: "Biscotti",
      brand: "Mulino Bianco",
      nutrients: EMPTY_NUTRIENTS,
    });
    await senzaBrandNorm(id);
    expect(await searchFoods("mulino")).toHaveLength(0);

    await applyBrandNorms(db);

    expect((await getFood(id))?.brand_norm).toBe("mulino bianco");
    expect((await searchFoods("mulino")).map((r) => r.id)).toEqual([id]);
  });

  it("non tocca updated_at, né le righe senza marchio", async () => {
    const id = await createFood({
      name: "Biscotti",
      brand: "Mulino Bianco",
      nutrients: EMPTY_NUTRIENTS,
    });
    const senza = await createFood({ name: "Mela", nutrients: EMPTY_NUTRIENTS });
    await senzaBrandNorm(id);
    const prima = (await getFood(id))?.updated_at;

    await applyBrandNorms(db);

    expect((await getFood(id))?.updated_at).toBe(prima);
    expect((await getFood(senza))?.brand_norm).toBeNull();
  });
});

describe("dati del seed tassonomie", () => {
  /**
   * `SEED_MUSCLE_GROUPS`/`SEED_EQUIPMENT_TYPES` sono una QUINTA copia a mano
   * della tassonomia (le altre: la migrazione 020, `it.json`, `en.json`,
   * `types/gym.ts`), e sono l'UNICA fonte che `applyTaxonomySeeds` scrive -
   * cioe' quel che l'utente rilegge dopo un ripristino. Un refuso qui non lo
   * vede nessun test che confronti solo il conteggio o gli slug: serve un
   * confronto riga per riga, sullo stampo di quello che
   * `taxonomies.test.ts` gia' fa fra il seme e i18n.
   *
   * Il termine di paragone e' il database MIGRATO, non un secondo elenco
   * scritto a mano: e' li' che gli `INSERT` di `020_taxonomies.ts` finiscono
   * davvero, quindi un disallineamento fra questo file e la migrazione si
   * vede qui, non si presume.
   */
  it.each(["muscle_groups", "equipment_types"] as const)(
    "combacia riga per riga con la migrazione 020 (%s)",
    async (kind) => {
      const seed = kind === "muscle_groups" ? SEED_MUSCLE_GROUPS : SEED_EQUIPMENT_TYPES;
      const daMigrazione = await listAllTaxonomy(kind);

      // Senza questa riga un elenco vuoto contro un elenco vuoto passerebbe
      // senza aver confrontato niente.
      expect(daMigrazione).toHaveLength(seed.length);

      expect(seed.map((r) => [r.slug, r.label_it, r.label_en, r.sort])).toEqual(
        daMigrazione.map((r) => [r.slug, r.label_it, r.label_en, r.sort]),
      );
    },
  );
});

describe("dati del seed esercizi", () => {
  it("copre almeno 150 esercizi", () => {
    expect(SEED_EXERCISES.length).toBeGreaterThanOrEqual(150);
  });

  it("gli id sono unici e conformi", () => {
    expect(new Set(SEED_EXERCISES.map((e) => e.id)).size).toBe(
      SEED_EXERCISES.length,
    );
    for (const exercise of SEED_EXERCISES) {
      expect(exercise.id).toMatch(/^ex-[a-z0-9-]+$/);
    }
  });

  it("i nomi sono unici", () => {
    const names = SEED_EXERCISES.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  /**
   * Il tipo obbliga il campo a esserci, non a dire qualcosa: una stringa vuota
   * passerebbe il compilatore e arriverebbe a schermo come "Nessuna
   * descrizione", che e' il difetto da cui si e' partiti.
   */
  it("ogni esercizio spiega come si esegue", () => {
    for (const exercise of SEED_EXERCISES) {
      expect(`${exercise.id}: ${exercise.instructions.trim().length > 20}`).toBe(
        `${exercise.id}: true`,
      );
    }
  });

  /**
   * IL COMPILATORE NON CONTROLLA PIU' QUESTI SLUG.
   *
   * `muscleGroup`, `secondaryMuscles` ed `equipment` erano union chiuse fino
   * al task 11 della Fase 3 del gestionale: un refuso in una delle seicento
   * posizioni del seme era un errore di compilazione. Adesso sono `string`,
   * perche' l'elenco autorevole e' una tabella che il server riscrive - e un
   * esercizio con `"pettoo"` in colonna entrerebbe zitto, per poi non
   * comparire sotto nessun filtro e mostrare lo slug crudo al posto
   * dell'etichetta.
   *
   * Il metro qui e' il SEME (le costanti), non la tassonomia scaricata: il
   * seme e' una costante di QUESTA versione dell'app, e i suoi slug devono
   * essere quelli che la migrazione 020 semina - non quelli che un
   * amministratore potrebbe aggiungere domani.
   */
  it("nomina solo gruppi muscolari e attrezzi del seme", () => {
    const gruppi = new Set<string>(MUSCLE_GROUPS);
    const attrezzi = new Set<string>(EQUIPMENT);

    for (const exercise of SEED_EXERCISES) {
      const sconosciuti = [
        ...[exercise.muscleGroup, ...exercise.secondaryMuscles].filter(
          (m) => !gruppi.has(m),
        ),
        ...exercise.equipment.filter((eq) => !attrezzi.has(eq)),
      ];
      expect(`${exercise.id}: ${sconosciuti.join(",")}`).toBe(
        `${exercise.id}: `,
      );
    }
  });

  it("nessun esercizio è senza attrezzatura dichiarata", () => {
    // Chi si allena a casa filtra su questo campo: lasciarlo vuoto lo
    // renderebbe invisibile o sempre proposto, entrambi sbagliati.
    for (const exercise of SEED_EXERCISES) {
      expect(`${exercise.id}: ${exercise.equipment.length}`).not.toBe(
        `${exercise.id}: 0`,
      );
    }
  });

  it("i muscoli secondari non ripetono il primario", () => {
    for (const exercise of SEED_EXERCISES) {
      expect(
        `${exercise.id}: ${exercise.secondaryMuscles.includes(exercise.muscleGroup)}`,
      ).toBe(`${exercise.id}: false`);
    }
  });

  it("ogni gruppo muscolare ha almeno un'opzione senza macchinari", () => {
    // Serve a poter generare una scheda anche per chi si allena a casa.
    const groups = new Set(SEED_EXERCISES.map((e) => e.muscleGroup));
    for (const group of groups) {
      const homeFriendly = SEED_EXERCISES.filter(
        (e) =>
          e.muscleGroup === group &&
          e.equipment.every((eq) =>
            ["corpo_libero", "elastici", "manubri", "kettlebell", "sbarra", "panca", "trx"].includes(eq),
          ),
      );
      expect(`${group}: ${homeFriendly.length > 0}`).toBe(`${group}: true`);
    }
  });
});

describe("export del seed per il catalogo del server", () => {
  const leggi = (nome: string): unknown =>
    JSON.parse(
      readFileSync(
        join(__dirname, "..", "..", "..", "backend", "database", "seeders", "data", nome),
        "utf8",
      ),
    );

  /*
   * Il confronto e' profondo, non solo di conteggio o di id: i due JSON sono
   * la copia che il server legge, e il server non puo' leggere `src/db/seed/`
   * perche' in produzione solo `backend/` viaggia via rsync - quella cartella
   * li' non esiste. Una copia disallineata dall'originale - id invariato ma
   * un campo corretto a mano e non riesportato - non lascerebbe traccia con
   * un confronto piu' debole: e' esattamente il doppione silenzioso su ogni
   * telefono che questo task esiste per evitare.
   */
  it("gli esercizi esportati combaciano col seed", () => {
    expect(leggi("exercises.json")).toEqual(toCatalogExercises(SEED_EXERCISES));
  });

  it("gli alimenti esportati combaciano col seed", () => {
    expect(leggi("foods.json")).toEqual(toCatalogFoods(SEED_FOODS));
  });

  /*
   * Contro le costanti dal vivo e non contro l'export: deve fallire sul
   * seed, non sulla sua copia.
   */
  it("ogni esercizio del seed ha istruzioni non banali", () => {
    for (const e of SEED_EXERCISES) {
      expect(e.instructions.length).toBeGreaterThan(10);
    }
  });
});
