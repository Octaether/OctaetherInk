// Modules whose drawing code loads on first use (Chem, TikZ, Plot, Table, Calendar): opened from a cold
// start, their blocks draw (no placeholder left), and a chemfig drawing inside text draws itself once the
// code is there.

import { expect, test } from '@playwright/test';
import { noError, openNote, start } from './helper';

test('Chem and TikZ draw on first use, with nothing left waiting', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Chemistry.oi');
	await expect(page.locator('.view-content svg.oi-chem-svg').first()).toBeVisible();
	await openNote(page, 'Block/TikZ.oi');
	await expect(page.locator('.view-content svg.oi-tikz-svg').first()).toBeVisible();
	await openNote(page, 'Block/Plot.oi');
	await expect(page.locator('.view-content .oi-frame[data-oi-type="Plot"] svg, .view-content .oi-frame[data-oi-type="Plot"] canvas').first()).toBeVisible();
	await page.waitForTimeout(500);
	expect(await page.locator('.view-content .oi-loading').count()).toBe(0);
	noError(errorList);
});

test('a chemfig drawing inside text draws once its code is there', async ({ page }) => {
	const errorList = await start(page);
	await page.evaluate(() => document.querySelector<HTMLElement>('.oi-note .oi-frame[data-oi-type="Text"]')?.click());
	await page.keyboard.press('End');
	await page.keyboard.type(' {Chem: \\chemfig{A-B}}');
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-note .oi-chem-inline svg').first()).toBeVisible();
	expect(await page.locator('.oi-note .oi-chem-inline.oi-loading').count()).toBe(0);
	noError(errorList);
});
