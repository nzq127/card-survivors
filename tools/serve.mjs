import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";

const args = process.argv.slice(2);
let host = "0.0.0.0";
let port = 8080;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--host" || a === "-h") host = args[++i] || host;
  else if (a === "--port" || a === "-p") port = Number(args[++i]) || port;
  else if (!a.startsWith("-")) port = Number(a) || port;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const root = process.cwd();

createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let p = normalize(decodeURIComponent(url.pathname)).replace(/\\/g, "/");
    if (p === "/" || p === "." || p === "") p = "/index.html";
    const file = join(root, p);
    let st = null;
    try {
      st = statSync(file);
    } catch {
      st = null;
    }
    if (!file.startsWith(root) || !st || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = extname(file).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(readFileSync(file));
  } catch {
    try {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Server error");
    } catch {
      /* connection already gone */
    }
  }
}).listen(port, host, () => {
  console.log(`Serving ${root} at http://${host}:${port}`);
});