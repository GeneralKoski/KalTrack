/**
 * Un `expo-file-system` finto, in memoria, per i test.
 *
 * Si installa con
 * `jest.mock("expo-file-system", () => jest.requireActual("@/src/__testing__/fakeFileSystem"))`
 * e si pilota da `fakeFs`. Tiene un registro dei gesti (`journal`) perché
 * alcuni test verificano l'ORDINE in cui il disco viene toccato, non solo
 * quali domande gli si fanno.
 */

type Part = string | File | Directory;

interface DownloadOptions {
  headers?: Record<string, string>;
  idempotent?: boolean;
}

const trimEnd = (uri: string): string => uri.replace(/\/+$/, "");

const join = (parts: Part[]): string =>
  parts
    .map((part) => (typeof part === "string" ? part : part.uri))
    .reduce((a, b) => `${trimEnd(a)}/${b.replace(/^\/+/, "")}`);

const parentOf = (uri: string): string =>
  trimEnd(uri).slice(0, trimEnd(uri).lastIndexOf("/"));

const nameOf = (uri: string): string =>
  trimEnd(uri).slice(trimEnd(uri).lastIndexOf("/") + 1);

export const fakeFs = {
  /** uri -> contenuto testuale. */
  files: new Map<string, string>(),
  /** Cartelle esistenti, senza barra finale. */
  dirs: new Set<string>(),
  journal: [] as string[],
  documentUri: "file:///doc/",
  /** Se valorizzato, `Directory.create` lancia questo errore. */
  createDirectoryError: null as Error | null,
  /** Al posto della rete: scrive o lancia come farebbe il nativo. */
  download: jest.fn<Promise<void>, [string, string, DownloadOptions | undefined]>(),

  reset(): void {
    this.files.clear();
    this.dirs.clear();
    this.journal.length = 0;
    this.documentUri = "file:///doc/";
    this.createDirectoryError = null;
    this.download.mockReset();
    this.download.mockImplementation(async (_url, to) => {
      this.files.set(to, "scaricato");
    });
  },
};

export class File {
  readonly uri: string;

  constructor(...uris: Part[]) {
    this.uri = join(uris);
  }

  get name(): string {
    return nameOf(this.uri);
  }

  get exists(): boolean {
    fakeFs.journal.push(`exists ${this.uri}`);
    return fakeFs.files.has(this.uri);
  }

  write(content: string): void {
    fakeFs.journal.push(`write ${this.uri}`);
    fakeFs.files.set(this.uri, content);
  }

  async text(): Promise<string> {
    const content = fakeFs.files.get(this.uri);
    if (content === undefined) throw new Error(`missing ${this.uri}`);
    return content;
  }

  async base64(): Promise<string> {
    return Buffer.from(await this.text()).toString("base64");
  }

  copy(destination: File): void {
    fakeFs.journal.push(`copy ${this.uri} -> ${destination.uri}`);
    const content = fakeFs.files.get(this.uri);
    if (content === undefined) throw new Error(`missing ${this.uri}`);
    if (fakeFs.files.has(destination.uri)) {
      throw new Error(`already exists ${destination.uri}`);
    }
    fakeFs.files.set(destination.uri, content);
  }

  delete(): void {
    fakeFs.journal.push(`delete ${this.uri}`);
    if (!fakeFs.files.delete(this.uri)) {
      throw new Error(`does not exist ${this.uri}`);
    }
  }

  static async downloadFileAsync(
    url: string,
    destination: File,
    options?: DownloadOptions,
  ): Promise<File> {
    fakeFs.journal.push(`download ${url} -> ${destination.uri}`);
    await fakeFs.download(url, destination.uri, options);
    return destination;
  }
}

export class Directory {
  readonly uri: string;

  constructor(...uris: Part[]) {
    this.uri = join(uris);
  }

  get name(): string {
    return nameOf(this.uri);
  }

  get exists(): boolean {
    fakeFs.journal.push(`exists ${this.uri}`);
    return fakeFs.dirs.has(trimEnd(this.uri));
  }

  create(): void {
    fakeFs.journal.push(`create ${this.uri}`);
    if (fakeFs.createDirectoryError) throw fakeFs.createDirectoryError;
    fakeFs.dirs.add(trimEnd(this.uri));
  }

  list(): File[] {
    const dir = trimEnd(this.uri);
    if (!fakeFs.dirs.has(dir)) throw new Error(`missing ${dir}`);
    return [...fakeFs.files.keys()]
      .filter((uri) => parentOf(uri) === dir)
      .map((uri) => new File(uri));
  }
}

export const Paths = {
  get document(): Directory {
    return new Directory(fakeFs.documentUri);
  },
};

fakeFs.reset();
