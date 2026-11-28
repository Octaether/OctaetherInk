// The browser tests (app/web/e2e): the production build, served by `vite preview`, in Chromium.
// `npm run e2e` (after `npm run build`); `npm run e2e -- --update-snapshots` writes the reference files again.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e',
	snapshotPathTemplate: '{testDir}/snapshot/{arg}{ext}',
	timeout: 60_000,
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: {
		baseURL: 'http://localhost:5198',
		viewport: { width: 1360, height: 900 },
		serviceWorkers: 'block',
		trace: 'retain-on-failure',
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } } }],
	webServer: {
		command: 'npx vite preview --port 5198 --strictPort',
		port: 5198,
		reuseExistingServer: !process.env.CI,
	},
});
