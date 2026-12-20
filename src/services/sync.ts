import { hasBackend } from "@/src/api/config";
import { apiRequest } from "@/src/api/client";
import { alreadyLogged } from "@/src/api/errors";
import { getDb } from "@/src/db/index";
import { getSetting, setSetting } from "@/src/db/queries/settings";
import { normalizeBrand } from "@/src/domain/text";
import { useAccountStore } from "@/src/stores/accountStore";
import { useSyncStore } from "@/src/stores/syncStore";
import {
  CURSOR_KEY,
  LOCAL_ONLY_SETTINGS,
  PUSHED_KEY,
  readCursor,
} from "@/src/services/syncMarkers";
import {
  collectOrphanPhotos,
  uploadPendingPhotos,
} from "@/src/services/photoSync";
import { logger } from "@/src/utils/logger";

/**
 * La copia del database sul server.
 *
 * IL TELEFONO RESTA LA FONTE DI VERITA'. L'app scrive su SQLite come ha sempre
 * fatto e continua a funzionare senza rete; questa sincronizzazione manda una
 * copia al server quando la rete c'e', cosi' un secondo dispositivo la ritrova
 * e un telefono perso non porta via tutto.
 *
 * Non e' un'app che parla con un'API: e' un'app locale che tiene una copia
 * altrove. La differenza si sente in palestra, dove il segnale non c'e' e una
 * serie va registrata lo stesso.
 */

/**
 * Le tabelle che viaggiano, nell'ordine in cui vanno applicate: i padri prima
 * dei figli, altrimenti una riga figlia arriva quando il suo padre non esiste
 * ancora e la foreign key la rifiuta.
 *
 * Chi aggiunge una tabella in una migrazione la aggiunge anche qui, oppure la
 * dichiara in `LOCAL_ONLY_TABLES`. Il test `sync.test.ts` confronta i due
 * elenchi con lo schema reale e fallisce se una tabella non sta in nessuno dei
 * due: e' il controllo che mancava quando `progress_photos` e' rimasta fuori
 * dalla sincronizzazione per settimane senza che niente lo dicesse.
 */
export const SYNCED_TABLES = [
  "meal_types",
  "foods",
  "recipes",
  "exercises",
  "routines",
  "profile",
  "targets",
  "settings",
  "user_equipment",
  "weight_logs",
  "step_logs",
  "water_logs",
  "body_measurements",
  "progress_photos",
  "achievements",
  "reminders",
  "recipe_items",
  "meals",
  "meal_entries",
  "meal_plan_entries",
  "routine_days",
  "routine_blocks",
  "block_exercises",
  "workout_sessions",
  "session_sets",
] as const;

export type SyncedTable = (typeof SYNCED_TABLES)[number];

/**
 * Le tabelle che NON viaggiano, e il motivo per ciascuna.
 *
 * Sta qui e non in un commento perche' il test la legge: una tabella nuova
 * deve finire in un elenco o nell'altro, e la scelta va dichiarata.
 *
 * `progress_photos` e' stata qui fino al 2 settembre 2026, con la motivazione
 * che le sue righe puntano a file inesistenti sull'altro telefono. Da quando
 * `photoSync.ts` porta i byte e `SyncedPhoto` disegna il segnaposto per quel
 * che non e' ancora arrivato, la motivazione e' caduta: le altre tre
 * colonne-percorso viaggiavano gia' cosi'.
 */
export const LOCAL_ONLY_TABLES: Record<string, string> = {
  /** Il registro dei costi delle chiamate AI: e' storia di questo telefono. */
  ai_calls: "registro locale, non e' un dato dell'utente",
  /** La diagnostica: descrive i guasti di questa installazione. */
  app_logs: "diagnostica locale, vedi CLAUDE.md § La diagnostica",
  /*
   * Le tassonomie sono la copia locale di un elenco che il server pubblica
   * per tutti: si ricostruiscono col pull, e mandarle al server vorrebbe dire
   * rispedirgli quel che ha appena mandato lui. Non sono dati dell'utente -
   * quel che l'utente decide sull'attrezzatura sta in `user_equipment`, che
   * invece viaggia.
   */
  muscle_groups: "copia locale del catalogo comune, si ricostruisce dal server",
  equipment_types: "copia locale del catalogo comune, si ricostruisce dal server",
};


/**
 * Quante righe per volta. Il server ne accetta 2000: restare sotto lascia
 * margine e tiene corta la singola richiesta su una rete lenta.
 */
const BATCH = 500;

export interface SyncChange {
  table: string;
  id: string;
  payload: Record<string, unknown>;
  updatedAt: string;
  deletedAt: string | null;
  createdAt: string;
}

interface SyncResponse {
  applied: number;
  changes: SyncChange[];
  /** Il contatore da rimandare la prossima volta. Arriva come stringa. */
  cursor: string;
}


/** Le colonne di una tabella, lette dallo schema invece che elencate a mano. */
const columnsOf = async (table: string): Promise<string[]> => {
  const db = await getDb();
  const rows = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${table})`,
  );
  return rows.map((r) => r.name);
};

/**
 * Fin dove è arrivato l'invio, tabella per tabella.
 *
 * `sync.pushed_at` era un'ora sola, il massimo `updated_at` fra le righe
 * inviate. Ma il lotto si riempie scorrendo le tabelle in ordine e si ferma a
 * `BATCH` righe: le tabelle che non aveva ancora raggiunto restavano indietro,
 * e al giro dopo `updated_at > ora` saltava tutte le loro righe più vecchie
 * di quell'ora. Al primo accesso con un telefono già pieno i circa 400
 * alimenti ed esercizi del seed riempivano il lotto, un alimento usato oggi
 * portava l'ora a oggi, e pesi, pasti e allenamenti non partivano mai più.
 *
 * Ora il valore è un JSON `{tabella: ora}`, e una tabella che nel JSON non
 * c'è riparte da zero: costa al massimo un invio ripetuto, che il server
 * scarta (tiene la sua copia se è uguale o più recente).
 *
 * **Un valore delle versioni precedenti (un'ora sola) non vale niente**, e
 * si rimanda tutto una volta. Applicarlo a tutte le tabelle fermava il
 * difetto da lì in avanti, ma quell'ora era proprio quella che aveva già
 * scavalcato le righe rimaste indietro: su un telefono che aveva già fatto
 * il primo accesso, quelle righe non sarebbero partite mai più.
 */
export const pushedSince = (
  stored: string | null,
  table: string,
): string | null => {
  if (stored === null || !stored.startsWith("{")) return null;
  try {
    const value = (JSON.parse(stored) as Record<string, unknown>)[table];
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
};

/**
 * Il segnaposto dopo un invio: per ogni tabella, l'ora più recente fra
 * quella già segnata e le righe appena partite. Le tabelle che il lotto non
 * ha raggiunto restano dov'erano.
 *
 * Le ore si confrontano come testo, ed è la sola eccezione alla regola 2:
 * qui non si decide chi ha scritto per ultimo, si riprende la stessa query
 * `updated_at > ?` che SQLite valuta come testo. Un confronto diverso da
 * quello della query lascerebbe righe in mezzo.
 */
export const advancePushed = (
  stored: string | null,
  changes: Pick<SyncChange, "table" | "updatedAt">[],
): string => {
  const marks: Record<string, string> = {};
  for (const table of SYNCED_TABLES) {
    const since = pushedSince(stored, table);
    if (since !== null) marks[table] = since;
  }
  for (const change of changes) {
    if (change.updatedAt === "") continue;
    const current = marks[change.table];
    if (current === undefined || change.updatedAt > current) {
      marks[change.table] = change.updatedAt;
    }
  }
  return JSON.stringify(marks);
};

/**
 * Le righe cambiate dopo il segnaposto `pushed` (vedi `pushedSince`).
 *
 * Include quelle cancellate logicamente: una cancellazione e' una modifica
 * come le altre, e senza mandarla l'altro dispositivo continuerebbe a mostrare
 * quel che qui e' stato tolto.
 */
export async function collectChanges(
  pushed: string | null,
  limit = BATCH,
): Promise<SyncChange[]> {
  const db = await getDb();
  const changes: SyncChange[] = [];

  for (const table of SYNCED_TABLES) {
    if (changes.length >= limit) break;

    const since = pushedSince(pushed, table);
    const room = limit - changes.length;
    const rows = await db.getAllAsync<Record<string, unknown>>(
      since === null
        ? `SELECT rowid AS __rowid, * FROM ${table}
           ORDER BY updated_at, rowid LIMIT ?`
        : `SELECT rowid AS __rowid, * FROM ${table} WHERE updated_at > ?
           ORDER BY updated_at, rowid LIMIT ?`,
      since === null ? [room] : [since, room],
    );

    /*
     * Il punto di ripresa e' `updated_at`, quindi il lotto non puo' chiudersi
     * a meta' di un gruppo di righe che hanno la STESSA ora.
     *
     * Il giro dopo riparte da `updated_at > ultima_inviata` ed escluderebbe
     * per sempre le sorelle rimaste indietro. Righe con l'ora identica non
     * sono un caso di scuola: gli ingredienti di una ricetta si scrivono in
     * un ciclo solo, il catalogo iniziale pure, e bastano 500 righe nello
     * stesso millisecondo perche' il taglio cada li' in mezzo.
     *
     * Il limite e' quindi morbido: si prende anche la coda del gruppo. Un
     * gruppo piu' grande del lotto fa un lotto piu' grande, che e' comunque
     * meglio di righe che non partono mai.
     */
    if (rows.length === room && room > 0) {
      const last = rows[rows.length - 1];
      const tail = await db.getAllAsync<Record<string, unknown>>(
        `SELECT rowid AS __rowid, * FROM ${table}
         WHERE updated_at = ? AND rowid > ? ORDER BY rowid`,
        [String(last.updated_at ?? ""), Number(last.__rowid)],
      );
      rows.push(...tail);
    }

    for (const row of rows) {
      // Serviva solo a ordinare: non e' una colonna dell'app e non deve
      // finire nel payload che l'altro dispositivo si riscrive.
      delete row.__rowid;
      const id = row.id;
      // `settings` ha `key` come chiave primaria e non un id: e' l'unica
      // tabella cosi'.
      const recordId = typeof id === "string" ? id : String(row.key ?? "");
      if (recordId === "") continue;
      if (table === "settings" && LOCAL_ONLY_SETTINGS.has(recordId)) continue;

      changes.push({
        table,
        id: recordId,
        payload: row,
        updatedAt: String(row.updated_at ?? ""),
        deletedAt: (row.deleted_at as string | null) ?? null,
        createdAt: String(row.created_at ?? row.updated_at ?? ""),
      });
    }
  }

  return changes;
}

/**
 * Due istanti scritti come testo, confrontati come istanti.
 *
 * Non si possono confrontare come stringhe. La stessa ora qui e' scritta
 * "2026-08-29T18:00:00.000Z" e torna dal server "2026-08-29T18:00:00+00:00":
 * a parita' di secondo il "." viene DOPO il "+", quindi la copia locale
 * vinceva sempre il confronto anche quando quella in arrivo era piu' recente,
 * e la modifica fatta sull'altro telefono spariva senza un errore.
 *
 * Un testo che non e' una data vale zero, cioe' perde: se l'ora locale e'
 * illeggibile e' meglio accettare quel che arriva che tenersi una riga di cui
 * non si sa piu' niente.
 */
const millis = (value: string): number => {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

/**
 * L'ora della riga in arrivo.
 *
 * Si preferisce quella dentro il payload, che e' il testo scritto dal telefono
 * d'origine con i suoi millesimi. Quella nella busta e' passata da una colonna
 * del server che tronca al secondo: usarla renderebbe indistinguibili due
 * scritture dello stesso secondo, e a quel punto chi vince e' il caso.
 */
const incomingMillis = (change: SyncChange): number => {
  const fromPayload = change.payload.updated_at;
  return millis(
    typeof fromPayload === "string" && fromPayload !== ""
      ? fromPayload
      : change.updatedAt,
  );
};

/**
 * Vincoli UNIQUE che NON sono la chiave primaria.
 *
 * Sono il punto in cui due dispositivi si scontrano davvero: entrambi possono
 * registrare il peso dello stesso giorno, ciascuno con il proprio id. La riga
 * che arriva ha un id diverso ma la stessa data, e l'INSERT viola il vincolo.
 *
 * Prima di scrivere si toglie di mezzo la riga locale in conflitto, se quella
 * in arrivo e' piu' recente. Senza, l'INSERT sollevava, e siccome tutto il
 * lotto sta in una transazione l'intera sincronizzazione veniva annullata e si
 * ribloccava identica a ogni giro.
 */
const UNIQUE_KEYS: Record<string, string[]> = {
  weight_logs: ["date"],
  step_logs: ["date"],
  achievements: ["code"],
  body_measurements: ["date", "site"],
};

/**
 * Scrive nel database locale quel che arriva dal server.
 *
 * Chi ha scritto per ultimo vince, e il confronto si fa qui riga per riga: una
 * modifica locale piu' recente non viene sovrascritta da una copia piu'
 * vecchia arrivata dalla rete.
 *
 * Una riga che non si riesce a scrivere NON ferma le altre: viene registrata
 * e si prosegue. Un lotto che fallisce per intero a causa di una riga sola
 * bloccherebbe la sincronizzazione per sempre.
 */
export async function applyChanges(changes: SyncChange[]): Promise<number> {
  if (changes.length === 0) return 0;

  const db = await getDb();
  const columnCache = new Map<string, string[]>();
  let applied = 0;

  await db.withTransactionAsync(async () => {
    for (const change of changes) {
      if (
        change.table === "settings" &&
        LOCAL_ONLY_SETTINGS.has(change.id)
      ) {
        // Anche in entrata: un cursore arrivato da un altro telefono
        // sposterebbe il nostro punto di ripresa in avanti, e le righe in
        // mezzo non arriverebbero mai.
        continue;
      }

      if (!(SYNCED_TABLES as readonly string[]).includes(change.table)) {
        // Una tabella che questa versione dell'app non conosce: la si salta
        // invece di rompere tutta la sincronizzazione. Tornera' utile quando
        // due telefoni hanno versioni diverse.
        logger.warn(`[sync] tabella sconosciuta ignorata: ${change.table}`);
        continue;
      }

      if (!columnCache.has(change.table)) {
        columnCache.set(change.table, await columnsOf(change.table));
      }
      const columns = columnCache.get(change.table) ?? [];
      const key = columns.includes("id") ? "id" : "key";

      const existing = await db.getFirstAsync<{ updated_at: string }>(
        `SELECT updated_at FROM ${change.table} WHERE ${key} = ?`,
        [change.id],
      );
      const incoming = incomingMillis(change);
      if (existing && millis(existing.updated_at) >= incoming) continue;

      // La riga locale che occupa lo stesso posto con un id diverso: se la
      // nostra e' piu' recente teniamo la nostra e scartiamo quella in
      // arrivo, altrimenti le facciamo posto.
      const conflict = await findUniqueConflict(db, change, columns);
      if (conflict !== null) {
        if (millis(conflict.updated_at) >= incoming) continue;
        await db.runAsync(`DELETE FROM ${change.table} WHERE ${key} = ?`, [
          conflict.key,
        ]);
      }

      // Solo le colonne che questa versione dello schema conosce: un campo
      // aggiunto da una versione piu' nuova non deve far fallire l'INSERT.
      const payload = withDerivedColumns(change);
      const usable = columns.filter((c) => c in payload);
      const values = usable.map((c) => payload[c] as string | number | null);
      const placeholders = usable.map(() => "?").join(", ");
      const updates = usable.map((c) => `${c} = excluded.${c}`).join(", ");

      try {
        await db.runAsync(
          `INSERT INTO ${change.table} (${usable.join(", ")})
           VALUES (${placeholders})
           ON CONFLICT(${key}) DO UPDATE SET ${updates}`,
          values,
        );
        applied++;
      } catch (error) {
        // Una riga sola non deve annullare il lotto: si annota e si va
        // avanti. Il giro successivo la ritentera'.
        logger.warn(
          `[sync] riga non scritta: ${change.table}/${change.id}`,
          error,
        );
      }
    }
  });

  return applied;
}

/**
 * Le colonne che questo telefono ricava da un'altra, ricalcolate qui invece
 * di fidarsi del payload: una riga scritta da una versione precedente alla
 * migrazione 022 non porta `brand_norm`, o la porta riferita a un marchio
 * che nel frattempo è cambiato.
 */
function withDerivedColumns(change: SyncChange): Record<string, unknown> {
  if (change.table !== "foods" || !("brand" in change.payload)) {
    return change.payload;
  }
  const brand = change.payload.brand;
  return {
    ...change.payload,
    brand_norm: normalizeBrand(typeof brand === "string" ? brand : null),
  };
}

/**
 * La riga locale che occuperebbe lo stesso posto di quella in arrivo secondo
 * un vincolo UNIQUE, se esiste ed e' un'altra riga.
 */
async function findUniqueConflict(
  db: Awaited<ReturnType<typeof getDb>>,
  change: SyncChange,
  columns: string[],
): Promise<{ key: string; updated_at: string } | null> {
  const unique = UNIQUE_KEYS[change.table];
  if (!unique) return null;
  if (!unique.every((c) => columns.includes(c) && c in change.payload)) {
    return null;
  }

  const where = unique.map((c) => `${c} = ?`).join(" AND ");
  const values = unique.map((c) => change.payload[c] as string | number | null);
  const row = await db.getFirstAsync<{ id: string; updated_at: string }>(
    `SELECT id, updated_at FROM ${change.table} WHERE ${where}`,
    values,
  );

  if (!row || row.id === change.id) return null;
  return { key: row.id, updated_at: row.updated_at };
}

/**
 * Quanti giri consecutivi al massimo.
 *
 * La prima sincronizzazione di un database gia' pieno non entra in una
 * richiesta sola: con lotti da 500 righe, un catalogo di alimenti ed esercizi
 * ne richiede diverse. Senza continuare, il primo giro ne manderebbe 500 e le
 * altre aspetterebbero un quarto d'ora ciascuna.
 *
 * Il tetto e' una rete di sicurezza contro un ciclo che non converge, non una
 * misura del lavoro: un database normale finisce in pochi giri.
 */
const MAX_ROUNDS = 20;

/** Vero mentre un giro e' in corso: vedi la nota su `runSync`. */
let running = false;

/**
 * Sincronizza finche' c'e' qualcosa da sincronizzare.
 *
 * Non solleva mai. Senza rete, senza account o senza server configurato l'app
 * deve continuare a funzionare come se la sincronizzazione non esistesse,
 * perche' e' esattamente cosi' che e' nata.
 *
 * **Un giro alla volta, e la guardia sta QUI.** Stava in `syncScheduler`, che
 * pero' e' solo uno dei chiamanti: `App.tsx` all'avvio e `AccountForm`
 * all'accesso chiamano `runSync` di loro, senza passare da li'. All'avvio
 * partivano davvero in due - lo scheduler e il `.then()` di `restore()` - e il
 * server si vedeva arrivare due `POST /sync` nello stesso secondo. Sul lato
 * server quella collisione diventava un 500 (`database is locked`), ma il
 * difetto e' qui: due giri contemporanei leggono lo stesso segnaposto e si
 * rimandano le stesse righe.
 */
export async function runSync(): Promise<{
  pushed: number;
  pulled: number;
} | null> {
  if (running) return null;
  running = true;
  try {
    if (!hasBackend()) return null;
    if (!useAccountStore.getState().token) return null;

    let pushed = 0;
    let pulled = 0;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const cursor = readCursor(await getSetting(CURSOR_KEY));
      const pushedAt = await getSetting(PUSHED_KEY);
      const changes = await collectChanges(pushedAt);

      const response = await apiRequest<SyncResponse>({
        method: "post",
        path: "/sync",
        body: { since: cursor, changes },
      });

      const applied = await applyChanges(response.changes);
      // Il segnaposto si salva DOPO aver applicato: se la scrittura locale
      // fallisce a meta', il giro successivo riprende dallo stesso punto
      // invece di dare per ricevute righe che non sono mai entrate.
      await setSetting(CURSOR_KEY, response.cursor);
      // Fin dove siamo arrivati a mandare, per tabella: il massimo
      // `updated_at` LOCALE fra le righe inviate, non l'ora corrente. Prendere
      // "adesso" salterebbe le righe scritte mentre la richiesta era in volo.
      if (changes.length > 0) {
        await setSetting(PUSHED_KEY, advancePushed(pushedAt, changes));
      }

      pushed += response.applied;
      pulled += applied;

      // Un lotto pieno da una parte o dall'altra vuol dire che ce n'e'
      // ancora: si continua subito invece di aspettare il giro dopo.
      const piu = changes.length >= BATCH || response.changes.length > 0;
      if (!piu) break;
    }

    if (pushed > 0 || pulled > 0) {
      logger.info(`[sync] inviate ${pushed}, ricevute ${pulled}`);
    }

    /*
     * Dopo le righe, i file.
     *
     * Dopo e non prima: una foto caricata prima della riga che la nomina
     * resterebbe sul server senza nessuno a chiederla, e se la
     * sincronizzazione si interrompesse in mezzo avremmo pagato il traffico
     * per niente. Nell'altro ordine, al massimo, la riga arriva un giro prima
     * dell'immagine.
     *
     * Fra i due passaggi sulle foto, la raccolta viene PRIMA del caricamento:
     * `uploadPendingPhotos` manda tutto quel che trova in cartella, orfani
     * compresi, e nell'altro ordine si sarebbe pagato il traffico per caricare
     * un file e cancellarlo un istante dopo.
     *
     * Non si aspetta il risultato e non puo' far fallire il giro: le foto sono
     * un extra, i dati sono gia' al sicuro.
     */
    void collectOrphanPhotos().then(() => uploadPendingPhotos());
    // Solo se sono ENTRATE righe: quel che e' partito lo conoscono gia' le
    // schermate, e ricaricarle a ogni invio sarebbe lavoro per niente.
    if (pulled > 0) useSyncStore.getState().bumpRevision();
    return { pushed, pulled };
  } catch (error) {
    // Un errore di rete l'ha gia' scritto `apiRequest`, con metodo e
    // percorso: "/sync" dice tutto quel che direbbe questa riga.
    if (!alreadyLogged(error)) logger.warn("[sync] giro non riuscito", error);
    return null;
  } finally {
    running = false;
  }
}
