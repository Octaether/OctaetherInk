// The main bundle's size after `npm run build`: the page's entry script, gzipped, as Vite reports it.
// It stays under the limit (README §4) so the first start is quick on a phone; everything else loads
// when first used. Also printed: what the page loads before it can start (the entry, its preloads, CSS).
// Exit code 1 over the limit (CI fails).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const limit = 200; // kB, gzipped
const dist = join(import.meta.dirname, '../dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const sizeOf = (path) => gzipSync(readFileSync(join(dist, path))).length / 1000;
const entry = html.match(/<script type="module"[^>]*src="\/([^"]+)"/)?.[1];
if (!entry) {
	console.error('No entry script in dist/index.html: run `npm run build` first.');
	process.exit(1);
}
const preload = [...html.matchAll(/<link rel="modulepreload"[^>]*href="\/([^"]+)"/g)].map((match) => match[1]);
const style = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\/([^"]+)"/g)].map((match) => match[1]);
const main = sizeOf(entry);
const start = [entry, ...preload, ...style].reduce((sum, path) => sum + sizeOf(path), 0);
console.log(`Main bundle: ${main.toFixed(2)} kB gz (limit ${limit}); before the first start: ${start.toFixed(2)} kB gz`);
if (main > limit) {
	console.error(`The main bundle is over ${limit} kB gz: load the new code when first used (import()).`);
	process.exit(1);
}
