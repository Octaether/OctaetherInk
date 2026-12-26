// `npm run check:linux`: what CI runs (.github/workflows/check.yml), on Linux in Docker, before a push.
// Takes the files as they are now (committed or not) into an image with CI's Node, browser, and fonts,
// builds once, then runs its parts side by side. Fails when one does, with that part's output.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const image = 'octaether-ink-check';
const shardCount = 3;

if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
	console.error('Docker is not running: open Docker Desktop, then run this again.');
	process.exit(1);
}

const playwright = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages['node_modules/@playwright/test'].version;
// GitHub's runner draws Helvetica with Nimbus Sans (fonts-urw-base35), so text is as tall here as there
const dockerfile = `
FROM node:22 AS node
FROM mcr.microsoft.com/playwright:v${playwright}-noble
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y fonts-urw-base35 fonts-dejavu-core fonts-noto-core
WORKDIR /work
COPY manifest/ ./
RUN npm ci --no-audit --no-fund
COPY source/ ./
RUN npm run build && npm run size && npm run single
`;

/** The files git knows or would add, with LF line ends as on GitHub (package files apart, so npm ci is kept). */
function stage(folder) {
	const list = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
	for (const path of new Set(list.split('\0'))) {
		const from = join(root, path);
		if (!path || !existsSync(from)) continue;
		const to = join(folder, 'source', path);
		mkdirSync(dirname(to), { recursive: true });
		const data = readFileSync(from);
		if (data.includes(0)) copyFileSync(from, to);
		else writeFileSync(to, data.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
		if (!/(^|\/)package(-lock)?\.json$/.test(path)) continue;
		const manifest = join(folder, 'manifest', path);
		mkdirSync(dirname(manifest), { recursive: true });
		copyFileSync(to, manifest);
	}
	writeFileSync(join(folder, 'Dockerfile'), dockerfile);
}

function run(argumentList) {
	return new Promise((resolve) => {
		const child = spawn('docker', argumentList, { stdio: ['ignore', 'pipe', 'pipe'] });
		let output = '';
		child.stdout.on('data', (data) => (output += data));
		child.stderr.on('data', (data) => (output += data));
		child.on('close', (code) => resolve({ ok: code === 0, output }));
	});
}

async function step(name, argumentList) {
	const start = Date.now();
	const { ok, output } = await run(argumentList);
	console.log(`${ok ? '✓' : '✘'} ${name} (${Math.round((Date.now() - start) / 1000)}s)`);
	if (!ok) console.log(`\n${output.split('\n').slice(-150).join('\n')}\n`);
	return ok;
}

const folder = mkdtempSync(join(tmpdir(), 'oi-check-'));
let ok = false;
try {
	stage(folder);
	ok = await step('Build, size, one file', ['build', '--progress=plain', '-t', image, folder]);
} finally {
	rmSync(folder, { recursive: true, force: true });
}
if (ok) {
	const part = (cpu, command) => ['run', '--rm', '--ipc=host', `--cpus=${cpu}`, '-e', 'CI=1', '-e', 'NO_COLOR=1', image, 'sh', '-c', command];
	const resultList = await Promise.all([
		step('Types', part(2, 'npm run check')),
		step('Unit tests', part(2, 'npm test')),
		step('Unit tests, each part loaded late', part(2, 'npm run test:slow')),
		...Array.from({ length: shardCount }, (_, index) => step(`Browser tests ${index + 1}/${shardCount}`, part(4, `npm run e2e -- --workers=2 --shard=${index + 1}/${shardCount}`))),
	]);
	ok = resultList.every(Boolean);
}
console.log(ok ? '\nAll of it passes on Linux.' : '\nNot ready to push: see above.');
process.exit(ok ? 0 : 1);
