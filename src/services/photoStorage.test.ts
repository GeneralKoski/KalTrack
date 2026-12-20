import {
  deletePhoto,
  discardPhoto,
  persistPhoto,
  PHOTOS_DIR,
} from "@/src/services/photoStorage";
import { fakeFs } from "@/src/__testing__/fakeFileSystem";
import { logger } from "@/src/utils/logger";
import { File } from "expo-file-system";

jest.mock("expo-file-system", () =>
  jest.requireActual("@/src/__testing__/fakeFileSystem"),
);

// Il prefisso `mock` e' obbligatorio: jest.mock viene issato in cima al file.
const mockRenderAsync = jest.fn();
const mockResize = jest.fn();
const mockSaveAsync = jest.fn();

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg", PNG: "png" },
  ImageManipulator: {
    manipulate: () => ({ resize: mockResize, renderAsync: mockRenderAsync }),
  },
}));

/** Un render di dimensioni date, che si sa salvare. */
const render = (width: number, height: number) => ({
  width,
  height,
  saveAsync: mockSaveAsync,
});

/**
 * Un finto filesystem, e non un `exists` che risponde sempre lo stesso.
 *
 * `persistPhoto` chiede all'archivio se il file c'è DOPO averlo scritto: con
 * una risposta fissa i due casi, scritto e non scritto, non si
 * distinguerebbero. Il finto annota le copie e risponde di conseguenza.
 *
 * `fakeFs.journal` tiene anche l'ORDINE in cui l'archivio è stato toccato.
 * Serve perché l'elenco delle domande, da solo, non distingue un
 * pre-controllo da una verifica: prima e dopo la correzione le domande sono le
 * stesse due, cambia solo se la seconda arriva prima o dopo la copia. Senza
 * questo registro il test dell'ordine resta verde anche sul codice che
 * l'ordine non lo rispetta.
 */
const copie = () => fakeFs.journal.filter((g) => g.startsWith("copy "));
const cancellate = () => fakeFs.journal.filter((g) => g.startsWith("delete "));

beforeEach(() => {
  jest.clearAllMocks();
  fakeFs.reset();
  for (const uri of [
    "file:///cache/scatto.jpg",
    "file:///cache/scatto.heic",
    "file:///cache/scatto.png",
    "file:///cache/ridotta.jpg",
  ]) {
    fakeFs.files.set(uri, uri);
  }
  mockResize.mockReturnValue({ renderAsync: mockRenderAsync });
  mockSaveAsync.mockResolvedValue({ uri: "file:///cache/ridotta.jpg" });
});

describe("persistPhoto", () => {
  /**
   * Il difetto che questo test blocca: l'archivio conservava il file come
   * usciva dalla fotocamera. Il server rifiuta oltre i 5 MB, `uploadOne`
   * annotava il rifiuto e andava avanti, e sull'altro telefono restava il
   * segnaposto per sempre - con la riga sincronizzata e nessuno a dire perche'.
   */
  it("riduce il lato lungo prima di archiviare", async () => {
    mockRenderAsync.mockResolvedValue(render(4032, 3024));

    const uri = await persistPhoto("file:///cache/scatto.jpg", "progress");

    expect(mockResize).toHaveBeenCalledWith({ width: 1600 });
    expect(mockSaveAsync).toHaveBeenCalledWith(
      expect.objectContaining({ format: "jpeg" }),
    );
    expect(uri.startsWith(`${PHOTOS_DIR}/progress-`)).toBe(true);
    expect(uri.endsWith(".jpg")).toBe(true);
  });

  it("riduce sul lato giusto per una foto verticale", async () => {
    mockRenderAsync.mockResolvedValue(render(3024, 4032));

    await persistPhoto("file:///cache/scatto.jpg", "progress");

    expect(mockResize).toHaveBeenCalledWith({ height: 1600 });
  });

  it("non riduce quel che e' gia' piccolo", async () => {
    mockRenderAsync.mockResolvedValue(render(800, 600));

    await persistPhoto("file:///cache/scatto.jpg", "meal");

    expect(mockResize).not.toHaveBeenCalled();
    expect(mockSaveAsync).toHaveBeenCalled();
  });

  /**
   * Una foto piu' grande del necessario e' un difetto di peso; una foto che non
   * si salva e' un pasto che non si registra. Se il formato non si sa leggere,
   * meglio il file intero che niente.
   */
  it("archivia l'originale se la riduzione non riesce", async () => {
    mockRenderAsync.mockRejectedValue(new Error("formato non supportato"));

    const uri = await persistPhoto("file:///cache/scatto.heic", "meal");

    expect(copie()).toEqual([`copy file:///cache/scatto.heic -> ${uri}`]);
    expect(fakeFs.files.has(uri)).toBe(true);
  });

  /** L'estensione dell'archivio dice il formato del file, non quello di partenza. */
  it("nomina sempre .jpg, qualunque cosa sia entrata", async () => {
    mockRenderAsync.mockResolvedValue(render(200, 200));

    const uri = await persistPhoto("file:///cache/scatto.png", "food");

    expect(uri.endsWith(".jpg")).toBe(true);
  });

  it("lascia stare quel che non e' un file locale", async () => {
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});
    const remoto = "https://esempio.tld/foto.jpg";
    expect(await persistPhoto(remoto, "food")).toBe(remoto);
    expect(copie()).toEqual([]);
    spia.mockRestore();
  });

  /**
   * Il difetto che ha portato al riquadro nero nel modulo di un alimento: se
   * ne' la riduzione ne' il ripiego mettono il file in archivio, `persistPhoto`
   * restituiva `target` comunque - un percorso senza niente dietro, scritto a
   * database, e un'anteprima vuota senza un guasto da nessuna parte.
   */
  it("non promette un archivio che non ha ricevuto il file", async () => {
    mockRenderAsync.mockResolvedValue(render(200, 200));
    // La copia "riesce" senza scrivere niente: è il caso che nessuno vedeva.
    const copia = jest
      .spyOn(File.prototype, "copy")
      .mockImplementation(() => {});
    const spia = jest.spyOn(logger, "error").mockImplementation(() => {});

    const uri = await persistPhoto("file:///cache/scatto.jpg", "food");

    expect(uri).toBe("file:///cache/scatto.jpg");
    expect(spia).toHaveBeenCalled();
    spia.mockRestore();
    copia.mockRestore();
  });

  /**
   * L'ordine E' la correzione, quindi va enunciato come tale: la domanda sul
   * target arriva DOPO la copia. Prima arrivava prima, ed era un ramo morto -
   * il nome e' un UUID appena generato, quindi la risposta era sempre "no".
   * Un test sul solo elenco delle chiamate non lo distingue: le due domande
   * sono le stesse in entrambi i casi.
   */
  it("guarda l'archivio dopo aver scritto, non prima", async () => {
    mockRenderAsync.mockResolvedValue(render(200, 200));

    const uri = await persistPhoto("file:///cache/scatto.jpg", "food");

    // Solo i gesti sull'archivio: la cancellazione del file intermedio in
    // cache non c'entra con l'ordine che questo test enuncia.
    expect(
      fakeFs.journal.filter(
        (g) => g.startsWith(`exists ${PHOTOS_DIR}`) || g.startsWith("copy "),
      ),
    ).toEqual([
      `exists ${PHOTOS_DIR}`,
      `copy file:///cache/ridotta.jpg -> ${uri}`,
      `exists ${uri}`,
    ]);
  });

  /**
   * Un URI che non e' un file locale - un `content://` di Android - si
   * restituisce com'e', perche' non c'e' niente da copiare. Ma va REGISTRATO:
   * era l'unica uscita di questa funzione che non lasciava traccia, e la riga
   * salvata puntava alla cache invece che all'archivio.
   */
  it("registra l'URI che non si sa archiviare", async () => {
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});
    const content = "content://media/external/images/42";

    expect(await persistPhoto(content, "food")).toBe(content);

    // L'URI nel dettaglio e non nel messaggio, o Diagnostica non raggruppa
    // piu' niente (`groupLogs` chiude su livello, scope e messaggio).
    expect(spia).toHaveBeenCalledWith(
      "[foto] non e' un file locale, non si archivia",
      content,
    );
    spia.mockRestore();
  });

  /**
   * Il ripiego dichiarato: una foto grande e' un difetto di peso, una foto che
   * non si salva e' un pasto che non si registra. Un guasto del filesystem non
   * arriva alla schermata, si registra e si tiene l'URI di partenza.
   *
   * Lo scope e' `[foto]` come tutte le altre righe di questo modulo: in
   * `app_logs` e' una colonna, e due scope per una funzione sola dividono i
   * suoi guasti in due mucchi quando qualcuno filtra.
   */
  it("non solleva se il filesystem non collabora, e lo registra", async () => {
    fakeFs.createDirectoryError = new Error("disco pieno");
    const spia = jest.spyOn(logger, "error").mockImplementation(() => {});

    await expect(persistPhoto("file:///cache/scatto.jpg", "food")).resolves.toBe(
      "file:///cache/scatto.jpg",
    );

    expect(spia).toHaveBeenCalledWith(
      "[foto] copia in archivio permanente fallita",
      expect.anything(),
    );
    spia.mockRestore();
  });

  it("lascia stare quel che e' gia' in archivio", async () => {
    const dentro = `${PHOTOS_DIR}/food-abc.jpg`;
    expect(await persistPhoto(dentro, "food")).toBe(dentro);
    expect(copie()).toEqual([]);
  });
});

describe("cancellazione", () => {
  it("cancella solo le foto dell'archivio", async () => {
    fakeFs.files.set(`${PHOTOS_DIR}/food-abc.jpg`, "foto");
    fakeFs.files.set("file:///cache/altro.jpg", "foto");

    await discardPhoto(`${PHOTOS_DIR}/food-abc.jpg`);
    expect(cancellate()).toEqual([`delete ${PHOTOS_DIR}/food-abc.jpg`]);
    expect(fakeFs.files.has(`${PHOTOS_DIR}/food-abc.jpg`)).toBe(false);

    fakeFs.journal.length = 0;
    // L'URI di un picker sta in cache e non e' nostro: cancellarlo non e'
    // affar nostro.
    await discardPhoto("file:///cache/altro.jpg");
    expect(cancellate()).toEqual([]);
    expect(fakeFs.files.has("file:///cache/altro.jpg")).toBe(true);
  });

  it("su null non fa niente e non solleva", async () => {
    await expect(discardPhoto(null)).resolves.toBeUndefined();
    expect(cancellate()).toEqual([]);
  });

  /**
   * La nuova API solleva cancellando un file che non c'è, la vecchia con
   * `idempotent` no. Togliere una foto già assente non è un guasto.
   */
  it("una foto già assente non è un guasto", async () => {
    const spia = jest.spyOn(logger, "warn").mockImplementation(() => {});

    await expect(
      discardPhoto(`${PHOTOS_DIR}/gia-tolta.jpg`),
    ).resolves.toBeUndefined();

    expect(spia).not.toHaveBeenCalled();
    spia.mockRestore();
  });

  it("deletePhoto e discardPhoto sono la stessa funzione", () => {
    expect(deletePhoto).toBe(discardPhoto);
  });
});
