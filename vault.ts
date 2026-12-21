export type Note = {
  person: string;
  section: number;
  text: string;
  id: number;
  done: boolean;
};
export type Book = {
  people: string[];
  notes: Note[];
  drafts: Record<string, string>;
};
export const empty = (): Book => ({
  people: ["妈妈", "爸爸"],
  notes: [],
  drafts: {},
});
export function validate(b: Book) {
  if (
    !b ||
    !Array.isArray(b.people) ||
    !b.people.length ||
    new Set(b.people).size !== b.people.length ||
    !b.people.every(
      (p) => typeof p === "string" && p.trim() && p.length <= 24,
    ) ||
    !Array.isArray(b.notes) ||
    !b.notes.every(
      (n) =>
        n &&
        b.people.includes(n.person) &&
        [1, 2, 3].includes(n.section) &&
        typeof n.text === "string" &&
        Number.isSafeInteger(n.id) &&
        Math.abs(n.id) < 8640000000000000 &&
        typeof n.done === "boolean",
    ) ||
    !b.drafts ||
    typeof b.drafts !== "object" ||
    Array.isArray(b.drafts) ||
    !Object.values(b.drafts).every((v) => typeof v === "string")
  )
    throw Error();
  return b;
}
const c = crypto.subtle,
  enc = new TextEncoder();
export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export function encode(a: Uint8Array) {
  let s = "";
  for (let i = 0; i < a.length; i += 8192)
    s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
const bytes = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export async function derive(
  secret: string,
  salt: string,
  extractable = false,
) {
  const raw = bytes(salt);
  if (raw.length !== 16) throw Error();
  const base = await c.importKey("raw", enc.encode(secret), "PBKDF2", false, [
    "deriveKey",
  ]);
  return c.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: raw },
    base,
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"],
  );
}
export type Session = { key: CryptoKey; salt: string };
export async function create(
  secret: string,
  salt = encode(random(16)),
): Promise<Session> {
  return { key: await derive(secret, salt), salt };
}
const params = (iv: string, kind: string) => ({
  name: "AES-GCM",
  iv: bytes(iv),
  additionalData: enc.encode("shaojuhua:v1:" + kind),
});
export async function seal(book: Book, s: Session, kind = "local") {
  const iv = encode(random(12)),
    data = await c.encrypt(
      params(iv, kind),
      s.key,
      enc.encode(JSON.stringify(validate(book))),
    );
  return JSON.stringify({
    v: 1,
    salt: s.salt,
    iv,
    data: encode(new Uint8Array(data)),
  });
}
export async function open(raw: string, s: Session, kind = "local") {
  const a = JSON.parse(raw);
  if (a.v !== 1 || a.salt !== s.salt || bytes(a.iv).length !== 12)
    throw Error();
  const plain = await c.decrypt(params(a.iv, kind), s.key, bytes(a.data));
  return validate(JSON.parse(new TextDecoder().decode(plain)));
}
export type Binding = {
  id: string;
  input: string;
  salt: string;
  iv: string;
  wrapped: string;
};
async function wrapping(b: Binding, signal: AbortSignal) {
  const cred = (await navigator.credentials.get({
    signal,
    publicKey: {
      challenge: random(32),
      timeout: 60000,
      userVerification: "required",
      allowCredentials: [{ type: "public-key", id: bytes(b.id) }],
      extensions: {
        prf: { eval: { first: bytes(b.input) } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential;
  if (!cred || encode(new Uint8Array(cred.rawId)) !== b.id) throw Error();
  const result = (
    cred.getClientExtensionResults() as {
      prf?: { results?: { first?: ArrayBuffer } };
    }
  ).prf?.results?.first;
  if (result?.byteLength !== 32) throw Error();
  return c.importKey("raw", result, "AES-GCM", false, ["wrapKey", "unwrapKey"]);
}
const wrapParams = (b: Binding) =>
  params(b.iv, JSON.stringify(["device", b.id, b.input, b.salt]));
export async function enroll(raw: string, secret: string, signal: AbortSignal) {
  const { salt } = JSON.parse(raw),
    key = await derive(secret, salt, true);
  await open(raw, { salt, key });
  signal.throwIfAborted();
  const cred = (await navigator.credentials.create({
    signal,
    publicKey: {
      challenge: random(32),
      rp: { name: "捎句话" },
      user: { name: "Notebook", displayName: "Notebook", id: random(32) },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        userVerification: "required",
        residentKey: "required",
        authenticatorAttachment: "platform",
      },
      timeout: 60000,
      extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential;
  if (
    !(cred?.getClientExtensionResults() as { prf?: { enabled?: boolean } })?.prf
      ?.enabled
  )
    throw Error();
  const b = {
    id: encode(new Uint8Array(cred.rawId)),
    iv: encode(random(12)),
    input: encode(random(32)),
    salt,
    wrapped: "",
  };
  const wk = await wrapping(b, signal);
  b.wrapped = encode(
    new Uint8Array(await c.wrapKey("raw", key, wk, wrapParams(b))),
  );
  return JSON.stringify(b);
}
export async function device(
  raw: string,
  salt: string,
  signal: AbortSignal,
): Promise<Session> {
  const b: Binding = JSON.parse(raw);
  if (b.salt !== salt) throw Error();
  const wk = await wrapping(b, signal);
  const key = await c.unwrapKey(
    "raw",
    bytes(b.wrapped),
    wk,
    wrapParams(b),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return { key, salt };
}
