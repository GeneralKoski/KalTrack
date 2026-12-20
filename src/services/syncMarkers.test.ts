import {
  AI_ENABLED,
  LOCAL_ONLY_SETTINGS,
  RESTORE_BUCKETS,
} from "@/src/services/syncMarkers";

const mockGetSetting = jest.fn();
const mockSetSetting = jest.fn(async () => undefined);
jest.mock("@/src/db/queries/settings", () => ({
  getSetting: (...args: unknown[]) => mockGetSetting(...(args as [])),
  setSetting: (...args: unknown[]) => mockSetSetting(...(args as [])),
}));

beforeEach(() => {
  mockGetSetting.mockReset();
  mockSetSetting.mockClear();
});

/**
 * IL QUARTO CANCELLO DELLE DICHIARAZIONI, che era l'unico senza guardia.
 *
 * `SYNCED_TABLES`/`LOCAL_ONLY_TABLES` hanno il loro test contro lo schema
 * reale, `BACKUP_TABLES` ha il suo, `LOCAL_ONLY_SETTINGS` non ne aveva
 * nessuno: niente costringeva una chiave nuova a entrarci, e nessuno chiedeva
 * se una chiave local-only dovesse anche restare fuori dal BACKUP - che e'
 * un'altra domanda, perche' `settings` sta in `BACKUP_TABLES` e `buildBackup`
 * fa `SELECT *`. E' la condizione che ha lasciato `progress_photos` fuori
 * dalla sincronizzazione per settimane, e qui aveva lasciato `ai.enabled`
 * dentro un backup ripristinabile su un altro account (F9).
 */
describe("il cancello di LOCAL_ONLY_SETTINGS", () => {
  it("e' l'unione esatta dei due elenchi del ripristino", () => {
    const unione = [...RESTORE_BUCKETS.forgotten, ...RESTORE_BUCKETS.kept];

    expect([...LOCAL_ONLY_SETTINGS].sort()).toEqual([...unione].sort());
  });

  /**
   * Disgiunti: una chiave in entrambi vorrebbe dire che nessuno ha risposto
   * alla domanda, l'ha solo scritta due volte.
   */
  it("nessuna chiave sta in tutti e due", () => {
    const dimenticate = new Set<string>(RESTORE_BUCKETS.forgotten);

    for (const chiave of RESTORE_BUCKETS.kept) {
      expect(dimenticate.has(chiave)).toBe(false);
    }
  });

  /** `ai.enabled` e' ritirata: un backup vecchio la riporta, e va tolta. */
  it("la chiave ritirata del diritto AI e' fra quelle che un ripristino dimentica", () => {
    expect(RESTORE_BUCKETS.forgotten).toContain(AI_ENABLED);
  });
});
