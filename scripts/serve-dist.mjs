// Sert le build de production avec les en-têtes de vercel.json (CSP comprise) pour les tests
// navigateur : ce qui passe ici passe en production sur Vercel.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync } from 'node:zlib';

const root = new URL('../dist/', import.meta.url).pathname;
const port = Number(process.env.PORT ?? 4173);
const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain',
  '.wasm': 'application/wasm',
};

// Motifs Vercel du type "/(.*)" ou "/assets/(.*)" convertis en expressions régulières
const toRegex = (source) => new RegExp(`^${source.replace(/\(\.\*\)/g, '.*')}$`);

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  for (const rule of vercel.headers ?? []) {
    if (toRegex(rule.source).test(path)) {
      for (const h of rule.headers) {
        // Tests locaux uniquement : autoriser un serveur de synchro local (EXTRA_CONNECT_SRC).
        const value = h.key === 'Content-Security-Policy' && process.env.EXTRA_CONNECT_SRC
          ? h.value.replace('connect-src ', `connect-src ${process.env.EXTRA_CONNECT_SRC} `)
          : h.value;
        res.setHeader(h.key, value);
      }
    }
  }
  let file = normalize(join(root, path));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(root, 'index.html'); // réécriture SPA
  }
  try {
    let body = await readFile(file);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const headers = { 'Content-Type': type };
    // Compression Brotli comme sur Vercel, pour des mesures Lighthouse réalistes
    if (/text|javascript|json|svg|manifest/.test(type) && /\bbr\b/.test(req.headers['accept-encoding'] ?? '')) {
      body = brotliCompressSync(body);
      headers['Content-Encoding'] = 'br';
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`dist servi sur http://127.0.0.1:${port}`));
