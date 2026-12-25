import test from "node:test";
import assert from "node:assert/strict";

let caseNo = 0;
function freshStorage() {
  return import(`../src/core/storage.js?case=${++caseNo}`);
}

test("storage: localStorage read/write works and is not degraded", async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const s = await freshStorage();
  assert.equal(s.loadBest(), 0);
  s.saveBest(42.5);
  assert.equal(s.storageDegraded(), false);
  assert.equal(s.loadBest(), 42.5);
  const s2 = await freshStorage();
  assert.equal(s2.loadBest(), 42.5);
});

test("storage: degrades to memory when localStorage access throws", async () => {
  globalThis.localStorage = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  const s = await freshStorage();
  assert.equal(s.loadBest(), 0);
  s.saveBest(10);
  assert.equal(s.storageDegraded(), true);
  assert.equal(s.loadBest(), 10);
});

test("storage: degrades to memory when localStorage is undefined", async () => {
  delete globalThis.localStorage;
  const s = await freshStorage();
  s.saveBest(7);
  assert.equal(s.storageDegraded(), true);
  assert.equal(s.loadBest(), 7);
});