import assert from "node:assert/strict";
import { create, open, seal, empty, device, enroll } from "./vault.ts";
import { questions } from "./questions.ts";
const pass = "fictional notebook passphrase",
  book = empty(),
  s = await create(pass);
assert.equal(new Set(questions.flat()).size, 52);
book.notes.push({
  person: "妈妈",
  section: 1,
  text: "synthetic test note",
  id: 2,
  done: false,
});
const raw = await seal(book, s),
  second = await seal(book, s);
assert.notEqual(raw, second);
assert.ok(!raw.includes("synthetic"));
assert.deepEqual(await open(raw, await create(pass, s.salt)), book);
await assert.rejects(open(raw, await create("wrong", s.salt)));
await assert.rejects(open(raw, s, "backup"));
const damaged = JSON.parse(raw);
damaged.data = (damaged.data[0] === "A" ? "B" : "A") + damaged.data.slice(1);
await assert.rejects(open(JSON.stringify(damaged), s));
let mode = "ok",
  created = 0;
const rawId = new Uint8Array([1, 2, 3]).buffer;
Object.defineProperty(navigator, "credentials", {
  value: {
    async create({ publicKey: p }) {
      assert.equal(p.authenticatorSelection.userVerification, "required");
      created++;
      return {
        rawId,
        getClientExtensionResults: () => ({ prf: { enabled: true } }),
      };
    },
    async get({ publicKey: p }) {
      assert.equal(p.userVerification, "required");
      assert.equal(p.extensions.prf.eval.first.length, 32);
      assert.deepEqual(p.allowCredentials[0].id, new Uint8Array(rawId));
      if (mode === "cancel") throw Error();
      return {
        rawId,
        getClientExtensionResults: () =>
          mode === "none"
            ? {}
            : {
                prf: {
                  results: {
                    first: new Uint8Array(32).fill(mode === "ok" ? 9 : 7)
                      .buffer,
                  },
                },
              },
      };
    },
  },
});
const { signal } = new AbortController();
await assert.rejects(enroll(raw, "incorrect", signal));
assert.equal(created, 0);
const link = await enroll(raw, pass, signal);
assert.ok(!link.includes(pass));
const opened = await device(link, s.salt, signal);
assert.equal(opened.key.extractable, false);
assert.deepEqual(await open(second, opened), book);
for (mode of ["wrong", "none", "cancel"])
  await assert.rejects(device(link, s.salt, signal));
console.log(
  "PASS 52 prompts, local encryption, tamper rejection, simulated credential wrapping and fallback",
);
