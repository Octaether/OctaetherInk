import { defineConfig } from 'vitest/config';

/**
 * `OI_SLOW=1` (`npm run test:slow`): every part of the app loaded when first needed takes a moment to come, as
 * on a slow machine, so a test that reads too early fails here every time, not once in a while in CI.
 */
const slowImport = {
	name: 'oi-slow-import',
	enforce: 'pre' as const,
	transform(code: string, id: string): string | undefined {
		if (!/\/(core|module|plugin|app)\/[^/]+\/src\/.+\.ts$/.test(id) || !code.includes('import(')) return undefined;
		return code.replace(/(?<!typeof )\bimport\(('[^']+')\)(?!\.(?!then\b))/g, 'new Promise((done) => setTimeout(done, 150)).then(() => import($1))');
	},
};

export default defineConfig({
	plugins: process.env.OI_SLOW ? [slowImport] : [],
	test: {
		include: ['{core,module,plugin,app}/*/test/**/*.test.ts'],
		environment: 'node',
	},
});
