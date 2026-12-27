/** Helpers for the phone app's tests: the phone's storage and Google Drive, kept in memory. */

/** What the browser part of the app has and Node doesn't. */
export function memoryStorage(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, String(v)),
    removeItem: (k: string) => void kept.delete(k),
    clear: () => kept.clear(),
    key: (i: number) => [...kept.keys()][i] ?? null,
    get length() {
      return kept.size;
    },
  };
}

interface At {
  path: string;
  directory: string;
}

/** Capacitor's Filesystem as it behaves on Android: a missing file is an error, renaming never replaces. */
export class FakeFilesystem {
  files = new Map<string, string>();
  /** Set to make every write fail, as on a full phone. */
  full = false;
  private name = ({ path, directory }: At) => `${directory}/${path}`;
  private need(at: At): string {
    const text = this.files.get(this.name(at));
    if (text === undefined) throw new Error(`File does not exist: ${at.path}`);
    return text;
  }
  private write(at: At, text: string) {
    if (this.full) throw new Error("No space left on device");
    this.files.set(this.name(at), text);
  }
  api = {
    writeFile: async (o: At & { data: string }) => this.write(o, o.data),
    appendFile: async (o: At & { data: string }) => this.write(o, this.need(o) + o.data),
    readFile: async (o: At) => ({ data: this.need(o) }),
    deleteFile: async (o: At) => {
      this.need(o);
      this.files.delete(this.name(o));
    },
    rename: async (o: { from: string; to: string; directory: string; toDirectory: string }) => {
      const from = { path: o.from, directory: o.directory };
      const to = { path: o.to, directory: o.toDirectory };
      if (this.files.has(this.name(to))) throw new Error(`Already exists: ${o.to}`);
      this.files.set(this.name(to), this.need(from));
      this.files.delete(this.name(from));
    },
    stat: async (o: At) => ({ size: this.need(o).length }),
    getUri: async (o: At) => ({ uri: `file:///${this.name(o)}` }),
  };
}

export interface CloudFile {
  id: string;
  name: string;
  mimeType?: string;
  parents: string[];
  appProperties?: Record<string, string>;
  modifiedTime: string;
  content?: string;
}
interface HttpRequest {
  method: string;
  url: string;
  params?: Record<string, string>;
  headers?: Record<string, string>;
  data?: unknown;
}
interface HttpAnswer {
  status: number;
  data: unknown;
}

const LIST = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const TOKEN = "https://oauth2.googleapis.com/token";
export const ACCESS = "access-1";

/** Google Drive and its sign-in: what the plugin asks (`request`) and what goes by `fetch` (large files). */
export class FakeDrive {
  files: CloudFile[] = [];
  /** Every request, as "METHOD what". */
  asked: string[] = [];
  /** What was sent to the sign-in's address. */
  signIns: URLSearchParams[] = [];
  /** How the sign-in answers. */
  token: HttpAnswer = { status: 200, data: { access_token: ACCESS, expires_in: 3600 } };
  /** The next answer of Drive itself, instead of the real one. */
  instead: HttpAnswer | null = null;
  /** Where a large file is to be sent. */
  uploadTo = `${UPLOAD}?upload_id=1`;
  private count = 0;
  private started: { id?: string; metadata: Partial<CloudFile> } | null = null;

  add(file: Partial<CloudFile> & { name: string }): CloudFile {
    const n = ++this.count;
    const made = { id: `id-${n}`, parents: ["root"], modifiedTime: new Date(Date.UTC(2026, 11, 1, 0, 0, n)).toISOString(), ...file };
    this.files.push(made);
    return made;
  }
  named = (name: string) => this.files.filter((f) => f.name === name);

  private save(id: string | undefined, metadata: Partial<CloudFile>, content: string): HttpAnswer {
    if (!id) return { status: 200, data: this.add({ ...(metadata as CloudFile), content }) };
    const file = this.files.find((f) => f.id === id);
    if (!file) return { status: 404, data: { error: { message: "File not found" } } };
    // Drive refuses a changed parent in an update's metadata.
    if (metadata.parents) return { status: 403, data: { error: { message: "The parents field is not directly writable in update requests." } } };
    Object.assign(file, metadata, { content, modifiedTime: new Date(Date.UTC(2026, 11, 2, 0, 0, ++this.count)).toISOString() });
    return { status: 200, data: file };
  }

  request = async ({ method, url, params = {}, headers = {}, data }: HttpRequest): Promise<HttpAnswer> => {
    if (url === TOKEN) {
      this.asked.push("sign-in");
      this.signIns.push(new URLSearchParams(String(data)));
      return this.token;
    }
    this.asked.push(`${method} ${url.replace("https://www.googleapis.com/", "")}`);
    if (headers.Authorization !== `Bearer ${ACCESS}`) return { status: 401, data: { error: { message: "Invalid Credentials" } } };
    if (this.instead) {
      const answer = this.instead;
      this.instead = null;
      return answer;
    }
    if (url === LIST && method === "GET") {
      const name = /\bname\s*=\s*'([^']*)'/.exec(params.q)?.[1];
      const type = /mimeType='([^']*)'/.exec(params.q)?.[1];
      const parent = /'([^']*)' in parents/.exec(params.q)?.[1];
      const found = this.files.filter((f) => f.name === name && (!type || f.mimeType === type) && (!parent || f.parents.includes(parent)));
      if (params.orderBy === "modifiedTime desc") found.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
      return { status: 200, data: { files: found.slice(0, Number(params.pageSize)) } };
    }
    if (url === LIST && method === "POST") return { status: 200, data: this.add(data as CloudFile) };
    if (url.startsWith(UPLOAD) && url.endsWith("uploadType=multipart")) {
      const boundary = headers["Content-Type"].split("boundary=")[1];
      const [metadata, content] = String(data)
        .split(`--${boundary}`)
        .slice(1, 3)
        .map((part) => part.slice(part.indexOf("\r\n\r\n") + 4, -2));
      return this.save(new URL(url).pathname.split("/files/")[1], JSON.parse(metadata), content);
    }
    return { status: 400, data: { error: { message: `Not expected: ${method} ${url}` } } };
  };

  fetch = async (address: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(address);
    const method = init.method ?? "GET";
    this.asked.push(`fetch ${method} ${url.origin}${url.pathname}`);
    if (method === "PUT") {
      const { id, metadata } = this.started!;
      return Response.json(this.save(id, metadata, String(init.body)).data);
    }
    if ((init.headers as Record<string, string>).Authorization !== `Bearer ${ACCESS}`) return Response.json({ error: { message: "Invalid Credentials" } }, { status: 401 });
    if (url.searchParams.get("uploadType") === "resumable") {
      this.started = { id: url.pathname.split("/files/")[1], metadata: JSON.parse(String(init.body)) };
      return new Response(null, { headers: { location: this.uploadTo } });
    }
    const file = this.files.find((f) => url.pathname.endsWith(`/files/${f.id}`));
    return file ? new Response(file.content) : Response.json({ error: { message: "File not found" } }, { status: 404 });
  };
}
