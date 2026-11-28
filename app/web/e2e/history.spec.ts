// Ctrl+Z across the note and Setting: the latest step first, wherever it was made, and Ctrl+Shift+Z back
// in the opposite order.

import { expect, test } from '@playwright/test';
import { click, noError, openSetting, start, undo } from './helper';

test('a note edit, then a setting: Ctrl+Z takes back the setting, then the edit; Ctrl+Shift+Z makes both again', async ({ page }) => {
	const errorList = await start(page);
	const paragraph = page.locator('.oi-note .oi-frame[data-oi-type="Text"]').nth(1);
	const before = await paragraph.innerText();
	await paragraph.click();
	await page.keyboard.press('End');
	await page.keyboard.type(' typed');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(await paragraph.innerText()).toContain('typed');
	await openSetting(page, 'Appearance');
	await click(page, '[data-theme-mode="Dark"]');
	await page.waitForTimeout(300);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	const mode = () => page.evaluate(() => document.documentElement.dataset.oiMode);
	expect(await mode()).toBe('Dark');
	await undo(page);
	expect(await mode()).toBe('Light');
	expect(await paragraph.innerText()).toContain('typed');
	await undo(page);
	expect(await paragraph.innerText()).toBe(before);
	await undo(page, true);
	expect(await paragraph.innerText()).toContain('typed');
	expect(await mode()).toBe('Light');
	await undo(page, true);
	expect(await mode()).toBe('Dark');
	noError(errorList);
});
