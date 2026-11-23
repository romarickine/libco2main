// Sert le site sur http://localhost:8000 pour l'essayer en local (les modules
// ES6 ne fonctionnent pas en ouvrant les fichiers par double-clic).
// usage : npm run serveur   (port : PORT=8080 npm run serveur)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const port = Number(process.env.PORT) || 8000;
createServer(async (req, res) => {
  try {
    let chemin = join(RACINE, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!chemin.startsWith(RACINE)) throw new Error("hors du site");
    if ((await stat(chemin)).isDirectory()) chemin = join(chemin, "index.html");
    const contenu = await readFile(chemin);
    res.writeHead(200, { "Content-Type": TYPES[extname(chemin)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(contenu);
  } catch {
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(await readFile(join(RACINE, "404.html")).catch(() => "Introuvable"));
  }
}).listen(port, () => console.log(`Site servi sur http://localhost:${port}/`));
