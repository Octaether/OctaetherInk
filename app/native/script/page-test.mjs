// Writes the scripts a debug build plays in its page (test/page.js), one per step: node page-test.mjs <folder>.
// The vault they import is two notes of the welcome guide, a setting, and a note named in Chinese.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeZip } from '../../../core/sdk/src/zip.ts';

const guide = new URL('../../../sample/Guide/', import.meta.url);
const file = (path, data) => ({ path: `Study/${path}`, data: new Uint8Array(data) });
const zip = makeZip([
	file('Calendar.oi', readFileSync(new URL('Block/Calendar.oi', guide))),
	file('Class/Planner.oi', readFileSync(new URL('Example/Planner.oi', guide))),
	file('Class/日历.oi', Buffer.from('你好\n')),
	file('.oi/Setting.oi', Buffer.from('')),
]);
const text = Buffer.from(await zip.arrayBuffer()).toString('base64');
const page = readFileSync(new URL('../test/page.js', import.meta.url), 'utf8');
mkdirSync(process.argv[2], { recursive: true });
for (const step of ['Import', 'Again', 'Share', 'Print']) writeFileSync(join(process.argv[2], `${step}.js`), `(() => {\nconst step = '${step}';\nconst zip = '${text}';\n${page}\n})();\n`);
