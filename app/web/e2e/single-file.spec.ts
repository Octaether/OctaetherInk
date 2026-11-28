// The app as one file (npm run single), opened from disk with no server: the guide opens, the drawing
// code that the server build loads later is there, every theme and its editor work, and what it keeps
// lasts. Skipped until the file is built (CI builds it).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test('the app as one file, opened from disk', async ({ page }) => {
	const path = join(test.info().project.testDir, '..', 'dist-single', 'OctaetherInk.html');
	test.skip(!existsSync(path), 'npm run single first');
	const file = pathToFileURL(path).href;
	const errorList: string[] = [];
	page.on('pageerror', (error) => errorList.push(error.message));
	page.on('console', (message) => message.type() === 'error' && errorList.push(`console: ${message.text()}`));
	await page.goto(file);
	await page.locator('[data-action="Sample"]').waitFor();
	await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="Sample"]')!.click());
	await page.locator('.oi-note').first().waitFor();
	await page.waitForTimeout(800);
	// a plot and chemistry draw (code that the server build loads later)
	await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar [data-path="Block"]')?.click());
	await page.waitForTimeout(200);
	for (const path of ['Block/Plot.oi', 'Block/Chemistry.oi', 'Block/TikZ.oi', 'Block/Table.oi']) {
		await page.evaluate((path) => document.querySelector<HTMLElement>(`.sidebar [data-path="${path}"]`)!.click(), path);
		await page.waitForTimeout(700);
		expect(await page.locator('.oi-loading').count(), path).toBe(0);
	}
	expect(await page.locator('.oi-chem-scene svg, .oi-plot-frame svg, .oi-table').count()).toBeGreaterThan(0);
	// every theme, from Setting → Appearance, with its editor
	await page.evaluate(() => document.getElementById('ribbonSetting')!.click());
	await page.locator('.setting-modal').waitFor();
	await page.evaluate(() => document.querySelector<HTMLElement>('[data-section="Appearance"]')!.click());
	await page.locator('.theme-editor').waitFor();
	const nameList = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-theme-card]')].map((card) => card.dataset.themeCard!));
	expect(nameList.length).toBeGreaterThanOrEqual(8);
	for (const name of nameList) {
		await page.evaluate((name) => document.querySelector<HTMLElement>(`[data-theme-card="${name}"] .theme-card-pick`)!.click(), name);
		await page.waitForTimeout(250);
		expect(await page.evaluate(() => document.documentElement.dataset.oiTheme)).toBe(name);
	}
	// what it keeps lasts: a reload opens in the theme chosen last
	await page.reload();
	await page.waitForTimeout(800);
	expect(await page.evaluate(() => document.documentElement.dataset.oiTheme)).toBe(nameList.at(-1));
	expect(errorList).toEqual([]);
});
