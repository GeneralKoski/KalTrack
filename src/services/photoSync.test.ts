import { fakeFs } from "@/src/__testing__/fakeFileSystem";
import { createTestDb } from "@/src/db/__testing__/betterSqliteAdapter";
import { __setDbForTesting } from "@/src/db/index";
import { runMigrations } from "@/src/db/migrations";
import type { LocalDatabase } from "@/src/db/sqliteAdapter";
import {
  catalogPhotoPath,
  collectOrphanPhotos,
  ensureLocalPhoto,
  nameOf,
  uploadPendingPhotos,
} from "@/src/services/photoSync";
import { PHOTOS_DIR } from "@/src/services/photoStorage";
import { useAccountStore } from "@/src/stores/accountStore";
import { logger } from "@/src/utils/logger";

jest.mock("expo-file-system", () =>
  jest.requireActual("@/src/__testing__/fakeFileSystem"),
);

jest.mock("@/src/api/config", () => ({
  API_URL: "https://esempio.tld/api",
  API_TIMEOUT_MS: 1000,
  hasBackend: () => true,
}));

// Il prefisso `mock` non e' vezzo: jest.mock viene issato in cima al file e
// senza quel prefisso rifiuta di leggere una variabile dichiarata dopo.
const mockApiRequest = jest.fn();
jest.mock("@/src/api/client", () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  // Lo store dell'account lo registra all'import: senza, il modulo non si
  // carica nemmeno.
  setAuthTokenProvider: jest.fn(),
}));

/** L'invio passa da `fetch`: qui risponde con lo stato che si sceglie. */
const fetchMock = jest.fn<Promise<{ status: number }>, [string, RequestInit]>();

/**
 * Il `FormData` di React Native, che accetta una parte `{ uri, name, type }`
 * e la legge dal disco. Quello di Node la ridurrebbe a "[object Object]".
 */
class RnFormData {
  readonly parts: [string, unknown][] = [];
  append(key: string, value: unknown): void {
    this.parts.push([key, value]);
  }
}
const nodeFormData = global.FormData;
afterAll(() => {
  global.FormData = nodeFormData;
});

const cancellate = () =>
  fakeFs.journal
    .filter((g) => g.startsWith("delete "))
    .map((g) => g.slice("delete ".length));

/** Mette nel finto disco una foto, e la sua cartella. */
const fotoSuDisco = (uri: string) => {
  fakeFs.dirs.add(uri.slice(0, uri.lastIndexOf("/")));
  fakeFs.files.set(uri, "foto");
};

beforeEach(() => {
  jest.clearAllMocks();
  fakeFs.reset();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  global.FormData = RnFormData as unknown as typeof FormData;
  useAccountStore.setState({ token: "token-valido", profile: null });
});

describe("il nome di una foto", () => {
  it("e' l'ultima parte del percorso, che e' la sola cosa che i due telefoni condividono", () => {
    expect(nameOf("file:///doc/photos/recipe-abc.jpg")).toBe("recipe-abc.jpg");
    // Su un altro sistema la cartella e' un'altra, il nome resta lo stesso.
    expect(nameOf("file:///var/mobile/x/photos/recipe-abc.jpg")).toBe(
      "recipe-abc.jpg",
    );
  });
});

describe("mostrare una foto arrivata da un altro telefono", () => {
  it("se il file c'e' gia' non scarica niente", async () => {
    fotoSuDisco("file:///doc/photos/x.jpg");

    const risultato = await ensureLocalPhoto("file:///altro/photos/x.jpg");

    expect(risultato).toBe("file:///doc/photos/x.jpg");
    expect(fakeFs.download).not.toHaveBeenCalled();
  });

  it("se manca lo scarica dal server", async () => {
    const risultato = await ensureLocalPhoto("file:///altro/photos/x.jpg");

    expect(risultato).toBe("file:///doc/photos/x.jpg");
    expect(fakeFs.download).toHaveBeenCalledWith(
      "https://esempio.tld/api/images/x.jpg",
      "file:///doc/photos/x.jpg",
      {
        headers: { Authorization: "Bearer token-valido" },
        idempotent: true,
      },
    );
  });

  it("su un telefono senza foto crea la cartella prima di scaricare", async () => {
    expect(fakeFs.dirs.has("file:///doc/photos")).toBe(false);

    const risultato = await ensureLocalPhoto("file:///altro/photos/x.jpg");

    expect(risultato).toBe("file:///doc/photos/x.jpg");
    expect(fakeFs.dirs.has("file:///doc/photos")).toBe(true);
  });

  /**
   * Un 404 e' normale: il telefono che l'ha scattata puo' non averla ancora
   * caricata. Il file scritto a meta' va tolto, o al giro dopo lo troveremmo
   * "esistente" e mostreremmo dei byte che non sono un'immagine.
   */
  it("una foto non ancora caricata non lascia un file rotto", async () => {
    // Il caso peggiore: qualcosa e' stato scritto prima del rifiuto.
    fakeFs.download.mockImplementation(async (_url, to) => {
      fakeFs.files.set(to, "pagina di errore");
      throw new Error("Unable to download a file: response has status: 404");
    });
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    const risultato = await ensureLocalPhoto("file:///altro/photos/x.jpg");

    expect(risultato).toBeNull();
    expect(cancellate()).toEqual(["file:///doc/photos/x.jpg"]);
    expect(fakeFs.files.has("file:///doc/photos/x.jpg")).toBe(false);
    // Un 404 e' normale, non un guasto da mettere in Diagnostica.
    expect(spia).not.toHaveBeenCalled();
    spia.mockRestore();
  });

  it("senza account non prova nemmeno", async () => {
    useAccountStore.setState({ token: null, profile: null });

    expect(await ensureLocalPhoto("file:///altro/photos/x.jpg")).toBeNull();
    expect(fakeFs.download).not.toHaveBeenCalled();
  });

  it("una rete che cade non solleva: l'app deve continuare a disegnare", async () => {
    fakeFs.download.mockRejectedValue(new Error("niente rete"));
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    await expect(
      ensureLocalPhoto("file:///altro/photos/x.jpg"),
    ).resolves.toBeNull();
    // Questa invece si registra, come prima.
    expect(spia).toHaveBeenCalledWith(
      "[foto] scaricamento non riuscito: x.jpg",
      expect.any(Error),
    );
    spia.mockRestore();
  });
});

describe("mandare al server le foto che mancano", () => {
  it("manda solo quelle che il server non ha gia'", async () => {
    fotoSuDisco("file:///doc/photos/vecchia.jpg");
    fotoSuDisco("file:///doc/photos/nuova.jpg");
    mockApiRequest.mockResolvedValue({ names: ["vecchia.jpg"] });
    fetchMock.mockResolvedValue({ status: 201 });

    const inviate = await uploadPendingPhotos();

    expect(inviate).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://esempio.tld/api/images");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: "Bearer token-valido",
      Accept: "application/json",
    });
    // Lo stesso contratto di prima: il campo `name` e il file sotto `file`.
    expect((init.body as unknown as RnFormData).parts).toEqual([
      ["name", "nuova.jpg"],
      [
        "file",
        {
          uri: "file:///doc/photos/nuova.jpg",
          name: "nuova.jpg",
          type: "image/jpeg",
        },
      ],
    ]);
  });

  it("una foto rifiutata non ferma le altre", async () => {
    fotoSuDisco("file:///doc/photos/enorme.jpg");
    fotoSuDisco("file:///doc/photos/normale.jpg");
    mockApiRequest.mockResolvedValue({ names: [] });
    fetchMock
      .mockResolvedValueOnce({ status: 422 })
      .mockResolvedValueOnce({ status: 201 });
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    expect(await uploadPendingPhotos()).toBe(1);
    expect(spia).toHaveBeenCalledWith("[foto] enorme.jpg rifiutata dal server (422)");
    spia.mockRestore();
  });

  it("un invio che cade non ferma le altre", async () => {
    fotoSuDisco("file:///doc/photos/a.jpg");
    fotoSuDisco("file:///doc/photos/b.jpg");
    mockApiRequest.mockResolvedValue({ names: [] });
    fetchMock
      .mockRejectedValueOnce(new Error("niente rete"))
      .mockResolvedValueOnce({ status: 201 });
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    expect(await uploadPendingPhotos()).toBe(1);
    expect(spia).toHaveBeenCalledWith(
      "[foto] invio non riuscito: a.jpg",
      expect.any(Error),
    );
    spia.mockRestore();
  });

  it("senza account non manda niente", async () => {
    useAccountStore.setState({ token: null, profile: null });

    expect(await uploadPendingPhotos()).toBe(0);
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it("senza cartella delle foto non chiede nemmeno l'elenco", async () => {
    expect(await uploadPendingPhotos()).toBe(0);
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  /**
   * Le foto sono un extra della sincronizzazione: se il server non risponde i
   * dati sono comunque al sicuro, e si riprova al giro dopo.
   */
  it("un errore del server non solleva", async () => {
    fotoSuDisco("file:///doc/photos/x.jpg");
    mockApiRequest.mockRejectedValue(new Error("500"));

    await expect(uploadPendingPhotos()).resolves.toBe(0);
  });
});

describe("la raccolta delle foto orfane", () => {
  let db: LocalDatabase;

  /** Una foto dei progressi, cancellata o no. */
  const progressPhoto = async (
    id: string,
    name: string,
    cancellata: boolean,
  ) => {
    await db.runAsync(
      `INSERT INTO progress_photos (id, date, uri, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        "2026-09-02",
        `file:///doc/photos/${name}`,
        "2026-09-02T08:00:00.000Z",
        "2026-09-02T08:00:00.000Z",
        cancellata ? "2026-09-02T09:00:00.000Z" : null,
      ],
    );
  };

  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db);
    __setDbForTesting(db);
    // La cartella del catalogo c'e' ed e' vuota: questi test parlano delle
    // foto dell'utente.
    fakeFs.dirs.add("file:///doc/catalog-photos");
  });

  afterEach(() => __setDbForTesting(null));

  it("toglie la foto di una riga cancellata, qui e sul server", async () => {
    await progressPhoto("p1", "progress-morta.jpg", true);
    fotoSuDisco("file:///doc/photos/progress-morta.jpg");
    mockApiRequest.mockImplementation(async (args: { method: string }) =>
      args.method === "get" ? { names: ["progress-morta.jpg"] } : {},
    );

    expect(await collectOrphanPhotos()).toBe(1);

    expect(cancellate()).toEqual(["file:///doc/photos/progress-morta.jpg"]);
    expect(mockApiRequest).toHaveBeenCalledWith({
      method: "delete",
      path: "/images/progress-morta.jpg",
    });
  });

  /**
   * CLAUDE.md § Le foto: "Due ordini che non si invertono - prima il file
   * locale, poi quello remoto". Nell'altro verso, un'interruzione fra i due
   * passaggi lascerebbe qui un file che nessuna riga nomina piu', e
   * `uploadPendingPhotos` - che manda tutto quel che trova in cartella - lo
   * ricaricherebbe al giro dopo: una foto cancellata e rimessa all'infinito.
   */
  it("cancella prima il file locale e poi quello remoto", async () => {
    await progressPhoto("p1", "progress-morta.jpg", true);
    fotoSuDisco("file:///doc/photos/progress-morta.jpg");
    // Il registro del finto disco e le chiamate remote nella stessa fila.
    mockApiRequest.mockImplementation(async (args: { method: string }) => {
      if (args.method === "delete") fakeFs.journal.push("remoto");
      return args.method === "get" ? { names: ["progress-morta.jpg"] } : {};
    });

    await collectOrphanPhotos();

    const ordine = fakeFs.journal
      .filter((g) => g.startsWith("delete ") || g === "remoto")
      .map((g) => (g === "remoto" ? "remoto" : "locale"));
    expect(ordine).toEqual(["locale", "remoto"]);
  });

  it("non tocca la foto di una riga viva", async () => {
    await progressPhoto("p1", "progress-viva.jpg", false);
    fotoSuDisco("file:///doc/photos/progress-viva.jpg");
    mockApiRequest.mockResolvedValue({ names: ["progress-viva.jpg"] });

    expect(await collectOrphanPhotos()).toBe(0);
    expect(cancellate()).toEqual([]);
    expect(fakeFs.files.has("file:///doc/photos/progress-viva.jpg")).toBe(true);
  });

  /**
   * Il caso normale, non la cautela in piu': una foto libera del diario e'
   * condivisa fra le N voci nate dalla stessa stima. Togliere "il pane" non
   * deve portare via l'immagine alle altre due.
   */
  it("non tocca una foto che una riga viva nomina ancora", async () => {
    await progressPhoto("p1", "condivisa.jpg", true);
    await progressPhoto("p2", "condivisa.jpg", false);
    fotoSuDisco("file:///doc/photos/condivisa.jpg");
    mockApiRequest.mockResolvedValue({ names: ["condivisa.jpg"] });

    expect(await collectOrphanPhotos()).toBe(0);
    expect(cancellate()).toEqual([]);
  });

  /**
   * Il difetto che questo test blocca: il criterio ovvio - "quel che il server
   * ha e il telefono no" - avrebbe cancellato l'unica copia di una foto
   * scattata su un altro dispositivo e non ancora scaricata qui.
   */
  it("non cancella quel che sta solo sul server", async () => {
    mockApiRequest.mockResolvedValue({
      names: ["scattata-altrove.jpg", "e-questa-pure.jpg"],
    });

    expect(await collectOrphanPhotos()).toBe(0);
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ method: "delete" }),
    );
  });

  it("toglie comunque il file locale se il server non risponde", async () => {
    await progressPhoto("p1", "progress-morta.jpg", true);
    fotoSuDisco("file:///doc/photos/progress-morta.jpg");
    mockApiRequest.mockRejectedValue(new Error("rete assente"));

    // Con l'elenco remoto illeggibile il nome risulta "non sul server", quindi
    // la cancellazione remota non parte. Il file locale se ne va comunque, e la
    // riga resta cancellata: al giro dopo `orphanPhotoUris` la ritrova e la
    // remota se ne va allora. Si sistema da solo.
    await collectOrphanPhotos();

    expect(cancellate()).toEqual(["file:///doc/photos/progress-morta.jpg"]);
  });

  /**
   * Il file locale puo' essere gia' sparito (un giro precedente interrotto
   * dopo il primo passo). La nuova API solleva cancellando un file assente,
   * la vecchia con `idempotent` no: la remota deve partire lo stesso.
   */
  it("un file locale gia' assente non ferma la cancellazione remota", async () => {
    await progressPhoto("p1", "progress-morta.jpg", true);
    mockApiRequest.mockImplementation(async (args: { method: string }) =>
      args.method === "get" ? { names: ["progress-morta.jpg"] } : {},
    );

    expect(await collectOrphanPhotos()).toBe(1);
    expect(mockApiRequest).toHaveBeenCalledWith({
      method: "delete",
      path: "/images/progress-morta.jpg",
    });
  });
});

describe("le foto del catalogo", () => {
  /**
   * La cartella decide l'endpoint, e non e' una scorciatoia: una foto di
   * catalogo e' comune a tutti gli iscritti e vive in
   * `storage/app/private/catalog/`, mentre `/images/{name}` serve i file di
   * un utente. Chiedere una foto di catalogo a `/images` e' un 404 sicuro, e
   * il segnaposto resterebbe per sempre.
   */
  it("scarica da /catalog/images quando la foto e' di catalogo", async () => {
    const uri = catalogPhotoPath("ex-panca.jpg");

    expect(await ensureLocalPhoto(uri)).toBe(uri);

    // Su un telefono nuovo la cartella non c'e': va creata prima.
    expect(fakeFs.journal).toContain("create file:///doc/catalog-photos");
    expect(fakeFs.download).toHaveBeenCalledWith(
      "https://esempio.tld/api/catalog/images/ex-panca.jpg",
      uri,
      expect.objectContaining({
        headers: { Authorization: "Bearer token-valido" },
      }),
    );
  });

  it("una foto dell'utente continua a passare da /images", async () => {
    await ensureLocalPhoto(`${PHOTOS_DIR}/recipe-1.jpg`);

    expect(fakeFs.download).toHaveBeenCalledWith(
      "https://esempio.tld/api/images/recipe-1.jpg",
      `${PHOTOS_DIR}/recipe-1.jpg`,
      expect.anything(),
    );
  });

  /**
   * Il pull scrive il percorso prima che i byte ci siano: la foto gia' qui non
   * deve costare una richiesta a ogni disegno.
   */
  it("non chiede niente se la foto di catalogo e' gia' qui", async () => {
    const uri = catalogPhotoPath("ex-panca.jpg");
    fotoSuDisco(uri);

    expect(await ensureLocalPhoto(uri)).toBe(uri);
    expect(fakeFs.download).not.toHaveBeenCalled();
  });
});

/**
 * F6 della review finale: le foto di catalogo non si raccoglievano MAI, e il
 * raccoglitore dichiarava di averle rimosse. `orphanPhotoUris` restituiva
 * anche i loro nomi (le due colonne che le contengono sono nell'elenco), e
 * `collectOrphanPhotos` cancellava `PHOTOS_DIR/<nome>` - la cartella
 * sbagliata, quindi un no-op - e lo contava fra le rimosse perche' quel nome
 * non e' nell'elenco `/images` dell'utente.
 */
describe("la raccolta delle foto di catalogo", () => {
  let db: LocalDatabase;

  const esercizio = async (
    id: string,
    photoUri: string | null,
    cancellato = false,
  ) => {
    await db.runAsync(
      `INSERT INTO exercises (id, name, name_norm, muscle_group, photo_uri,
                              created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        id,
        id,
        "petto",
        photoUri,
        "2026-09-09T08:00:00.000Z",
        "2026-09-09T08:00:00.000Z",
        cancellato ? "2026-09-09T09:00:00.000Z" : null,
      ],
    );
  };

  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db);
    __setDbForTesting(db);
    fakeFs.dirs.add("file:///doc/catalog-photos");
    mockApiRequest.mockResolvedValue({ names: [] });
  });

  afterEach(() => __setDbForTesting(null));

  /**
   * Il caso che non era raccoglibile nemmeno in principio: il pannello
   * sostituisce la foto, il pull scrive il percorso nuovo su una riga VIVA, e
   * dal quel momento il file vecchio non e' nominato da nessuno - ne' fra le
   * righe cancellate ne' fra le vive.
   */
  it("toglie il file che nessuna riga nomina piu', e non chiede niente al server", async () => {
    await esercizio("ex-panca", catalogPhotoPath("nuova.jpg"));
    fotoSuDisco(catalogPhotoPath("nuova.jpg"));
    fotoSuDisco(catalogPhotoPath("vecchia.jpg"));

    expect(await collectOrphanPhotos()).toBe(1);

    expect(cancellate()).toEqual([catalogPhotoPath("vecchia.jpg")]);
    expect(fakeFs.files.has(catalogPhotoPath("nuova.jpg"))).toBe(true);
    // La foto sta in `storage/app/private/catalog/`, comune a tutti gli
    // iscritti: cancellarla di la' la porterebbe via a tutti.
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ method: "delete" }),
    );
  });

  /**
   * Una riga cancellata dall'utente non rende orfana la foto di catalogo: e'
   * ancora la foto di quella voce per tutti gli altri, e se la ripristinasse
   * la vorrebbe vedere.
   */
  it("non tocca la foto di catalogo di una riga cancellata", async () => {
    await esercizio("ex-panca", catalogPhotoPath("ex-panca.jpg"), true);
    fotoSuDisco(catalogPhotoPath("ex-panca.jpg"));

    expect(await collectOrphanPhotos()).toBe(0);
    expect(cancellate()).toEqual([]);
  });

  /**
   * L'altra meta' del difetto: quel nome non deve entrare fra le orfane
   * dell'utente, dove veniva contato come rimosso dopo aver cancellato un
   * file in una cartella dove non e' mai stato.
   */
  it("il nome di una foto di catalogo non si conta fra le orfane dell'utente", async () => {
    await esercizio("ex-panca", catalogPhotoPath("ex-panca.jpg"), true);
    // La cartella del catalogo e' vuota: il file non e' ancora stato
    // scaricato. Nessuna delle due raccolte ha niente da fare. Un file con lo
    // stesso nome fra quelle dell'utente non va toccato.
    fotoSuDisco(`${PHOTOS_DIR}/ex-panca.jpg`);

    expect(await collectOrphanPhotos()).toBe(0);
    expect(cancellate()).not.toContain(`${PHOTOS_DIR}/ex-panca.jpg`);
  });

  /** Senza la cartella non c'e' niente da raccogliere, e non e' un errore. */
  it("una cartella che non esiste non e' un guasto", async () => {
    fakeFs.dirs.clear();
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    expect(await collectOrphanPhotos()).toBe(0);
    // `list()` su una cartella assente solleva: non deve arrivarci.
    expect(spia).not.toHaveBeenCalled();
    spia.mockRestore();
  });
});
