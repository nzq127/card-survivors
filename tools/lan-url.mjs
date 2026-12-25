import { networkInterfaces } from "node:os";

const port = process.argv[2] ?? "8080";
const urls = [];
for (const list of Object.values(networkInterfaces())) {
  for (const iface of list ?? []) {
    if (iface.family === "IPv4" && !iface.internal) {
      urls.push(`http://${iface.address}:${port}`);
    }
  }
}
if (urls.length === 0) {
  console.log("No LAN IPv4 address found.");
} else {
  console.log("Open on phone (same Wi-Fi):");
  for (const u of urls) console.log("  " + u);
}