// The whole app as one HTML file, `app/web/dist-single/OctaetherInk.html`, to try a version before it is
// deployed: send the file, open it by double-click (Chrome or Edge for folders as vaults), no server and
// no install. It is the production build with nothing loaded later: one script and one stylesheet,
// written into the page with the icon. Without a server there is no service worker (no offline copy, no
// update notice), and what it keeps (settings, themes, quick notes) belongs to the browser's file pages.
//
// npm run single

import { execSync } from 'node:child_process';
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDirectory = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDirectory = join(appDirectory, 'dist-single');
const publicDirectory = join(appDirectory, 'public');

execSync('npx vite build', { cwd: appDirectory, stdio: 'inherit', env: { ...process.env, OI_SINGLE: '1' } });

let html = readFileSync(join(outDirectory, 'index.html'), 'utf8');
const read = (path) => readFileSync(join(outDirectory, path.replace(/^\.?\//, '')), 'utf8');

/**
 * Text inside a <script>: nothing in it may end the element or start what a page reads as a comment there.
 * Both only ever stand in strings (an SVG's comment, an HTML snippet), where `\x3C` and `<\/` read the same.
 */
function scriptText(code) {
	if (/String\.raw`[^`]*(?:<!--|<\/script)/i.test(code)) throw new Error('a raw string holds "<!--" or "</script", which can’t be escaped');
	return code.replace(/<!--/g, '\\x3C!--').replace(/<\/script/gi, '<\\/script');
}

let moduleCount = 0;
html = html.replace(/<script type="module"[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g, (_, src) => {
	moduleCount++;
	return `<script type="module">${scriptText(read(src))}</script>`;
});
if (moduleCount !== 1) throw new Error(`expected one module script, found ${moduleCount}`);
let styleCount = 0;
html = html.replace(/<link rel="stylesheet"[^>]*\shref="([^"]+)"[^>]*>/g, (_, href) => {
	styleCount++;
	return `<style>${read(href).replace(/<\/style/gi, '<\\/style')}</style>`;
});
// the theme's colors painted before the app starts (public/assets/paint-1.js)
html = html.replace(/<script src="[./]*assets\/paint-1\.js"><\/script>/, () => `<script>${scriptText(readFileSync(join(publicDirectory, 'assets/paint-1.js'), 'utf8'))}</script>`);
// the icon in the page; no install (a file has no manifest)
const icon = readFileSync(join(publicDirectory, 'icon.svg')).toString('base64');
html = html.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="data:image/svg+xml;base64,${icon}" type="image/svg+xml" />`);
html = html.replace(/\s*<link rel="(?:apple-touch-icon|manifest)"[^>]*>/g, '');
if (/\s(?:src|href)="(?:\.?\/)?assets\//.test(html)) throw new Error('a file of the build is still named, not written into the page');

const target = join(outDirectory, 'OctaetherInk.html');
writeFileSync(target, html);
// only the one file is needed
rmSync(join(outDirectory, 'assets'), { recursive: true, force: true });
rmSync(join(outDirectory, 'index.html'), { force: true });
console.log(`${target}: ${(statSync(target).size / 1024 / 1024).toFixed(2)} MB (${styleCount} stylesheet)`);
