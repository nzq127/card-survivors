import { readFileSync } from "node:fs";
import { t } from "../src/data/zh-CN.js";

function makeCtx(counts) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return () => ({ width: 10 });
        return () => {
          counts.push(prop);
        };
      },
      set() {
        return true;
      },
    }
  );
}

function boot(withStorage) {
  if (withStorage) {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };
  } else {
    delete globalThis.localStorage;
  }
  const counts = [];
  const ctx = makeCtx(counts);
  const canvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: () => ctx,
    addEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener() {},
  };
  globalThis.document = { title: "", getElementById: () => canvas, addEventListener() {} };
  let frames = 0;
  globalThis.requestAnimationFrame = (cb) => {
    if (frames++ < 5) cb(performance.now() + frames * 16);
    return frames;
  };
  const src = readFileSync(new URL("../dist/game.js", import.meta.url), "utf8");
  new Function(src)();
  return { counts, title: globalThis.document.title };
}

function checkHtml(html) {
  const refs = [...html.matchAll(/(?:src|href)="([^"]*)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (!ref.startsWith("data:")) throw new Error(`external reference in dist/game.html: ${ref}`);
  }
  if (!html.includes("<script>")) throw new Error("dist/game.html has no inline script");
  if (!html.includes("<style>")) throw new Error("dist/game.html has no inline style");
  if (/src="\//.test(html) || /href="\//.test(html)) throw new Error("absolute path in dist/game.html");
}

const withStore = boot(true);
if (withStore.title !== t("app.title")) throw new Error(`boot title mismatch: ${withStore.title}`);
if (withStore.counts.length === 0) throw new Error("no render calls on boot (https-like)");

const noStore = boot(false);
if (noStore.title !== t("app.title")) throw new Error(`boot title mismatch (file-like): ${noStore.title}`);
if (noStore.counts.length === 0) throw new Error("no render calls on boot (file-like)");

checkHtml(readFileSync(new URL("../dist/game.html", import.meta.url), "utf8"));

console.log("VERIFY OK: bundle boots headless with and without localStorage, dist/game.html fully inlined");