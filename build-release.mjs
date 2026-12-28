import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const js = readFileSync("dist/game.js", "utf8").replace(/<\/script>/g, "<\\/script>");
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title></title>
<link rel="icon" href="data:,">
<style>
html, body { margin: 0; padding: 0; background: #000; overflow: hidden; height: 100%; touch-action: none; overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
canvas { display: block; touch-action: none; overscroll-behavior: none; -webkit-touch-callout: none; }
</style>
</head>
<body>
<canvas id="game"></canvas>
<script>
${js}
</script>
</body>
</html>`;
mkdirSync("dist", { recursive: true });
writeFileSync("dist/game.html", html);
console.log("OK dist/game.html");